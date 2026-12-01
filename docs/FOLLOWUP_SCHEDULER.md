# WF4 follow-up scheduler

The n8n fallback and Supabase Cron share the app worker. A worker claims one due follow-up at a time with a five-minute lease. A handled failure defers it for 15 minutes. Draft finalization writes the pending approval draft, follow-up state, and success log in one transaction. If the worker stops before committing, another tick can pick up the expired lease.

## Prepare each environment

1. Confirm the app deployment SHA, its Supabase project, and the stable HTTPS hostname for that environment. Verify the host permits the route's 120-second duration. The worker budgets 110 seconds, caps individual AI calls at 20 seconds, and stops claiming with fewer than 10 seconds left.
2. Apply the follow-up worker migration, then deploy the app. The migration installs the worker RPCs and eligibility index. Cron activation is a separate SQL script.
3. Enable `pg_cron` and `pg_net` in that environment's Supabase project. Use the Vault UI to set `nexus_followups_scheduler_url` to the stable environment URL with the exact path `/api/internal/scheduler/followups/drain`. Use a hostname that serves the route directly over HTTPS without redirects or deployment login.
4. Generate a unique URL-safe bearer token with at least 32 characters. Store it as `nexus_followups_scheduler_token` in Vault and as `FOLLOWUP_SCHEDULER_TOKEN` in the matching app deployment. Keep it distinct from both n8n tokens and use a different secret in each environment.
5. Recheck legacy `processing` rows with the query below. Review any hits against existing drafts before changing their state. Historical drafts have a null `followup_id`. Compare by tenant, lead, conversation, and timing during reconciliation.

```sql
select id, team_id, lead_id, conversation_id, scheduled_for
from public.followups
where status = 'processing' and claim_token is null;
```

## Activate and verify

In staging, use a test tenant with a due follow-up and a future follow-up. For production, pause WF4 and allow in-flight n8n executions to finish before activation. Run [activate_followups_cron.sql](../scripts/sql/activate_followups_cron.sql) as the database job owner, typically `postgres` in the Supabase SQL Editor. The script can be rerun to restore the enabled schedule. It runs `nexus-followups-drain` at `*/15 * * * *`.

Check the named job and its run history in Cron or with SQL.

```sql
select r.runid, r.job_pid, r.start_time, r.end_time, r.status
from cron.job_run_details r
join cron.job j on j.jobid = r.jobid
where j.jobname = 'nexus-followups-drain'
order by r.start_time desc
limit 10;
```

Match the run's time and PID to the `nexus-followups-drain` entry in Supabase Postgres Logs. The entry reports `queue_empty` for an empty tick or gives the `request_id` of the asynchronously queued HTTP call. A successful Cron run confirms that the SQL finished. For the dispatched request, use its ID to check the HTTP outcome while pg_net still retains the response.

```sql
select id, status_code, timed_out, created,
  case when status_code in (200, 502) and content_type like 'application/json%'
    then content::jsonb -> 'claimed' end as claimed,
  case when status_code in (200, 502) and content_type like 'application/json%'
    then content::jsonb -> 'processed' end as processed,
  case when status_code in (200, 502) and content_type like 'application/json%'
    then content::jsonb -> 'failed' end as failed,
  case when status_code in (200, 502) and content_type like 'application/json%'
    then content::jsonb -> 'skipped' end as skipped
from net._http_response
where id = <request_id>;
```

The scheduler counts `skipped` when a claimed row can no longer be confirmed as owned, including an ambiguous finalize response. For each test follow-up, check the actual draft and compare the matching `workflow_logs` rows for `followup_draft_created` and `followup_draft_failed`. Check that the due row has one pending draft, the future row is untouched, and the worker created zero outbound jobs. For a known follow-up, look up the draft and workflow outcome by its ID.

```sql
select f.status, d.id as draft_id, d.approval_status, l.step, l.result, l.timestamp
from public.followups f
left join public.reply_drafts d on d.followup_id = f.id
left join public.workflow_logs l on l.workflow_name = 'followup'
  and l.payload ->> 'followup_id' = f.id::text
where f.id = '<followup_id>'::uuid
order by l.timestamp desc;
```

For an empty tick, verify `queue_empty` and zero HTTP requests. To verify catch-up, pause the staging job for one tick, make a test follow-up due, then reactivate and confirm that the next tick drafts it. In production, verify a due follow-up and the next normal tick.

Read Cron metadata, the response counts, and the follow-up outcome when investigating. Avoid selecting the decrypted Vault values or the pg_net request queue, which contains authorization headers while requests are pending.

## Roll back

Pause Cron as the database job owner.

```sql
select cron.alter_job(jobid, active := false)
from cron.job
where jobname = 'nexus-followups-drain';
```

Let dispatched requests settle. Reconcile any outstanding worker leases with `reply_drafts.followup_id` and the workflow logs, and re-enable WF4 against the shared worker. Expired worker leases are eligible for WF4. Keep the worker migration in place for the fallback.

## Run the local regression

Point `FOLLOWUP_TEST_DATABASE_URL` at a disposable local PostgreSQL 15+ instance with an administrative role that can create databases and roles. Run `npm run test:followups-drain`. The test creates and removes its own database, uses the real worker migration and independent database sessions, and mocks the AI HTTP provider.

References [Supabase Cron](https://supabase.com/docs/guides/cron), [pg_net](https://supabase.com/docs/guides/database/extensions/pg_net), and [Vault](https://supabase.com/docs/guides/database/vault).
