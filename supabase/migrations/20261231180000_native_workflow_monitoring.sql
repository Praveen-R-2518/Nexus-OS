-- Native workflow monitoring (Task 20). Installing this migration does not activate Cron.
-- Heartbeats, run history and alerts are service-role only. Tenant APIs read through
-- server routes after requireApiTenantContext(); authenticated clients have no direct grants.

create table public.native_workflow_heartbeats (
  workflow_key text primary key,
  enabled boolean not null default false,
  cadence_seconds integer not null check (cadence_seconds > 0),
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  last_empty_at timestamptz,
  last_outcome text check (last_outcome in ('success', 'empty', 'partial', 'failed', 'paused', 'disabled')),
  last_http_status integer,
  consecutive_failures integer not null default 0,
  last_error_code text,
  last_counts jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.native_workflow_runs (
  id uuid primary key default gen_random_uuid(),
  workflow_key text not null,
  attempted_at timestamptz not null default now(),
  finished_at timestamptz not null default now(),
  outcome text not null check (outcome in ('success', 'empty', 'partial', 'failed', 'paused', 'disabled')),
  useful boolean not null default false,
  http_status integer,
  duration_ms integer,
  error_code text,
  counts jsonb not null default '{}'::jsonb
);

create index native_workflow_runs_workflow_attempted_idx
  on public.native_workflow_runs (workflow_key, attempted_at desc);
create index native_workflow_runs_attempted_idx
  on public.native_workflow_runs (attempted_at);

create table public.native_workflow_alerts (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null unique,
  workflow_key text not null,
  team_id uuid references public.teams (id) on delete cascade,
  alert_type text not null,
  status text not null check (status in ('firing', 'resolved')),
  severity text not null check (severity in ('warning', 'critical')),
  summary text not null,
  details jsonb not null default '{}'::jsonb,
  first_fired_at timestamptz not null default now(),
  last_fired_at timestamptz not null default now(),
  last_notified_at timestamptz,
  notify_count integer not null default 0,
  resolved_at timestamptz,
  cooldown_until timestamptz
);

create index native_workflow_alerts_status_idx
  on public.native_workflow_alerts (status, last_fired_at desc);
create index native_workflow_alerts_team_idx
  on public.native_workflow_alerts (team_id, status)
  where team_id is not null;

create table public.native_monitoring_state (
  id boolean primary key default true check (id),
  last_evaluated_at timestamptz,
  last_external_heartbeat_at timestamptz,
  last_external_heartbeat_ok boolean,
  last_alert_dispatch_at timestamptz,
  notifications_hour_window_start timestamptz,
  notifications_hour_count integer not null default 0,
  updated_at timestamptz not null default now()
);

insert into public.native_monitoring_state (id) values (true);

alter table public.native_workflow_heartbeats enable row level security;
alter table public.native_workflow_runs enable row level security;
alter table public.native_workflow_alerts enable row level security;
alter table public.native_monitoring_state enable row level security;

revoke all on table public.native_workflow_heartbeats from public, anon, authenticated;
revoke all on table public.native_workflow_runs from public, anon, authenticated;
revoke all on table public.native_workflow_alerts from public, anon, authenticated;
revoke all on table public.native_monitoring_state from public, anon, authenticated;

grant select, insert, update, delete on table public.native_workflow_heartbeats to service_role;
grant select, insert, update, delete on table public.native_workflow_runs to service_role;
grant select, insert, update, delete on table public.native_workflow_alerts to service_role;
grant select, insert, update, delete on table public.native_monitoring_state to service_role;

create function public.cleanup_native_monitoring(
  p_run_retention interval default interval '14 days',
  p_alert_retention interval default interval '30 days'
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_runs integer;
  v_alerts integer;
begin
  delete from public.native_workflow_runs
    where attempted_at < clock_timestamp() - p_run_retention;
  get diagnostics v_runs = row_count;

  delete from public.native_workflow_alerts
    where status = 'resolved'
      and resolved_at is not null
      and resolved_at < clock_timestamp() - p_alert_retention;
  get diagnostics v_alerts = row_count;

  return jsonb_build_object('runs_deleted', v_runs, 'alerts_deleted', v_alerts);
end;
$$;

revoke all on function public.cleanup_native_monitoring(interval, interval) from public, anon, authenticated;
grant execute on function public.cleanup_native_monitoring(interval, interval) to service_role;

create function public.native_monitoring_ping()
returns boolean
language sql
security invoker
set search_path = ''
as $$
  select true;
$$;

revoke all on function public.native_monitoring_ping() from public, anon, authenticated;
grant execute on function public.native_monitoring_ping() to service_role;

create function public.record_native_workflow_run(
  p_workflow_key text,
  p_outcome text,
  p_useful boolean,
  p_http_status integer,
  p_duration_ms integer,
  p_error_code text,
  p_counts jsonb,
  p_enabled boolean,
  p_cadence_seconds integer
) returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_success boolean := p_outcome in ('success', 'empty');
  v_failed boolean := p_outcome in ('failed', 'partial');
begin
  insert into public.native_workflow_runs
    (workflow_key, outcome, useful, http_status, duration_ms, error_code, counts)
  values
    (p_workflow_key, p_outcome, p_useful, p_http_status, p_duration_ms, p_error_code, coalesce(p_counts, '{}'::jsonb));

  insert into public.native_workflow_heartbeats as h
    (workflow_key, enabled, cadence_seconds, last_attempt_at, last_success_at, last_empty_at,
     last_outcome, last_http_status, consecutive_failures, last_error_code, last_counts, updated_at)
  values
    (p_workflow_key, p_enabled, p_cadence_seconds, clock_timestamp(),
     case when v_success then clock_timestamp() else null end,
     case when p_outcome = 'empty' then clock_timestamp() else null end,
     p_outcome, p_http_status, case when v_failed then 1 else 0 end, p_error_code,
     coalesce(p_counts, '{}'::jsonb), clock_timestamp())
  on conflict (workflow_key) do update set
    enabled = excluded.enabled,
    cadence_seconds = excluded.cadence_seconds,
    last_attempt_at = excluded.last_attempt_at,
    last_success_at = case when v_success then excluded.last_attempt_at else h.last_success_at end,
    last_empty_at = case when p_outcome = 'empty' then excluded.last_attempt_at else h.last_empty_at end,
    last_outcome = excluded.last_outcome,
    last_http_status = excluded.last_http_status,
    consecutive_failures = case when v_failed then h.consecutive_failures + 1 else 0 end,
    last_error_code = excluded.last_error_code,
    last_counts = excluded.last_counts,
    updated_at = excluded.updated_at;
end;
$$;

revoke all on function public.record_native_workflow_run(text, text, boolean, integer, integer, text, jsonb, boolean, integer)
  from public, anon, authenticated;
grant execute on function public.record_native_workflow_run(text, text, boolean, integer, integer, text, jsonb, boolean, integer)
  to service_role;

create function public.native_monitoring_queue_snapshots(p_team_id uuid default null)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_org uuid;
begin
  if p_team_id is not null then
    select organization_id into v_org from public.teams where id = p_team_id;
  end if;

  return jsonb_build_array(
    public.native_monitoring_pack('followups', (
      select jsonb_build_object(
        'pending', count(*) filter (where status in ('pending','scheduled') and scheduled_for <= v_now),
        'processing', count(*) filter (where status = 'processing'),
        'failed', count(*) filter (where status = 'failed'),
        'exhausted', 0,
        'expired_leases', count(*) filter (where status = 'processing' and claim_expires_at is not null and claim_expires_at <= v_now),
        'needs_review', 0,
        'oldest', min(scheduled_for) filter (where status in ('pending','scheduled') and scheduled_for <= v_now)
      )
      from public.followups
      where team_id is not null and (p_team_id is null or team_id = p_team_id)
    ), v_now),
    public.native_monitoring_pack('people-matching', (
      select jsonb_build_object(
        'pending', count(*) filter (where status = 'queued' and run_after <= v_now),
        'processing', count(*) filter (where status = 'running'),
        'failed', count(*) filter (where status = 'failed'),
        'exhausted', count(*) filter (where status = 'failed' and attempts >= 8),
        'expired_leases', count(*) filter (where status = 'running' and locked_at < v_now - interval '6 minutes'),
        'needs_review', 0,
        'oldest', min(run_after) filter (where status = 'queued' and run_after <= v_now)
      )
      from public.background_jobs
      where kind = 'people.match' and (p_team_id is null or team_id = p_team_id)
    ), v_now),
    public.native_monitoring_pack('daily-report', (
      select jsonb_build_object(
        'pending', count(*) filter (where completed = false and available_at <= v_now),
        'processing', count(*) filter (where completed = false and claim_token is not null and available_at > v_now),
        'failed', 0,
        'exhausted', 0,
        'expired_leases', count(*) filter (where completed = false and claim_token is not null and available_at <= v_now),
        'needs_review', 0,
        'oldest', min(available_at) filter (where completed = false)
      )
      from public.daily_report_runs
      where p_team_id is null or team_id = p_team_id
    ), v_now),
    public.native_monitoring_pack('native-inbound', (
      select jsonb_build_object(
        'pending', count(*) filter (where status = 'received' and available_at <= v_now),
        'processing', count(*) filter (where status = 'processing'),
        'failed', count(*) filter (where status = 'failed'),
        'exhausted', count(*) filter (where status = 'failed' and attempts >= 5),
        'expired_leases', count(*) filter (where status = 'processing' and claim_expires_at is not null and claim_expires_at <= v_now),
        'needs_review', 0,
        'oldest', min(received_at) filter (where status in ('received','processing'))
      )
      from public.scoped_inbound_events
      where p_team_id is null or team_id = p_team_id
    ), v_now),
    public.native_monitoring_pack('native-gmail', (
      select jsonb_build_object(
        'pending', count(*) filter (where available_at <= v_now and coalesce(lease_until, '-infinity') <= v_now),
        'processing', count(*) filter (where lease_until > v_now),
        'failed', count(*) filter (where last_error is not null),
        'exhausted', 0,
        'expired_leases', count(*) filter (where lease_until is not null and lease_until <= v_now),
        'needs_review', 0,
        'oldest', min(available_at) filter (where available_at <= v_now)
      )
      from public.native_gmail_sync
      where p_team_id is null or team_id = p_team_id
    ), v_now),
    public.native_monitoring_pack('gmail-import', (
      select jsonb_build_object(
        'pending', count(*) filter (where status in ('pending','running') and available_at <= v_now and coalesce(lease_until, '-infinity') <= v_now),
        'processing', count(*) filter (where status = 'running' and lease_until > v_now),
        'failed', count(*) filter (where status = 'failed'),
        'exhausted', 0,
        'expired_leases', count(*) filter (where status = 'running' and lease_until is not null and lease_until <= v_now),
        'needs_review', 0,
        'oldest', min(available_at) filter (where status in ('pending','running'))
      )
      from public.gmail_backfill_jobs
      where coalesce(native_owner, false) = true and (p_team_id is null or team_id = p_team_id)
    ), v_now),
    public.native_monitoring_pack('native-mailbox', (
      select jsonb_build_object(
        'pending', count(*) filter (where available_at <= v_now and coalesce(lease_until, '-infinity') <= v_now),
        'processing', count(*) filter (where lease_until > v_now),
        'failed', count(*) filter (where last_error is not null),
        'exhausted', 0,
        'expired_leases', count(*) filter (where lease_until is not null and lease_until <= v_now),
        'needs_review', 0,
        'oldest', min(available_at) filter (where available_at <= v_now)
      )
      from public.native_mailbox_sync
      where p_team_id is null or team_id = p_team_id
    ), v_now),
    public.native_monitoring_pack('native-outbound', (
      select jsonb_build_object(
        'pending', count(*) filter (where status = 'queued' and available_at <= v_now),
        'processing', count(*) filter (where status in ('claiming','sending')),
        'failed', count(*) filter (where status = 'failed'),
        'exhausted', count(*) filter (where status = 'failed' and attempts >= 5),
        'expired_leases', count(*) filter (where status in ('claiming','sending') and lease_until is not null and lease_until <= v_now),
        'needs_review', count(*) filter (where status = 'needs_review'),
        'oldest', min(available_at) filter (where status = 'queued')
      )
      from public.outbound_jobs
      where approved_revision is not null and (p_team_id is null or team_id = p_team_id)
    ), v_now),
    public.native_monitoring_pack('social-publication', (
      select jsonb_build_object(
        'pending', count(*) filter (where status = 'queued' and available_at <= v_now),
        'processing', count(*) filter (where status in ('claimed','publishing')),
        'failed', count(*) filter (where status = 'failed'),
        'exhausted', 0,
        'expired_leases', count(*) filter (where status in ('claimed','publishing') and lease_until is not null and lease_until <= v_now),
        'needs_review', count(*) filter (where status = 'needs_review'),
        'oldest', min(available_at) filter (where status = 'queued')
      )
      from public.social_publication_jobs
      where p_team_id is null or organization_id = v_org
    ), v_now),
    public.native_monitoring_pack('creative', (
      select jsonb_build_object(
        'pending', count(*) filter (where response is null and expires_at > v_now),
        'processing', 0,
        'failed', 0,
        'exhausted', 0,
        'expired_leases', count(*) filter (where response is null and expires_at <= v_now),
        'needs_review', 0,
        'oldest', min(expires_at) filter (where response is null)
      )
      from private.post_creative_requests
      where p_team_id is null or organization_id = v_org
    ), v_now),
    public.native_monitoring_pack('native-monitoring', '{}'::jsonb, v_now)
  );
end;
$$;

create function public.native_monitoring_pack(p_key text, p_row jsonb, p_now timestamptz)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'workflow_key', p_key,
    'pending', coalesce((p_row->>'pending')::int, 0),
    'processing', coalesce((p_row->>'processing')::int, 0),
    'failed', coalesce((p_row->>'failed')::int, 0),
    'exhausted', coalesce((p_row->>'exhausted')::int, 0),
    'expired_leases', coalesce((p_row->>'expired_leases')::int, 0),
    'needs_review', coalesce((p_row->>'needs_review')::int, 0),
    'oldest_waiting_at', p_row->>'oldest',
    'backlog_age_seconds', case
      when p_row->>'oldest' is null then null
      else greatest(0, round(extract(epoch from (p_now - (p_row->>'oldest')::timestamptz)))::int)
    end
  );
$$;

create function public.native_monitoring_review_items(p_team_id uuid default null, p_limit integer default 25)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(item order by waiting_at), '[]'::jsonb)
  from (
    select jsonb_build_object(
      'workflow_key', workflow_key,
      'job_id', job_id,
      'status', status,
      'reason', reason,
      'age_seconds', greatest(0, round(extract(epoch from (clock_timestamp() - waiting_at)))::int)
    ) as item, waiting_at
    from (
      select 'native-outbound'::text as workflow_key, id::text as job_id, status,
        'unknown_delivery'::text as reason, created_at as waiting_at
      from public.outbound_jobs
      where status = 'needs_review' and (p_team_id is null or team_id = p_team_id)
      union all
      select 'social-publication', id::text, status, 'unknown_publication', available_at
      from public.social_publication_jobs
      where status = 'needs_review' and (
        p_team_id is null or organization_id = (select organization_id from public.teams where id = p_team_id)
      )
      union all
      select 'native-inbound', id::text, status, 'failed_stage', received_at
      from public.scoped_inbound_events
      where status = 'failed' and (p_team_id is null or team_id = p_team_id)
      union all
      select 'people-matching', id::text, status, 'failed_job', created_at
      from public.background_jobs
      where kind = 'people.match' and status = 'failed' and (p_team_id is null or team_id = p_team_id)
    ) review
    order by waiting_at
    limit greatest(1, least(coalesce(p_limit, 25), 50))
  ) bounded;
