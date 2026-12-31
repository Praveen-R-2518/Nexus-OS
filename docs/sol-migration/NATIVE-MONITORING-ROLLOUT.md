# Native workflow monitoring rollout

Task 20 adds production-shaped monitoring for the native workers that replace n8n. Installing the migration does **not** activate Cron, send alerts, or ping an external heartbeat. Production activation stays unverified until a named operator completes the staging checks below.

See [the shared migration rules](README.md). Tasks 21 and 22 remain independent: this runbook does not cut over production, disable n8n, or revoke credentials.

## Architecture

Native workers already persist jobs, leases and outcomes in Postgres. Monitoring reuses those tables and adds four service-role-only relations:

| Relation | Purpose |
|---|---|
| `native_workflow_heartbeats` | Last attempt, last successful end-to-end completion, last empty run, consecutive failures |
| `native_workflow_runs` | Bounded history of interpreted worker outcomes |
| `native_workflow_alerts` | Deduplicated firing/resolved alerts |
| `native_monitoring_state` | Evaluator, alert-rate and external-heartbeat bookkeeping |

Each scheduler route records an interpreted outcome after the worker returns. Recording is best-effort: a monitoring write failure cannot retry, drop or rewrite the business result. HTTP 200 is never treated as proof of success. Partial inbound retries, unknown outbound delivery and unknown social publication are stored as `partial`.

Empty-queue Cron ticks skip the worker HTTP call. Missed-heartbeat detection therefore looks at **due work**, not at skipped idle ticks. A worker with nothing to do is `idle`. A disabled flag or missing scheduler token is `disabled`. Due work with no recent attempt is `missing_schedule` or `stalled`.

The monitoring Cron job always dispatches, because it cannot rely on other workers to prove the database and scheduler are alive. After a successful evaluation it may ping an external heartbeat URL. If the database or scheduler stops, those pings stop and the external checker can alert without depending on NexusOS to report its own outage.

Covered workflows: follow-ups, People matching, daily reports, Gmail sync, Gmail historical import, generic IMAP sync, Meta/native inbound processing, classification/lead routing/reply drafting through the inbound worker, outbound delivery, social publication on Facebook/Instagram/X/LinkedIn, and creative generation.

## Database migrations

Apply [`supabase/migrations/20261231180000_native_workflow_monitoring.sql`](../../supabase/migrations/20261231180000_native_workflow_monitoring.sql) before deploying the app. The file:

- creates the monitoring tables with RLS enabled and no `anon`/`authenticated` grants
- adds service-role snapshot and review functions that return counts and job IDs only
- extends `private.workflow_scheduler_config` / `private.dispatch_workflow_scheduler` with `native-monitoring`
- does not create or activate a Cron job

Do not edit earlier migrations. Hosted apply uses the documented Supabase MCP flow for project `xuvodbcdmfhlbldbvwvt`.

## Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `NATIVE_MONITORING_SCHEDULER_TOKEN` | App host | Bearer token for `POST /api/internal/scheduler/native-monitoring`. Unique, 32+ URL-safe characters, distinct from every other scheduler and n8n token. |
| `nexus_native_monitoring_scheduler_url` | Vault | `https://<host>/api/internal/scheduler/native-monitoring` |
| `nexus_native_monitoring_scheduler_token` | Vault | Same value as the app token |
| `NATIVE_MONITORING_OPERATOR_EMAILS` | App host | Comma-separated operator emails allowed to read `/api/internal/monitoring/health` |
| `NATIVE_MONITORING_ALERT_WEBHOOK_URL` | App host | Optional HTTPS webhook for alerts and recoveries |
| `NATIVE_MONITORING_HEARTBEAT_URL` | App host | Optional Healthchecks-style HTTPS URL pinged after evaluation |
| `nexus_native_monitoring_heartbeat_url` | Vault | Optional copy used by the database dispatcher if the app ping is not enough |

Leave webhook and heartbeat URLs unset in development. Tests use a local HTTP sink and `NATIVE_MONITORING_ALLOW_HTTP_SINK=true`.

## Monitoring thresholds

Thresholds come from the existing Cron cadences. Production baselines are not yet measured, so these are operating assumptions:

| Workflow | Cadence | Missed after | Backlog age |
|---|---|---|---|
| Follow-ups, People matching, daily reports | 15 min | 30 min | 45 min, except daily reports 6 h after the Colombo eligibility window |
| Gmail, IMAP, inbound recovery | 10 min | 20 min | 30 min |
| Gmail historical import | 2 min | 6 min | 30 min |
| Outbound delivery, social publication | 1 min | 3 min | 10 min |
| Monitoring evaluator | 10 min | 25 min | 25 min |
| Creative generation | request-driven | not schedule-based | 30 min for unfinished request leases |

