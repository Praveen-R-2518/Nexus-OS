create table public.daily_report_runs (
  team_id uuid not null references public.teams(id) on delete cascade,
  report_date date not null,
  claim_token uuid,
  completed boolean not null default false,
  available_at timestamptz not null,
  primary key (team_id, report_date)
);

alter table public.daily_report_runs enable row level security;
revoke all on public.daily_report_runs from public, anon, authenticated;
grant select, insert, update, delete on public.daily_report_runs to service_role;

-- Also called by manual runs so overlapping requests share a lease.
create function public.claim_daily_report(p_team_id uuid, p_date date, p_refresh boolean)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  insert into public.daily_report_runs as runs (team_id, report_date, claim_token, available_at)
  select p_team_id, p_date, gen_random_uuid(), statement_timestamp() + interval '3 minutes'
  where p_refresh or not exists (
    select 1 from public.daily_reports d where d.team_id = p_team_id and d.report_date = p_date
  )
  on conflict (team_id, report_date) do update
    set claim_token = excluded.claim_token, available_at = excluded.available_at
    where (runs.available_at <= statement_timestamp() or (p_refresh and runs.claim_token is null))
      and (p_refresh or (not runs.completed and not exists (
        select 1 from public.daily_reports d
        where d.team_id = p_team_id and d.report_date = p_date
      )))
  returning claim_token;
$$;

-- Select only missing dates from the three most recent eligible local dates.
create function public.pending_daily_reports(p_latest_date date)
returns table (team_id uuid, report_date date)
language sql
stable
security invoker
set search_path = ''
as $$
  select teams.team_id, dates.report_date
  from (
    select b.team_id, min(b.created_at) as created_at
    from public.business_profiles b
    where b.team_id is not null
    group by b.team_id
  ) teams
  cross join lateral (
    select p_latest_date - n as report_date from generate_series(0, 2) as series(n)
  ) dates
  where teams.created_at < ((dates.report_date + 1)::timestamp at time zone 'Asia/Colombo')
    and not exists (
      select 1 from public.daily_reports d
      where d.team_id = teams.team_id and d.report_date = dates.report_date
    )
    and not exists (
      select 1 from public.daily_report_runs runs
      where runs.team_id = teams.team_id and runs.report_date = dates.report_date
        and (runs.completed or runs.available_at > statement_timestamp())
    )
  order by dates.report_date, teams.team_id
  limit 8;
$$;

-- Commit the report and release its lease in one transaction.
create function public.finish_daily_report(
  p_team_id uuid, p_date date, p_token uuid, p_report jsonb
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_report public.daily_reports;
begin
  update public.daily_report_runs
  set claim_token = null,
      completed = p_report is not null or completed,
      available_at = case when p_report is null then statement_timestamp() + interval '40 minutes'
                          else statement_timestamp() end
  where team_id = p_team_id and report_date = p_date
    and claim_token = p_token and available_at > statement_timestamp();
  if not found then return false; end if;
  if p_report is null then return true; end if;

  v_report := jsonb_populate_record(null::public.daily_reports, p_report);
  if v_report.workspace_id is not null and not exists (
    select 1 from public.workspaces w
    where w.id = v_report.workspace_id and w.team_id = p_team_id
  ) then raise exception 'Report workspace does not belong to the team'; end if;

  insert into public.daily_reports (
    team_id, workspace_id, report_date, revenue_at_risk, hot_leads_count, churn_risks_count,
    replies_drafted, followups_scheduled, hours_saved, messages_processed, summary, summary_text
  ) values (
    p_team_id, v_report.workspace_id, p_date, v_report.revenue_at_risk,
    v_report.hot_leads_count, v_report.churn_risks_count, v_report.replies_drafted,
    v_report.followups_scheduled, v_report.hours_saved, v_report.messages_processed,
    v_report.summary, v_report.summary_text
  ) on conflict (team_id, report_date) do update set
    workspace_id = excluded.workspace_id, revenue_at_risk = excluded.revenue_at_risk,
    hot_leads_count = excluded.hot_leads_count, churn_risks_count = excluded.churn_risks_count,
    replies_drafted = excluded.replies_drafted, followups_scheduled = excluded.followups_scheduled,
    hours_saved = excluded.hours_saved, messages_processed = excluded.messages_processed,
    summary = excluded.summary, summary_text = excluded.summary_text;
  return true;
end;
$$;

revoke all on function public.claim_daily_report(uuid, date, boolean),
  public.pending_daily_reports(date), public.finish_daily_report(uuid, date, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.claim_daily_report(uuid, date, boolean),
  public.pending_daily_reports(date), public.finish_daily_report(uuid, date, uuid, jsonb)
  to service_role;
