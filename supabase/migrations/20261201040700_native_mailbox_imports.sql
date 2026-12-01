alter table public.gmail_backfill_jobs
  add column native_owner boolean not null default false,
  add column credential_id uuid references public.gmail_credentials(id) on delete set null,
  add column account_email text,
  add column claim_token uuid,
  add column lease_until timestamptz,
  add column available_at timestamptz not null default now(),
  add column page_failures integer not null default 0,
  add column remaining jsonb,
  add column next_page_token text;

-- Bind new jobs at enqueue time. Existing cursors remain available to the legacy worker.
create function private.bind_gmail_import_account() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  select c.id, lower(c.email_address), c.team_id
    into new.credential_id, new.account_email, new.team_id
  from public.gmail_credentials c join public.workspaces w
    on w.id = c.workspace_id and w.team_id = c.team_id
  where c.workspace_id = new.workspace_id and c.team_id = new.team_id
    and c.status = 'connected' and c.credential_type = 'oauth'
    and (new.account_email is null or lower(c.email_address) = lower(new.account_email))
  order by c.updated_at desc, c.id limit 1;
  if new.credential_id is null then raise exception 'Connected Gmail mailbox required'; end if;
  return new;
end;
$$;

create trigger bind_gmail_import_account before insert on public.gmail_backfill_jobs
for each row execute function private.bind_gmail_import_account();

create function public.claim_native_gmail_import() returns jsonb
language sql security invoker set search_path = '' as $$
  with next_job as (
    select id from public.gmail_backfill_jobs
    where status in ('pending', 'running') and available_at <= now()
      and coalesce(lease_until, '-infinity') <= now()
    order by available_at, created_at, id limit 1 for update skip locked
  ), claimed as (
    update public.gmail_backfill_jobs j set status = 'running', native_owner = true, started_at = coalesce(started_at, now()),
      claim_token = gen_random_uuid(), lease_until = now() + interval '2 minutes'
    from next_job n where j.id = n.id
    returning j.*
  )
  select to_jsonb(claimed) from claimed
$$;

