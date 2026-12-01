# People matching, daily reports and inbound ledger

Use [the workflow baseline](BASELINE.md) to identify the correct staging database and app host. Apply the migrations before deploying the app. Migrations do not schedule jobs. [WF4 activation and rollback](../FOLLOWUP_SCHEDULER.md) use its existing runbook.

## WF9 and WF5 activation

| Job | Activation SQL | Vault URL and token names | App variable |
|---|---|---|---|
| `nexus-people-matching` | [People matching](../../scripts/sql/activate_people_matching_cron.sql) | `nexus_people_match_scheduler_url`, `nexus_people_match_scheduler_token` | `PEOPLE_MATCH_SCHEDULER_TOKEN` |
| `nexus-daily-report` | [Daily reports](../../scripts/sql/activate_daily_report_cron.sql) | `nexus_daily_report_scheduler_url`, `nexus_daily_report_scheduler_token` | `DAILY_REPORT_SCHEDULER_TOKEN` |

Enable pg_cron and pg_net on that project. Set each URL to the environment's fixed HTTPS hostname and matching path, `/api/internal/scheduler/people-matching` or `/api/internal/scheduler/daily-report`. Use separate Vault and app secrets for each job and each environment. Match each Vault token to the same job's app token.

Check the host's 300-second People and 120-second daily report limits. Take ownership one job at a time. Before activating Cron in production, pause the matching n8n timer and let in-flight work settle. If the daily report manual webhook still has clients, preserve it and disable only its timer, or route signed-in callers through `POST /api/report`.

- People matching checks for due or stale jobs every 15 minutes and claims one People matching job per tick. A running job can be reclaimed after six minutes without a heartbeat. Verify a completed job, its candidate scores, one audit event, and a later empty tick.
- Daily reports check every 15 minutes. Today's report becomes eligible at 08:00 Asia/Colombo. A scheduled run handles up to three team/date pairs from the three latest eligible dates. Manual requests and Cron share a team/date lease. Timestamped facts use Colombo day boundaries. Historical catch-up uses current lead and follow-up states for records that existed on the report date, since the current schema does not store daily status snapshots. A missed date older than the catch-up window requires an operator decision.
- Check Cron run history, pg_net's response using the logged request ID, and the persisted job or report. Use synthetic rows in staging. Access only HTTP status and result counts.

To roll back a timer, set that Cron job inactive, wait for dispatched requests to settle, then restore the corresponding n8n timer. Keep the worker, schema and legacy endpoint deployed during this rollback.

```sql
select cron.alter_job(jobid, active := false)
from cron.job
where jobname = '<job name from the table>';
```

## Inbound ownership and reconciliation

Task 04 introduces the scoped ledger, record/claim/finish RPCs and TypeScript interfaces. Task 05 will wire native producers and processing. Existing webhook, mailbox and replay paths still use the legacy ledger. The legacy global index and its `ON CONFLICT (platform, external_message_id)` target remain in place, so mixed app versions keep their existing database contract.

New callers use the stable Gmail API message ID, mailbox provider identity such as IMAP UIDVALIDITY plus UID where available, or the individual Meta message ID. The receiving account comes from the server-owned mailbox credential or verified Meta routing data. The scoped ledger checks the account in the database and rejects ambiguous ownership. Resolve each Meta event's account individually when wiring the batch webhook. Use only the claimed event and its token to finish a stage.

Before moving an account, stop its legacy intake and replay ownership and allow in-flight n8n work to settle. Audit legacy rows by ID, tenant, platform, status and timestamps. The legacy intake-record conflict target and finalize fallback still use platform/message ID, so keep them on the legacy ledger until all such callers have moved. For a historical row whose account and provider ID an operator verified, call the service-only `record_scoped_inbound_event` with that identity and `p_legacy_event_id`. A legacy processed row stays processed. Unverified rows stay available for inspection. The compatibility path rejects processing rows and tenant mismatches. Never infer a recipient for ambiguous historical rows or replay them automatically.

Keep a single owner per account and reconcile pending native events before reverting the producer to n8n. The two ledgers can hold separate histories during rollout. They do not deduplicate effects of concurrently processing the same real event in both ledgers.

## Verification commands

Run the route fixture tests with `node --import tsx` on a checkout with `npm ci` complete. Run `npm run test:followups-drain` with `FOLLOWUP_TEST_DATABASE_URL` set to disposable local PostgreSQL. Apply the new migrations to a disposable Supabase database and use [the SQL regression](../../scripts/sql/workflow_migration_regression.sql) with `psql -X -v ON_ERROR_STOP=1`. A hosted first tick and live workflow inventory still need the matching connected environments.