Repeated failures fire after three consecutive `failed` or `partial` outcomes. Alert cooldown is 30 minutes. At most 20 notifications are sent per hour.

## Alert configuration

The evaluator raises:

- missed heartbeats when due work exists and the worker has not attempted recently
- repeated failures
- excessive backlog age
- exhausted retries
- expired or abandoned leases
- unknown delivery or publication outcomes
- external heartbeat failure
- recovery after a previously notified incident clears

Fingerprints are `alert_type:workflow:platform`. A firing alert is updated in place. A second notification waits for the cooldown. Recovery is sent only if the original alert was delivered.

No automatic retry is issued for uncertain sends or publications.

## External heartbeat configuration

Use a free Healthchecks.io (or equivalent) check with a period of 10 minutes and a grace of 15 minutes. Store the ping URL as `NATIVE_MONITORING_HEARTBEAT_URL`. Do not create a paid plan for this task. If the URL is unset, monitoring still evaluates local state and records `external_heartbeat_ok = null`.

A stopped database cannot ping. That is the point of the external checker.

## Operator responsibilities

Tenant users see `/logs` health for their own `team_id`. Cross-tenant review counts and operator snapshots require an authenticated operator email.

Operators review:

- `outbound_jobs.status = 'needs_review'` — unknown delivery
- `social_publication_jobs.status = 'needs_review'` — unknown publication
- failed inbound stages and exhausted People jobs

Do not resend or republish until provider evidence shows the original attempt did not succeed.

## Incident investigation

1. Open `/logs` and note health, last success, queue depth and review items.
2. Confirm the matching Cron job is active and the scheduler token is configured.
3. Inspect job IDs, statuses, lease timestamps and attempt counts. Do not copy message bodies, tokens or provider payloads into tickets.
4. For unknown sends, check the provider mailbox, Meta conversation or social network for the provider ID before any retry.
5. After the queue is healthy, confirm a recovery notification and that the alert row is `resolved`.

## Handling uncertain sends and publications

Unknown outcomes stay in review. Monitoring never claims, retries or finishes those jobs. Follow the delivery and publishing runbooks: gather provider evidence, then mark the job sent/published or failed through the existing operator path.

## Retention and cleanup

Each monitoring tick calls `cleanup_native_monitoring()`:

- run rows older than 14 days are deleted
- resolved alerts older than 30 days are deleted
- firing alerts are kept until they recover

Heartbeats stay at one row per workflow. This keeps monitoring storage bounded.

## Cost estimates

These are estimates, not measured production usage.

| Resource | Estimate after activation |
|---|---|
| Monitoring Cron | 144 app invocations/day |
| Heartbeat writes | one upsert per actual worker HTTP run; idle skipped Cron ticks write nothing |
| Snapshot queries | about 3 service-role RPCs/reads per evaluator tick, plus one tenant snapshot when `/logs` is opened |
| Storage | heartbeats ≈ 12 rows; runs ≈ worker ticks × 14 days; alerts stay small because of fingerprints |
| External ping | 144 free HTTPS GETs/day if configured |

No extra database, Redis, Edge Function, always-on worker or AI call is required. Free-tier Cron and request quotas still apply; 144 monitoring ticks/day is small next to the existing one-minute outbound and social jobs, but it is not free of quota.

## Staging verification

1. Apply the migration on a staging database. Confirm authenticated clients cannot read the new tables.
2. Deploy the app with a unique monitoring scheduler token. Leave Cron inactive.
3. Run `MONITORING_TEST_DATABASE_URL=postgresql://127.0.0.1:55441/postgres npm run test:native-monitoring`.
4. Point a staging Vault URL/token at the monitoring route and run [`scripts/sql/activate_native_monitoring_cron.sql`](../../scripts/sql/activate_native_monitoring_cron.sql) only in staging.
5. Confirm `/logs` shows idle or disabled states, a synthetic missed heartbeat produces one test-sink alert, and clearing the fixture produces a recovery.
6. Configure a free external heartbeat and confirm pings arrive. Stop the staging scheduler and confirm the external checker notices the silence.

## Activation and rollback

Activate production Cron only after staging verification and Task 21 rehearsal. Use the activation SQL as the database job owner.

Rollback:

```sql
select cron.alter_job(jobid, active := false)
from cron.job
where jobname = 'nexus-native-monitoring';
```

Leave the tables and routes in place. Workers continue if monitoring is paused. To roll back the app, deploy the previous revision; unused monitoring tables can remain until a later cleanup migration.

## Current status

Implementation and fixture verification are in this change. Hosted migration apply, staging Cron activation, live alert delivery and production heartbeat observation remain **UNVERIFIED**.
