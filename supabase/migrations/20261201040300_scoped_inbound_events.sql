-- Keep the original ledger and index while n8n and older app versions use their conflict target.
-- Native intake will use this ledger after ownership transfers for that receiving account.
create table public.scoped_inbound_events (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  workspace_id uuid references public.workspaces(id) on delete cascade,
  channel text not null check (channel in ('gmail', 'email', 'whatsapp', 'instagram', 'facebook')),
  receiving_account_id text not null,
  provider_event_id text not null,
  raw_payload jsonb not null,
  legacy_event_id uuid unique references public.inbound_events(id) on delete set null,
  received_at timestamptz not null default now(),
  status text not null default 'received' check (status in ('received', 'processing', 'processed', 'failed')),
  attempts integer not null default 0,
  available_at timestamptz not null default now(),
  claim_token uuid,
  claim_expires_at timestamptz,
  processed_at timestamptz,
  unique (team_id, channel, receiving_account_id, provider_event_id)
);

create index scoped_inbound_events_claim_idx
  on public.scoped_inbound_events (team_id, channel, receiving_account_id, available_at, id)
  where status in ('received', 'processing') and attempts < 5;

alter table public.scoped_inbound_events enable row level security;
revoke all on public.scoped_inbound_events from public, anon, authenticated;
grant select, insert, update on public.scoped_inbound_events to service_role;

-- Derive the team from a server-owned account, never from the event body.
create function private.resolve_inbound_account(p_channel text, p_account text)
returns table (team_id uuid, workspace_id uuid)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.team_id, c.workspace_id
  from public.gmail_credentials c
  where p_channel in ('gmail', 'email')
    and c.id = case when p_account ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
                    then p_account::uuid end
    and c.credential_type = case p_channel when 'gmail' then 'oauth' else 'imap' end
    and c.team_id is not null
  union all
  select b.team_id, b.workspace_id
  from public.business_profiles b
  where p_channel in ('whatsapp', 'instagram', 'facebook')
    and b.team_id is not null
    and p_account = case p_channel
      when 'whatsapp' then b.wa_phone_number_id
      when 'instagram' then b.ig_account_id
      when 'facebook' then b.fb_page_id
    end;
$$;

