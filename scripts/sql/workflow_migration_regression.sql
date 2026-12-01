-- Run on a fresh, disposable Supabase database with the migration branch applied.
\set ON_ERROR_STOP on
begin;

do $$
declare
  team_a uuid := gen_random_uuid();
  team_b uuid := gen_random_uuid();
  workspace_a uuid := gen_random_uuid();
  workspace_b uuid := gen_random_uuid();
  account_a text := gen_random_uuid()::text;
  account_b text := gen_random_uuid()::text;
  event_a uuid;
  event_b uuid;
  event_legacy uuid;
  old_claim uuid;
  new_claim uuid;
  report_claim uuid;
  people_job uuid;
  claimed_job uuid;
  report_day date := (statement_timestamp() at time zone 'Asia/Colombo')::date;
  report_payload jsonb;
begin
  insert into public.teams (id, name) values (team_a, 'Fixture A'), (team_b, 'Fixture B');
  insert into public.workspaces (id, team_id, name, slug, workspace_type) values
    (workspace_a, team_a, 'Fixture A', workspace_a::text, 'team'),
    (workspace_b, team_b, 'Fixture B', workspace_b::text, 'team');
  insert into public.business_profiles (team_id, workspace_id, name, industry, ig_account_id) values
    (team_a, workspace_a, 'Fixture A', 'Testing', account_a),
    (team_b, workspace_b, 'Fixture B', 'Testing', account_b);

  -- Legacy PostgREST ON CONFLICT still works with the new migration installed.
  insert into public.inbound_events (platform, external_message_id, team_id, status)
    values ('instagram', 'legacy-fixture', team_a, 'processed') returning id into event_legacy;
  insert into public.inbound_events (platform, external_message_id, team_id)
    values ('instagram', 'legacy-fixture', team_b)
    on conflict (platform, external_message_id) do nothing;
  if found then raise exception 'Legacy global conflict contract changed'; end if;
  perform public.record_scoped_inbound_event('instagram', account_a, 'legacy-fixture', '{}', event_legacy);
  if not exists (
    select 1 from public.scoped_inbound_events where legacy_event_id = event_legacy and status = 'processed'
  ) then raise exception 'Reconciled event lost the processed state'; end if;

  event_a := public.record_scoped_inbound_event('instagram', account_a, 'same-provider-id', '{}');
  event_b := public.record_scoped_inbound_event('instagram', account_b, 'same-provider-id', '{}');
  if event_a = event_b or event_a <> public.record_scoped_inbound_event(
    'instagram', account_a, 'same-provider-id', '{}'
  ) then raise exception 'Inbound identity failed'; end if;

  if exists (select 1 from public.claim_scoped_inbound_events(team_b, 'instagram', account_a, 1)) then
    raise exception 'A different team claimed the receiving account';
  end if;
  select claim_token into strict old_claim
    from public.claim_scoped_inbound_events(team_a, 'instagram', account_a, 1);
  if exists (select 1 from public.claim_scoped_inbound_events(team_a, 'instagram', account_a, 1)) then
    raise exception 'An active event was claimed twice';
  end if;
  update public.scoped_inbound_events
    set available_at = statement_timestamp() - interval '1 second',
        claim_expires_at = statement_timestamp() - interval '1 second'
    where id = event_a;
  select claim_token into strict new_claim
    from public.claim_scoped_inbound_events(team_a, 'instagram', account_a, 1);
  if old_claim = new_claim
    or public.finish_scoped_inbound_event(team_a, 'instagram', account_a, event_a, old_claim, true)
    or not public.finish_scoped_inbound_event(team_a, 'instagram', account_a, event_a, new_claim, true)
    then raise exception 'Inbound claim ownership failed'; end if;

  insert into public.background_jobs (team_id, workspace_id, kind, status, locked_at, locked_by)
    values (team_a, workspace_a, 'people.match', 'running', clock_timestamp() - interval '7 minutes', 'stale')
    returning id into people_job;
  insert into public.background_jobs (team_id, workspace_id, kind) values
    (team_a, workspace_a, 'fixture.unrelated');
  select id into strict claimed_job
    from public.claim_background_jobs_by_kind(1, 'new-worker', 360, 'people.match');
  if claimed_job <> people_job or exists (
    select 1 from public.claim_background_jobs_by_kind(1, 'second-worker', 360, 'people.match')
  ) then raise exception 'People claim scope or lease failed'; end if;

  if not exists (
    select 1 from public.pending_daily_reports(report_day) r
    where r.team_id = team_a and r.report_date = report_day
  ) then raise exception 'Missing report was ineligible'; end if;

  report_claim := public.claim_daily_report(team_a, report_day, true);
  if report_claim is null or public.claim_daily_report(team_a, report_day, false) is not null
    then raise exception 'Manual and scheduled reports failed to share a lease'; end if;
  report_payload := jsonb_build_object(
    'workspace_id', workspace_a, 'revenue_at_risk', 10, 'hot_leads_count', 1, 'churn_risks_count', 0,
    'replies_drafted', 2, 'followups_scheduled', 1, 'hours_saved', 0.5, 'messages_processed', 3,
    'summary', 'Fixture report', 'summary_text', 'Fixture report'
  );
  if not public.finish_daily_report(team_a, report_day, report_claim, report_payload)
    or public.finish_daily_report(team_a, report_day, report_claim, report_payload)
    or public.claim_daily_report(team_a, report_day, false) is not null
    then raise exception 'Daily report finalization or idempotency failed'; end if;
  if (select count(*) from public.daily_reports where team_id = team_a and report_date = report_day
      and summary = 'Fixture report' and messages_processed = 3) <> 1
    then raise exception 'Incorrect persisted report'; end if;

  if has_table_privilege('authenticated', 'public.scoped_inbound_events', 'insert')
    or has_table_privilege('anon', 'public.scoped_inbound_events', 'select')
    or has_function_privilege('authenticated',
      'public.record_scoped_inbound_event(text,text,text,jsonb,uuid)', 'execute')
    or has_function_privilege('anon', 'public.claim_daily_report(uuid,date,boolean)', 'execute')
    or has_function_privilege('authenticated',
      'public.claim_background_jobs_by_kind(integer,text,integer,text)', 'execute')
    then raise exception 'A browser role has an internal worker privilege'; end if;
end
$$;

rollback;
