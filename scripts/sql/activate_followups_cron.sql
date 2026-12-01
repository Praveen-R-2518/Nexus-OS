-- Run as the database job owner after deploying the worker and provisioning Vault.
begin;

create or replace function private.followup_scheduler_config()
returns table (destination text, token text)
language plpgsql
security invoker
set search_path = ''
as $$
begin
  select trim(decrypted_secret) into strict destination
  from vault.decrypted_secrets where name = 'nexus_followups_scheduler_url';

  select trim(decrypted_secret) into strict token
  from vault.decrypted_secrets where name = 'nexus_followups_scheduler_token';

  if destination is null or destination !~ '^https://[a-zA-Z0-9.-]+/api/internal/scheduler/followups/drain$'
    or token is null or token !~ '^[A-Za-z0-9_-]{32,}$' then
    raise exception 'Follow-up scheduler Vault configuration is invalid';
  end if;

  return next;
exception
  when no_data_found or too_many_rows then
    raise exception 'Follow-up scheduler Vault configuration is missing or ambiguous';
end;
$$;

revoke all on function private.followup_scheduler_config() from public, anon, authenticated, service_role;

create or replace function private.dispatch_due_followups()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_config record;
  v_request_id bigint;
begin
  if not exists (
    select 1 from private.followup_queue where available_at <= statement_timestamp()
  ) then
    raise log 'nexus-followups-drain pid=% queue_empty', pg_backend_pid();
    return;
  end if;

  select * into v_config from private.followup_scheduler_config();
  v_request_id := net.http_post(
    url := v_config.destination,
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_config.token
    ),
    timeout_milliseconds := 120000
  );

  raise log 'nexus-followups-drain pid=% request_id=%', pg_backend_pid(), v_request_id;
end;
$$;

revoke all on function private.dispatch_due_followups() from public, anon, authenticated, service_role;

do $$
declare
  v_job_id bigint;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron')
    or not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise exception 'Enable pg_cron and pg_net before activating the follow-up scheduler';
  end if;

  perform private.followup_scheduler_config();
  v_job_id := cron.schedule('nexus-followups-drain', '*/15 * * * *',
    'select private.dispatch_due_followups()');
  perform cron.alter_job(v_job_id, active := true);
end;
$$;

commit;
