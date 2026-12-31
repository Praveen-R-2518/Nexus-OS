-- Task 20. No scheduler activation or change of queue ownership.
alter table public.native_workflow_alerts
  add column notification_token uuid,
  add column notification_until timestamptz,
  add column recovery_pending boolean not null default false;

-- Keep historical mail out of the ten-minute queue scan.
create index native_monitoring_inbound_open_idx on public.scoped_inbound_events(team_id, status)
  where status <> 'processed';
create index native_monitoring_inbound_completed_idx on public.scoped_inbound_events(team_id, processed_at desc)
  where status = 'processed' and not historical;

-- Serialize only the reservation, never a webhook call. Failed sends use quota too.
create function public.claim_monitoring_alerts(
  p_conditions jsonb, p_external boolean, p_token uuid, p_now timestamptz
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_state public.native_monitoring_state;
  v_batch jsonb;
  v_now timestamptz;
begin
  select * into strict v_state from public.native_monitoring_state where id for update;
  v_now := clock_timestamp();
  if v_state.notifications_hour_window_start is null
     or v_state.notifications_hour_window_start <= p_now - interval '1 hour' then
    v_state.notifications_hour_window_start := p_now;
    v_state.notifications_hour_count := 0;
  end if;

  insert into public.native_workflow_alerts as a
    (fingerprint, workflow_key, alert_type, status, severity, summary, details, first_fired_at, last_fired_at)
  select c.fingerprint, c.workflow_key, c.alert_type, 'firing', c.severity, c.summary, c.details, p_now, p_now
  from jsonb_to_recordset(p_conditions) as c(
    fingerprint text, workflow_key text, alert_type text, severity text, summary text, details jsonb
  )
  where (c.alert_type = 'external_heartbeat') = p_external
  on conflict (fingerprint) do update set
    summary = excluded.summary, severity = excluded.severity, details = excluded.details,
    first_fired_at = case when a.status = 'resolved' then p_now else a.first_fired_at end,
    last_fired_at = p_now, status = 'firing', resolved_at = null, recovery_pending = false,
    last_notified_at = case when a.status = 'firing' or a.recovery_pending then a.last_notified_at end,
    cooldown_until = case when a.status = 'firing' or a.recovery_pending then a.cooldown_until end
  where a.team_id is null and coalesce(a.notification_until, '-infinity') <= v_now;

  update public.native_workflow_alerts a set
    status = 'resolved', resolved_at = p_now, recovery_pending = a.last_notified_at is not null
  where a.team_id is null and a.status = 'firing' and (a.alert_type = 'external_heartbeat') = p_external
    and coalesce(a.notification_until, '-infinity') <= v_now
    and not exists (select 1 from jsonb_array_elements(p_conditions) c where c->>'fingerprint' = a.fingerprint);

  if p_token is null then return '[]'::jsonb; end if;
  with due as (
    select id from public.native_workflow_alerts
    where team_id is null and (alert_type = 'external_heartbeat') = p_external
      and coalesce(notification_until, '-infinity') <= v_now
      and (recovery_pending or (status = 'firing' and coalesce(cooldown_until, '-infinity') <= p_now))
    order by recovery_pending desc, last_notified_at nulls first, first_fired_at, fingerprint
    limit greatest(0, 20 - v_state.notifications_hour_count)
  ), claimed as (
    update public.native_workflow_alerts a
      set notification_token = p_token, notification_until = v_now + interval '90 seconds'
    from due where a.id = due.id returning a.*
  )
  select coalesce(jsonb_agg(claimed), '[]'::jsonb) into v_batch from claimed;

  if jsonb_array_length(v_batch) > 0 then
    update public.native_monitoring_state set last_alert_dispatch_at = p_now,
      notifications_hour_window_start = v_state.notifications_hour_window_start,
      notifications_hour_count = v_state.notifications_hour_count + jsonb_array_length(v_batch),
      updated_at = v_now where id;
  end if;
  return v_batch;
end;
$$;

create function public.finish_monitoring_alerts(p_token uuid, p_delivered text[], p_now timestamptz)
returns void language sql security invoker set search_path = '' as $$
  update public.native_workflow_alerts set
    notification_token = null, notification_until = null,
    recovery_pending = recovery_pending and not (fingerprint = any(p_delivered)),
    notify_count = notify_count + (fingerprint = any(p_delivered))::int,
    last_notified_at = case when fingerprint = any(p_delivered) then p_now else last_notified_at end,
    cooldown_until = case when fingerprint = any(p_delivered) then p_now + interval '30 minutes' else cooldown_until end
  where notification_token = p_token and notification_until > clock_timestamp();
$$;

-- Aggregate at the database so PostgREST result limits cannot truncate usage.
create function public.native_monitoring_ai_usage(p_team_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('calls',count(*),'input_tokens',coalesce(sum(input_tokens),0),
    'output_tokens',coalesce(sum(output_tokens),0))
  from public.ai_usage where created_at >= now() - interval '24 hours'
    and (p_team_id is null or team_id = p_team_id);
$$;

revoke all on function public.claim_monitoring_alerts(jsonb,boolean,uuid,timestamptz),
  public.finish_monitoring_alerts(uuid,text[],timestamptz), public.native_monitoring_ai_usage(uuid)
  from public, anon, authenticated;
grant execute on function public.claim_monitoring_alerts(jsonb,boolean,uuid,timestamptz),
  public.finish_monitoring_alerts(uuid,text[],timestamptz), public.native_monitoring_ai_usage(uuid)
  to service_role;

-- Progress, idle ticks and successful completions have different meanings.
alter table public.native_workflow_runs drop constraint native_workflow_runs_outcome_check,
  add constraint native_workflow_runs_outcome_check check (
    outcome in ('success','empty','partial','failed','paused','disabled','progress'));
alter table public.native_workflow_heartbeats drop constraint native_workflow_heartbeats_last_outcome_check,
  add constraint native_workflow_heartbeats_last_outcome_check check (
    last_outcome in ('success','empty','partial','failed','paused','disabled','progress'));

-- An empty run used to overwrite the last completion. Recover only recorded successes.
update public.native_workflow_heartbeats h set last_success_at = (
  select max(finished_at) from public.native_workflow_runs r
  where r.workflow_key = h.workflow_key and r.outcome = 'success'
) where h.last_success_at = h.last_empty_at or h.last_outcome = 'empty';

create or replace function public.record_native_workflow_run(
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
  v_success boolean := p_outcome = 'success';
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

create or replace function public.native_monitoring_pack(p_key text, p_row jsonb, p_now timestamptz)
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
    'last_completed_at', p_row->>'completed',
    'oldest_waiting_at', p_row->>'oldest',
    'backlog_age_seconds', case
      when p_row->>'oldest' is null then null
      else greatest(0, round(extract(epoch from (p_now - (p_row->>'oldest')::timestamptz)))::int)
    end
  );
$$;

create or replace function public.native_monitoring_queue_snapshots(p_team_id uuid default null)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_org uuid;
  v_latest date := ((v_now at time zone 'Asia/Colombo') - interval '8 hours')::date;
begin
  if p_team_id is not null then
    -- Organization-only rows cannot be attributed to one team in a shared organization.
    select t.organization_id into v_org from public.teams t where t.id = p_team_id
      and not exists (select 1 from public.teams other
        where other.organization_id = t.organization_id and other.id <> t.id);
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
      where status in ('pending','scheduled','processing','failed') and team_id is not null
        and (p_team_id is null or team_id = p_team_id)
    ), v_now),
    public.native_monitoring_pack('people-matching', (
      select jsonb_build_object(
        'completed', max(updated_at) filter (where status = 'completed'),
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
      -- Same eligibility window as pending_daily_reports, without the worker's batch limit.
      with eligible as (
        select b.team_id, d.report_date,
          (d.report_date::timestamp + interval '8 hours') at time zone 'Asia/Colombo' as due_at
        from (select team_id, min(created_at) as created_at from public.business_profiles
          where team_id is not null and (p_team_id is null or team_id = p_team_id) group by team_id) b
        cross join lateral (select v_latest - n as report_date from generate_series(0,2) n) d
        where b.created_at < ((d.report_date + 1)::timestamp at time zone 'Asia/Colombo')
      ), missing as (
        select e.*, r.claim_token, r.available_at
        from eligible e left join public.daily_report_runs r using (team_id,report_date)
        where not coalesce(r.completed,false) and not exists (
          select 1 from public.daily_reports d where d.team_id = e.team_id and d.report_date = e.report_date)
      )
      select jsonb_build_object(
        'pending', count(*) filter (where available_at is null or available_at <= v_now),
        'processing', count(*) filter (where claim_token is not null and available_at > v_now),
        'expired_leases', count(*) filter (where claim_token is not null and available_at <= v_now),
        'oldest', min(coalesce(available_at,due_at)) filter (where available_at is null or available_at <= v_now),
        'completed', (select max(available_at) from public.daily_report_runs
          where completed and claim_token is null and (p_team_id is null or team_id = p_team_id))
      ) from missing
    ), v_now),
    public.native_monitoring_pack('native-inbound', (
      select jsonb_build_object(
        'completed', (select max(processed_at) from public.scoped_inbound_events
          where team_id = p_team_id and status = 'processed' and not historical),
        'pending', count(*) filter (where status = 'received' and available_at <= v_now),
        'processing', count(*) filter (where status = 'processing'),
        'failed', count(*) filter (where status = 'failed'),
        'exhausted', count(*) filter (where status = 'failed' and attempts >= 5),
        'expired_leases', count(*) filter (where status = 'processing' and claim_expires_at is not null and claim_expires_at <= v_now),
        'needs_review', 0,
        'oldest', min(available_at) filter (where status = 'received' and available_at <= v_now)
      )
      from public.scoped_inbound_events
      where status <> 'processed' and (p_team_id is null or team_id = p_team_id)
    ), v_now),
    public.native_monitoring_pack('native-gmail', (
      select jsonb_build_object(
        'pending', count(*) filter (where available_at <= v_now and coalesce(lease_until, '-infinity') <= v_now),
        'processing', count(*) filter (where lease_until > v_now),
        'failed', count(*) filter (where last_error is not null),
        'exhausted', 0,
        'expired_leases', count(*) filter (where lease_until is not null and lease_until <= v_now),
        'needs_review', 0,
        'oldest', min(available_at) filter (where available_at <= v_now and coalesce(lease_until,'-infinity') <= v_now)
      )
      from (
        select coalesce(s.available_at,c.updated_at,v_now) as available_at, s.lease_until, s.last_error
        from public.gmail_credentials c left join public.native_gmail_sync s
          on s.credential_id = c.id and s.team_id = c.team_id
        where c.credential_type = 'oauth' and c.status = 'connected' and c.sync_enabled
          and (p_team_id is null or c.team_id = p_team_id)
      ) accounts
    ), v_now),
    public.native_monitoring_pack('gmail-import', (
      select jsonb_build_object(
        'completed', max(completed_at) filter (where status = 'completed' and native_owner),
        'pending', count(*) filter (where status in ('pending','running') and available_at <= v_now and coalesce(lease_until, '-infinity') <= v_now),
        'processing', count(*) filter (where status = 'running' and lease_until > v_now),
        'failed', count(*) filter (where status = 'failed'),
        'exhausted', count(*) filter (where status = 'failed' and page_failures >= 5),
        'expired_leases', count(*) filter (where status = 'running' and lease_until is not null and lease_until <= v_now),
        'needs_review', 0,
        'oldest', min(available_at) filter (where status in ('pending','running') and available_at <= v_now and coalesce(lease_until,'-infinity') <= v_now)
      )
      from public.gmail_backfill_jobs
      where (native_owner or status in ('pending','running')) and (p_team_id is null or team_id = p_team_id)
    ), v_now),
    public.native_monitoring_pack('native-mailbox', (
      select jsonb_build_object(
        'pending', count(*) filter (where available_at <= v_now and coalesce(lease_until, '-infinity') <= v_now),
        'processing', count(*) filter (where lease_until > v_now),
        'failed', count(*) filter (where last_error is not null),
        'exhausted', 0,
        'expired_leases', count(*) filter (where lease_until is not null and lease_until <= v_now),
        'needs_review', 0,
        'oldest', min(available_at) filter (where available_at <= v_now and coalesce(lease_until,'-infinity') <= v_now)
      )
      from (
        select coalesce(s.available_at,c.updated_at,v_now) as available_at, s.lease_until, s.last_error
        from public.gmail_credentials c left join public.native_mailbox_sync s
          on s.credential_id = c.id and s.team_id = c.team_id
        where c.credential_type = 'imap' and c.status = 'connected' and c.sync_enabled
          and c.imap_host is not null and (p_team_id is null or c.team_id = p_team_id)
      ) accounts
    ), v_now),
    public.native_monitoring_pack('native-outbound', (
      select jsonb_build_object(
        'completed', max(sent_at) filter (where status = 'sent'),
        'pending', count(*) filter (where status = 'queued' and available_at <= v_now),
        'processing', count(*) filter (where status in ('claiming','sending')),
        'failed', count(*) filter (where status = 'failed'),
        'exhausted', count(*) filter (where status = 'failed' and attempts >= 5),
        'expired_leases', count(*) filter (where status in ('claiming','sending') and lease_until is not null and lease_until <= v_now),
        'needs_review', count(*) filter (where status = 'needs_review'),
        'oldest', min(available_at) filter (where status = 'queued' and available_at <= v_now)
      )
      from (
        select status, available_at, attempts, lease_until, sent_at from public.outbound_jobs
        where approved_revision is not null and (p_team_id is null or team_id = p_team_id)
        union all
        select 'queued', coalesce(processed_at,received_at), 0, null, null from public.scoped_inbound_events
        where held_outbound_intent->>'status' = 'held' and (p_team_id is null or team_id = p_team_id)
      ) outbound
    ), v_now),
    public.native_monitoring_pack('social-publication', (
      select jsonb_build_object(
        'pending', count(*) filter (where status = 'queued' and available_at <= v_now),
        'processing', count(*) filter (where status in ('claimed','publishing')),
        'failed', count(*) filter (where status = 'failed'),
        'completed', max(completed_at) filter (where status = 'published'),
        'exhausted', count(*) filter (where status = 'failed' and attempts >= 5),
        'expired_leases', count(*) filter (where status in ('claimed','publishing') and lease_until is not null and lease_until <= v_now),
        'needs_review', count(*) filter (where status = 'needs_review'),
        'oldest', min(available_at) filter (where status = 'queued' and available_at <= v_now)
      )
      from (
        select status, available_at, attempts, lease_until, completed_at from public.social_publication_jobs
        where p_team_id is null or organization_id = v_org
        union all
        select 'queued', scheduled_at, 0, null, null from public.social_posts
        where status = 'scheduled' and scheduled_at <= v_now
          and (approval_status = 'approved' or approved_at is not null) and approval_status is distinct from 'rejected'
          and (p_team_id is null or organization_id = v_org)
      ) publications
    ), v_now),
    public.native_monitoring_pack('creative', (
      select jsonb_build_object(
        'pending', count(*) filter (where response is null and expires_at > v_now),
        'processing', 0,
        'failed', 0,
        'exhausted', 0,
        'expired_leases', count(*) filter (where response is null and expires_at <= v_now),
        'needs_review', 0,
        'oldest', min(expires_at - interval '24 hours') filter (where response is null)
      )
      from private.post_creative_requests
      where response is null and (p_team_id is null or organization_id = v_org)
    ), v_now),
    public.native_monitoring_pack('native-monitoring', '{}'::jsonb, v_now)
  );
end;
$$;

create or replace function public.native_monitoring_review_items(p_team_id uuid default null, p_limit integer default 25)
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
        p_team_id is null or organization_id = (
          select t.organization_id from public.teams t where t.id = p_team_id
            and not exists (select 1 from public.teams other
              where other.organization_id = t.organization_id and other.id <> t.id)
        )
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

-- Only the app can acknowledge successful evaluation. Dispatch alone is insufficient.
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
end;
$$;
