create table public.native_gmail_sync (
  credential_id uuid primary key references public.gmail_credentials(id) on delete cascade,
  account_email text not null,
  team_id uuid not null references public.teams(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  completed_through timestamptz not null,
  scan_through timestamptz,
  page_token text,
  next_page_token text,
  remaining jsonb,
  claim_token uuid,
  lease_until timestamptz,
  available_at timestamptz not null default now(),
  last_error text
);
alter table public.native_gmail_sync enable row level security;
revoke all on public.native_gmail_sync from public, anon, authenticated;
grant select, insert, update on public.native_gmail_sync to service_role;

create or replace function private.native_account_matches(e public.scoped_inbound_events)
returns boolean
language sql stable security invoker set search_path = ''
as $$
  select count(*) = 1
    and coalesce(bool_and(a.team_id = (e).team_id and a.workspace_id is not distinct from (e).workspace_id), false)
    and ((e).workspace_id is null or exists (
      select 1 from public.workspaces w where w.id = (e).workspace_id and w.team_id = (e).team_id
    ))
    and ((e).channel <> 'gmail' or not exists (
      select 1 from public.native_gmail_sync sync
      join public.gmail_credentials g on g.id = sync.credential_id
      where g.id::text = (e).receiving_account_id
        and (sync.account_email, sync.team_id, sync.workspace_id)
          is distinct from (g.email_address, g.team_id, g.workspace_id)
    ))
  from private.resolve_inbound_account((e).channel, (e).receiving_account_id) a;
$$;

create function public.claim_native_gmail_sync(p_exclude uuid[] default '{}')
returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  c public.gmail_credentials;
  s public.native_gmail_sync;
begin
  select g.* into c from public.gmail_credentials g
  join public.workspaces w on w.id = g.workspace_id and w.team_id = g.team_id
  left join public.native_gmail_sync state on state.credential_id = g.id
  where g.credential_type = 'oauth' and g.status = 'connected' and g.sync_enabled
    and not (g.id = any(p_exclude)) and coalesce(state.available_at, '-infinity') <= clock_timestamp()
    and coalesce(state.lease_until, '-infinity') <= clock_timestamp()
  order by state.available_at nulls first, g.id limit 1 for update of g skip locked;
  if not found then return null; end if;

  insert into public.native_gmail_sync as sync (
    credential_id, account_email, team_id, workspace_id, completed_through, scan_through, claim_token, lease_until
  ) values (
    c.id, c.email_address, c.team_id, c.workspace_id,
    least(coalesce(c.last_synced_at, clock_timestamp() - interval '24 hours'),
      date_trunc('second', clock_timestamp() - interval '5 seconds')),
    least(coalesce(c.last_synced_at + interval '24 hours', 'infinity'),
      date_trunc('second', clock_timestamp() - interval '5 seconds')),
    gen_random_uuid(), clock_timestamp() + interval '2 minutes'
  )
  on conflict (credential_id) do update set
    scan_through = coalesce(sync.scan_through, greatest(
      sync.completed_through, least(sync.completed_through + interval '24 hours',
        date_trunc('second', clock_timestamp() - interval '5 seconds'))
    )), claim_token = excluded.claim_token, lease_until = excluded.lease_until
  where coalesce(sync.lease_until, '-infinity') <= clock_timestamp()
  returning * into s;
  if not found then return null; end if;
  return to_jsonb(s) || jsonb_build_object('account_changed',
    (s.account_email, s.team_id, s.workspace_id) is distinct from (c.email_address, c.team_id, c.workspace_id));
end;
$$;

create function private.lock_native_gmail(p_id uuid, p_token uuid, p_allow_changed boolean default false)
returns public.native_gmail_sync
language plpgsql security invoker set search_path = ''
as $$
declare
  c public.gmail_credentials;
  s public.native_gmail_sync;
begin
  select g.* into c from public.gmail_credentials g
  join public.workspaces w on w.id = g.workspace_id and w.team_id = g.team_id
  where g.id = p_id and g.credential_type = 'oauth' and g.status = 'connected' and g.sync_enabled
  for share of g;
  if not found then return null; end if;
  select * into s from public.native_gmail_sync g
  where g.credential_id = p_id and g.claim_token = p_token and g.lease_until > clock_timestamp()
    and (p_allow_changed or
      (g.account_email, g.team_id, g.workspace_id) = (c.email_address, c.team_id, c.workspace_id))
  for update;
  return s;
end;
$$;

create function public.checkpoint_native_gmail_page(
  p_id uuid, p_token uuid, p_ids jsonb, p_next text
)
returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare
  s public.native_gmail_sync;
begin
  s := private.lock_native_gmail(p_id, p_token);
  if s.credential_id is null or s.remaining is not null then return false; end if;
  if jsonb_typeof(p_ids) is distinct from 'array' or jsonb_array_length(p_ids) > 20
    or length(p_next) > 4096 then raise exception 'Invalid Gmail page'; end if;
  update public.native_gmail_sync
  set remaining = p_ids, next_page_token = p_next where credential_id = p_id;
  return true;
end;
$$;

create function public.record_native_gmail_message(
  p_id uuid, p_token uuid, p_message_id text, p_payload jsonb
)
returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  s public.native_gmail_sync;
  event_id uuid;
begin
  s := private.lock_native_gmail(p_id, p_token);
  if s.credential_id is null or (s.remaining->>0) is distinct from p_message_id then return null; end if;
  if p_payload is not null then
    event_id := public.record_scoped_inbound_event('gmail', p_id::text, p_message_id, p_payload);
  end if;
  update public.native_gmail_sync set remaining = remaining - 0 where credential_id = p_id;
  return jsonb_build_object('event_id', event_id);
end;
$$;

create function public.release_native_gmail_sync(p_id uuid, p_token uuid, p_outcome text)
returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare
  s public.native_gmail_sync;
begin
  s := private.lock_native_gmail(p_id, p_token, p_outcome = 'account_changed');
  if s.credential_id is null then return false; end if;
  if p_outcome = 'page_done' then
    if s.remaining is distinct from '[]'::jsonb then return false; end if;
    update public.native_gmail_sync set
      completed_through = case when s.next_page_token is null then s.scan_through else completed_through end,
      scan_through = case when s.next_page_token is not null then s.scan_through end,
      page_token = s.next_page_token, next_page_token = null, remaining = null,
      available_at = clock_timestamp() + case when s.next_page_token is null then interval '10 minutes'
                                             else interval '0 seconds' end,
      last_error = null, claim_token = null, lease_until = null
    where credential_id = p_id;
  else
    update public.native_gmail_sync set
      page_token = case when p_outcome = 'invalid_page' then null else page_token end,
      available_at = clock_timestamp() + case p_outcome
        when 'rate_limited' then interval '20 minutes'
        when 'account_changed' then interval '1 hour'
        when 'yielded' then interval '0 seconds' else interval '5 minutes' end,
      last_error = case when p_outcome <> 'yielded' then left(p_outcome, 80) else last_error end,
      claim_token = null, lease_until = null
    where credential_id = p_id;
  end if;
  return true;
end;
$$;

revoke all on function public.claim_native_gmail_sync(uuid[]), private.lock_native_gmail(uuid,uuid,boolean),
  public.checkpoint_native_gmail_page(uuid,uuid,jsonb,text),
  public.record_native_gmail_message(uuid,uuid,text,jsonb), public.release_native_gmail_sync(uuid,uuid,text)
from public, anon, authenticated;
grant execute on function public.claim_native_gmail_sync(uuid[]), private.lock_native_gmail(uuid,uuid,boolean),
  public.checkpoint_native_gmail_page(uuid,uuid,jsonb,text),
  public.record_native_gmail_message(uuid,uuid,text,jsonb), public.release_native_gmail_sync(uuid,uuid,text)
to service_role;
