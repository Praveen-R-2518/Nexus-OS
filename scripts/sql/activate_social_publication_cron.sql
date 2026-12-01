-- Run as the database job owner after deploying the route and provisioning Vault.
begin;
do $$
declare
  v_job_id bigint;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron')
    or not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise exception 'Enable pg_cron and pg_net before activating this scheduler';
  end if;

  perform private.workflow_scheduler_config('social-publication');
  v_job_id := cron.schedule('nexus-social-publication', '* * * * *',
    'select private.dispatch_workflow_scheduler(''social-publication'')');
  perform cron.alter_job(v_job_id, active := true);
end;
$$;
commit;