create function public.checkpoint_native_gmail_import(
  p_job uuid, p_token uuid, p_ids jsonb, p_next text
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare changed integer;
begin
  if coalesce(jsonb_array_length(p_ids), 100) > 10 then return false; end if;
  update public.gmail_backfill_jobs set remaining = p_ids, next_page_token = p_next
  where id = p_job and claim_token = p_token and lease_until > clock_timestamp() and remaining is null
    and (p_next is null or p_next is distinct from page_token);
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;

create function public.record_native_gmail_import(
  p_job uuid, p_token uuid, p_message text, p_payload jsonb
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare j public.gmail_backfill_jobs;
begin
  select b.* into j from public.gmail_backfill_jobs b
  join public.gmail_credentials c on c.id = b.credential_id and c.workspace_id = b.workspace_id
    and c.team_id = b.team_id and lower(c.email_address) = b.account_email
    and c.status = 'connected' and c.credential_type = 'oauth'
  where b.id = p_job and b.claim_token = p_token and b.lease_until > clock_timestamp()
    and b.remaining->>0 = p_message
  for update of b for share of c;
  if not found then return false; end if;
  if p_payload is not null then
    perform public.record_scoped_inbound_event('gmail', j.credential_id::text, p_message, p_payload);
  end if;
  update public.gmail_backfill_jobs set remaining = remaining - 0,
    messages_fetched = messages_fetched + 1,
    messages_forwarded = messages_forwarded + case when p_payload is not null then 1 else 0 end
  where id = j.id;
  return true;
end;
$$;

create function public.finish_native_gmail_import(
  p_job uuid, p_token uuid, p_outcome text
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare changed integer;
begin
  if p_outcome not in ('page_done', 'yielded', 'credential_unavailable', 'retry', 'invalid_page') then return false; end if;
  update public.gmail_backfill_jobs
  set status = case
        when p_outcome = 'page_done' and next_page_token is null then 'completed'
        when p_outcome = 'credential_unavailable' or (p_outcome in ('retry','invalid_page') and page_failures >= 4) then 'failed'
        else 'running' end,
      page_token = case when p_outcome = 'page_done' then next_page_token when p_outcome = 'invalid_page' then null else page_token end,
      next_page_token = case when p_outcome not in ('page_done','invalid_page') then next_page_token end,
      remaining = case when p_outcome not in ('page_done','invalid_page') then remaining end,
      completed_at = case when p_outcome = 'page_done' and next_page_token is null then now() end,
      available_at = case when p_outcome in ('page_done','yielded') then now() else now() + interval '10 minutes' end,
      page_failures = case when p_outcome = 'page_done' then 0
        when p_outcome = 'yielded' then page_failures else page_failures + 1 end,
      last_error = case when p_outcome = 'credential_unavailable' and account_email is null then 'legacy_cursor_requires_review'
        when p_outcome not in ('page_done','yielded') then p_outcome end,
      claim_token = null, lease_until = null
  where id = p_job and claim_token = p_token and lease_until > clock_timestamp()
    and (p_outcome <> 'page_done' or remaining = '[]'::jsonb);
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;

create table public.native_mailbox_sync (
  credential_id uuid primary key references public.gmail_credentials(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  account_key text not null,
  uid_validity text,
  last_uid bigint not null default 0,
  recovery_since timestamptz,
  claim_token uuid,
  lease_until timestamptz,
  available_at timestamptz not null default now(),
  last_error text,
  coverage_gap_at timestamptz
);
alter table public.native_mailbox_sync enable row level security;
revoke all on public.native_mailbox_sync from public, anon, authenticated;
grant select, insert, update on public.native_mailbox_sync to service_role;

create function private.mailbox_sync_account_key(c public.gmail_credentials) returns text
language sql immutable security invoker set search_path = '' as $$
  select md5(jsonb_build_array(lower(c.email_address), lower(c.imap_host), c.imap_port, c.imap_username, c.imap_tls)::text)
$$;

create function public.claim_native_mailbox_sync(p_exclude uuid[]) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare c public.gmail_credentials; s public.native_mailbox_sync;
begin
  select g.* into c from public.gmail_credentials g
  join public.workspaces w on w.id = g.workspace_id and w.team_id = g.team_id
  left join public.native_mailbox_sync m on m.credential_id = g.id
  where g.credential_type = 'imap' and g.status = 'connected' and g.sync_enabled and g.imap_host is not null
    and not (g.id = any(p_exclude))
    and coalesce(m.lease_until, '-infinity') <= now() and coalesce(m.available_at, '-infinity') <= now()
  order by m.available_at nulls first, g.id limit 1 for update of g skip locked;
  if not found then return null; end if;

  insert into public.native_mailbox_sync (credential_id, team_id, workspace_id, account_key, claim_token, lease_until)
    values (c.id, c.team_id, c.workspace_id, private.mailbox_sync_account_key(c), gen_random_uuid(), now() + interval '2 minutes')
  on conflict (credential_id) do update set claim_token = excluded.claim_token, lease_until = excluded.lease_until
  where coalesce(native_mailbox_sync.lease_until, '-infinity') <= now()
  returning * into s;
  if not found then return null; end if;
  return to_jsonb(s) || jsonb_build_object('account_changed',
    (s.team_id, s.workspace_id, s.account_key) is distinct from (c.team_id, c.workspace_id, private.mailbox_sync_account_key(c)));
end;
$$;

create function public.complete_native_mailbox_page(
  p_id uuid, p_token uuid, p_validity text, p_last_uid bigint, p_recovery_since timestamptz, p_events jsonb, p_error text
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare c public.gmail_credentials; s public.native_mailbox_sync; e jsonb;
begin
  -- Same lock order as claim.
  select * into c from public.gmail_credentials where id = p_id for share;
  select * into s from public.native_mailbox_sync
  where credential_id = p_id and claim_token = p_token and lease_until > clock_timestamp() for update;
  if not found then return false; end if;

  if p_error is not null then
    update public.native_mailbox_sync set claim_token = null, lease_until = null, available_at = now() + interval '10 minutes',
      last_error = case when p_error in ('credential_unavailable', 'destination_denied', 'account_changed') then p_error else 'sync_failed' end
    where credential_id = p_id;
    return true;
  end if;
  if c.id is null or c.status <> 'connected' or not c.sync_enabled or c.credential_type <> 'imap'
    or (s.team_id, s.workspace_id, s.account_key) is distinct from (c.team_id, c.workspace_id, private.mailbox_sync_account_key(c))
    or p_validity !~ '^[0-9]{1,10}$' or p_last_uid not between 0 and 4294967295
    or (p_validity = s.uid_validity and p_last_uid < s.last_uid)
    or coalesce(jsonb_array_length(p_events), 100) > 15 then return false; end if;

  for e in select value from jsonb_array_elements(p_events) loop
    perform public.record_scoped_inbound_event('email', p_id::text, e->>'id', e->'payload');
  end loop;

  update public.native_mailbox_sync set claim_token = null, lease_until = null, available_at = now(),
    last_error = null, uid_validity = p_validity, last_uid = p_last_uid, recovery_since = p_recovery_since,
    coverage_gap_at = case when s.uid_validity is not null and s.uid_validity <> p_validity then now() else s.coverage_gap_at end
  where credential_id = p_id;
  return true;
end;
$$;

revoke all on function private.bind_gmail_import_account(), public.claim_native_gmail_import(),
  public.record_native_gmail_import(uuid,uuid,text,jsonb), public.finish_native_gmail_import(uuid,uuid,text),
  public.checkpoint_native_gmail_import(uuid,uuid,jsonb,text),
  private.mailbox_sync_account_key(public.gmail_credentials), public.claim_native_mailbox_sync(uuid[]),
  public.complete_native_mailbox_page(uuid,uuid,text,bigint,timestamptz,jsonb,text) from public, anon, authenticated;
grant execute on function public.claim_native_gmail_import(), private.bind_gmail_import_account(),
  public.record_native_gmail_import(uuid,uuid,text,jsonb), public.finish_native_gmail_import(uuid,uuid,text),
  public.checkpoint_native_gmail_import(uuid,uuid,jsonb,text),
  private.mailbox_sync_account_key(public.gmail_credentials), public.claim_native_mailbox_sync(uuid[]),
  public.complete_native_mailbox_page(uuid,uuid,text,bigint,timestamptz,jsonb,text) to service_role;