$$;

revoke all on function public.native_monitoring_queue_snapshots(uuid) from public, anon, authenticated;
revoke all on function public.native_monitoring_pack(text, jsonb, timestamptz) from public, anon, authenticated;
revoke all on function public.native_monitoring_review_items(uuid, integer) from public, anon, authenticated;
grant execute on function public.native_monitoring_queue_snapshots(uuid) to service_role;
grant execute on function public.native_monitoring_pack(text, jsonb, timestamptz) to service_role;
grant execute on function public.native_monitoring_review_items(uuid, integer) to service_role;

create or replace function private.workflow_scheduler_config(p_job text)
returns table (destination text, token text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_prefix text;
begin
  case p_job
    when 'gmail-import' then v_prefix := 'nexus_gmail_import_scheduler';
    when 'native-mailbox' then v_prefix := 'nexus_native_mailbox_scheduler';
    when 'native-outbound' then v_prefix := 'nexus_native_outbound_scheduler';
    when 'social-publication' then v_prefix := 'nexus_social_publication_scheduler';
    when 'people-matching' then v_prefix := 'nexus_people_match_scheduler';
    when 'native-inbound' then v_prefix := 'nexus_native_inbound_scheduler';
    when 'native-gmail' then v_prefix := 'nexus_native_gmail_scheduler';
    when 'daily-report' then v_prefix := 'nexus_daily_report_scheduler';
    when 'native-monitoring' then v_prefix := 'nexus_native_monitoring_scheduler';
    else raise exception 'Unknown workflow scheduler';
  end case;

  select trim(decrypted_secret) into strict destination
    from vault.decrypted_secrets where name = v_prefix || '_url';
  select trim(decrypted_secret) into strict token
    from vault.decrypted_secrets where name = v_prefix || '_token';

  if destination is null
    or destination !~ '^https://[a-zA-Z0-9.-]+/api/internal/scheduler/[a-z-]+$'
    or split_part(destination, '/', 7) <> p_job
    or token is null or token !~ '^[A-Za-z0-9_-]{32,}$' then
    raise exception 'Workflow scheduler Vault configuration is invalid';
  end if;
  return next;
exception
  when no_data_found or too_many_rows then
    raise exception 'Workflow scheduler Vault configuration is missing or ambiguous';
end;
$$;

create or replace function private.dispatch_workflow_scheduler(p_job text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_config record;
  v_request_id bigint;
  v_colombo timestamp := statement_timestamp() at time zone 'Asia/Colombo';
  v_latest_date date;
  v_timeout integer;
  v_heartbeat text;
begin
  case p_job
    when 'gmail-import' then
      if not exists (
        select 1 from public.gmail_backfill_jobs where status in ('pending','running')
          and available_at <= now() and coalesce(lease_until,'-infinity') <= now()
      ) then return; end if;
      v_timeout := 60000;
    when 'native-mailbox' then
      if not exists (
        select 1 from public.gmail_credentials c left join public.native_mailbox_sync m on m.credential_id = c.id
        where c.credential_type = 'imap' and c.status = 'connected' and c.sync_enabled and c.imap_host is not null
          and coalesce(m.available_at,'-infinity') <= now() and coalesce(m.lease_until,'-infinity') <= now()
      ) then return; end if;
      v_timeout := 60000;
    when 'native-outbound' then
      if not exists (
        select 1 from public.outbound_jobs j where j.approved_revision is not null
          and ((j.status = 'queued' and j.available_at <= now())
            or (j.status in ('sending','claiming') and j.lease_until <= now())
            or (j.status = 'needs_review' and j.channel in ('email','gmail') and j.available_at <= now()
              and j.dispatch_started_at > now() - interval '1 day'))
        union all select 1 from public.scoped_inbound_events where held_outbound_intent->>'status' = 'held'
      ) then return; end if;
      v_timeout := 60000;
    when 'social-publication' then
      if not exists (
        select 1 from public.social_posts where status = 'scheduled' and scheduled_at <= now()
          and (approval_status = 'approved' or approved_at is not null) and approval_status is distinct from 'rejected'
        union all select 1 from public.social_publication_jobs where status in ('queued','claimed','publishing')
          and available_at <= now() and coalesce(lease_until,'-infinity') <= now()
      ) then return; end if;
      v_timeout := 60000;
    when 'native-inbound' then
      if not exists (
        select 1 from public.scoped_inbound_events
        where status in ('received', 'processing') and available_at <= statement_timestamp()
      ) then return; end if;
      v_timeout := 60000;
    when 'native-gmail' then
      if not exists (
        select 1 from public.gmail_credentials c
        left join public.native_gmail_sync g on g.credential_id = c.id
        where c.credential_type = 'oauth' and c.sync_enabled and c.status = 'connected'
          and coalesce(g.available_at, '-infinity') <= statement_timestamp()
          and coalesce(g.lease_until, '-infinity') <= statement_timestamp()
      ) then return; end if;
      v_timeout := 60000;
    when 'people-matching' then
      if not exists (
        select 1 from public.background_jobs j
        where j.kind = 'people.match' and (
          (j.status = 'queued' and j.run_after <= statement_timestamp())
          or (j.status = 'running' and j.locked_at < statement_timestamp() - interval '6 minutes')
        )
      ) then return; end if;
      v_timeout := 300000;
    when 'daily-report' then
      v_latest_date := v_colombo::date;
      if v_colombo::time < time '08:00' then v_latest_date := v_latest_date - 1; end if;
      if not exists (select 1 from public.pending_daily_reports(v_latest_date)) then return; end if;
      v_timeout := 120000;
    when 'native-monitoring' then
      -- Always dispatch. Empty worker queues skip their own HTTP calls, so monitoring
      -- cannot depend on those ticks to prove the scheduler and database are alive.
      v_timeout := 60000;
    else raise exception 'Unknown workflow scheduler';
  end case;

  select * into v_config from private.workflow_scheduler_config(p_job);
  v_request_id := net.http_post(
    url := v_config.destination,
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_config.token
    ),
    timeout_milliseconds := v_timeout
  );
  raise log 'nexus-% pid=% request_id=%', p_job, pg_backend_pid(), v_request_id;

  if p_job = 'native-monitoring' then
    begin
      select trim(decrypted_secret) into v_heartbeat
        from vault.decrypted_secrets where name = 'nexus_native_monitoring_heartbeat_url';
      if v_heartbeat ~ '^https://[a-zA-Z0-9.-]+/' then
        perform net.http_get(url := v_heartbeat, timeout_milliseconds := 5000);
      end if;
    exception
      when no_data_found or too_many_rows then
        null;
    end;
  end if;
end;
$$;

revoke all on function private.workflow_scheduler_config(text),
  private.dispatch_workflow_scheduler(text) from public, anon, authenticated, service_role;