create function public.record_scoped_inbound_event(
  p_channel text, p_account text, p_provider_event_id text, p_payload jsonb,
  p_legacy_event_id uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_account record;
  v_legacy public.inbound_events;
  v_id uuid;
begin
  if p_account is null or length(p_account) not between 1 and 256
    or p_provider_event_id is null or length(p_provider_event_id) not between 1 and 1024
    or p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Invalid inbound event identity or payload';
  end if;

  select * into strict v_account from private.resolve_inbound_account(p_channel, p_account);
  if v_account.workspace_id is not null and not exists (
    select 1 from public.workspaces w
    where w.id = v_account.workspace_id and w.team_id = v_account.team_id
  ) then raise exception 'Inbound account has inconsistent workspace ownership'; end if;

  if p_legacy_event_id is not null then
    select * into strict v_legacy from public.inbound_events where id = p_legacy_event_id for update;
    if (v_legacy.team_id is not null and v_legacy.team_id <> v_account.team_id)
      or (v_legacy.workspace_id is not null and v_legacy.workspace_id is distinct from v_account.workspace_id)
      or v_legacy.platform <> (case when p_channel = 'email' then 'gmail' else p_channel end)
      or v_legacy.status = 'processing'
      or (p_channel in ('whatsapp', 'instagram', 'facebook')
          and v_legacy.external_message_id <> p_provider_event_id) then
      raise exception 'Legacy event cannot be reconciled with this identity';
    end if;
  end if;

  insert into public.scoped_inbound_events (
    team_id, workspace_id, channel, receiving_account_id, provider_event_id, raw_payload,
    legacy_event_id, status, received_at, processed_at
  ) values (
    v_account.team_id, v_account.workspace_id, p_channel, p_account, p_provider_event_id,
    case when p_legacy_event_id is null then p_payload else v_legacy.raw_payload end,
    p_legacy_event_id,
    case when v_legacy.status = 'processed' then 'processed' else 'received' end,
    coalesce(v_legacy.received_at, statement_timestamp()), v_legacy.processed_at
  )
  on conflict (team_id, channel, receiving_account_id, provider_event_id) do nothing
  returning id into v_id;

  if v_id is null then
    select e.id into strict v_id from public.scoped_inbound_events e
    where e.team_id = v_account.team_id and e.channel = p_channel
      and e.receiving_account_id = p_account and e.provider_event_id = p_provider_event_id
      and e.workspace_id is not distinct from v_account.workspace_id
      and (p_legacy_event_id is null or e.legacy_event_id = p_legacy_event_id);
  end if;
  return v_id;
end;
$$;

create function public.claim_scoped_inbound_events(
  p_team_id uuid, p_channel text, p_account text, p_limit integer
)
returns setof public.scoped_inbound_events
language sql
security invoker
set search_path = ''
as $$
  with account as (
    select a.team_id, a.workspace_id
    from private.resolve_inbound_account(p_channel, p_account) a
    where a.team_id = p_team_id
      and (select count(*) from private.resolve_inbound_account(p_channel, p_account)) = 1
  ), exhausted as (
    update public.scoped_inbound_events e
    set status = 'failed', claim_token = null, claim_expires_at = null
    from account a
    where e.team_id = a.team_id and e.workspace_id is not distinct from a.workspace_id
      and e.channel = p_channel and e.receiving_account_id = p_account
      and e.status = 'processing' and e.claim_expires_at <= statement_timestamp()
      and e.attempts >= 5
  ), claimable as (
    select e.id
    from public.scoped_inbound_events e join account a
      on a.team_id = e.team_id and a.workspace_id is not distinct from e.workspace_id
    where e.channel = p_channel and e.receiving_account_id = p_account
      and e.status in ('received', 'processing')
      and e.available_at <= statement_timestamp()
      and e.attempts < 5
    order by e.available_at, e.id
    limit least(greatest(p_limit, 1), 25)
    for update of e skip locked
  )
  update public.scoped_inbound_events e
  set status = 'processing', attempts = e.attempts + 1, claim_token = gen_random_uuid(),
      claim_expires_at = statement_timestamp() + interval '5 minutes',
      available_at = statement_timestamp() + interval '5 minutes'
  from claimable c
  where e.id = c.id
  returning e.*;
$$;

create function public.finish_scoped_inbound_event(
  p_team_id uuid, p_channel text, p_account text, p_id uuid, p_token uuid, p_succeeded boolean
)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  with finished as (
    update public.scoped_inbound_events e
    set status = case when p_succeeded then 'processed'
                      when e.attempts >= 5 then 'failed' else 'received' end,
        processed_at = case when p_succeeded then statement_timestamp() end,
        available_at = statement_timestamp() + interval '5 minutes',
        claim_token = null, claim_expires_at = null
    where e.id = p_id and e.team_id = p_team_id and e.channel = p_channel
      and e.receiving_account_id = p_account and e.status = 'processing'
      and e.claim_token = p_token and e.claim_expires_at > statement_timestamp()
      and exists (
        select 1 from private.resolve_inbound_account(p_channel, p_account) a
        where a.team_id = e.team_id and a.workspace_id is not distinct from e.workspace_id
          and (select count(*) from private.resolve_inbound_account(p_channel, p_account)) = 1
      )
    returning e.id
  )
  select exists (select 1 from finished);
$$;

revoke all on function private.resolve_inbound_account(text, text),
  public.record_scoped_inbound_event(text, text, text, jsonb, uuid),
  public.claim_scoped_inbound_events(uuid, text, text, integer),
  public.finish_scoped_inbound_event(uuid, text, text, uuid, uuid, boolean)
  from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.resolve_inbound_account(text, text),
  public.record_scoped_inbound_event(text, text, text, jsonb, uuid),
  public.claim_scoped_inbound_events(uuid, text, text, integer),
  public.finish_scoped_inbound_event(uuid, text, text, uuid, uuid, boolean)
  to service_role;
