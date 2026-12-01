-- Installing the functions does not create or activate any Cron jobs.
create schema if not exists private;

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

revoke all on function private.workflow_scheduler_config(text),
  private.dispatch_workflow_scheduler(text) from public, anon, authenticated, service_role;
