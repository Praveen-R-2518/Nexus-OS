# Native workflow monitoring rollout

Task 20 monitors the native workers that replace n8n. Installing the migrations leaves Cron, alerts and external heartbeats inactive. Production activation stays unverified until a named operator completes the staging checks below.

See [the shared migration rules](README.md). Tasks 21 and 22 remain independent: this runbook does not cut over production, disable n8n, or revoke credentials.

## Architecture

Native workers already persist jobs, leases and outcomes in Postgres. Monitoring reuses those tables and adds four service-role-only relations:

| Relation | Purpose |
|---|---|
| `native_workflow_heartbeats` | Last attempt, last successful end-to-end completion, last empty run, consecutive failures |
| `native_workflow_runs` | Bounded history of interpreted worker outcomes |
| `native_workflow_alerts` | Deduplicated firing/resolved alerts |
| `native_monitoring_state` | Evaluator, alert-rate and external-heartbeat bookkeeping |

Each scheduler route records an interpreted outcome after the worker returns. Recording is best-effort: a monitoring write failure cannot retry, drop or rewrite the business result. HTTP 200 is never treated as proof of success. Only successful completions advance `last_success_at`. An empty tick updates `last_empty_at`. Queued publications, intermediate inbound stages, unfinished import pages and waiting Instagram containers record `progress`. Parked inbound work counts as failed, or partial if the batch also made progress. A mixed daily report batch records partial even when the route returns 502.

Empty-queue Cron ticks skip the worker HTTP call. Missed-heartbeat detection therefore looks at **due work**, not at skipped idle ticks. A worker with nothing to do is `idle`. A disabled flag or missing scheduler token is `disabled`. Due work has a full grace period, even when the previous attempt was days ago. After that period the operator view distinguishes a missing first attempt from a stalled worker. Lease expiry is checked separately. Eligibility includes unclaimed Gmail imports, connected mailboxes before first sync, approved posts due for scheduling, held outbound intents and the three eligible Colombo report dates, even before a run row exists.

The monitoring Cron job always dispatches, because it cannot rely on other workers to prove the database and scheduler are alive. Only the app pings the external checker, after worker alert reconciliation and cleanup. A failed delivery skips the ping. Each evaluator tick records one outcome when the database is writable. Heartbeat failures and rejected notifications produce a partial result. A successful ping confirms the main evaluation, not the subsequent recording of the ping result. If the database or scheduler stops, those pings stop and the external checker can alert without depending on NexusOS to report its own outage.

Covered workflows: follow-ups, People matching, daily reports, Gmail sync, Gmail historical import, generic IMAP sync, Meta/native inbound processing, classification/lead routing/reply drafting through the inbound worker, outbound delivery, social publication on Facebook/Instagram/X/LinkedIn, and creative generation.

## Database migrations

Apply the [initial monitoring migration](../../supabase/migrations/20261231180000_native_workflow_monitoring.sql) and then the [monitoring fixes](../../supabase/migrations/20261231190000_harden_workflow_monitoring.sql) before deploying the app. If monitoring already runs, pause its Cron job and let old requests finish before upgrading. Keep it paused until every instance uses the new alert claims. The migrations

- create the monitoring tables with RLS enabled and no `anon`/`authenticated` grants
- add service-role functions for scoped health, alert reservations and usage totals
- extend `private.workflow_scheduler_config` / `private.dispatch_workflow_scheduler` with `native-monitoring`
- leave Cron activation to the operator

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

Repeated failures fire after three consecutive `failed` or `partial` outcomes. Alert cooldown is 30 minutes. The database reserves at most 20 notification attempts in each one-hour window, including failed attempts and recoveries.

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

Fingerprints are `alert_type:workflow:platform`. A firing alert is updated in place. A second notification waits for the cooldown. Recovery is sent only if the original alert was delivered. A short transaction reserves notifications and quota together. The app sends outside that transaction in groups of five. A rejected or rate-limited recovery stays pending for a later evaluation. A crashed sender releases its claim after 90 seconds. If the receiver accepted a webhook but its acknowledgment was lost, a later attempt may repeat it. Use an idempotent receiver where possible.

No automatic retry is issued for uncertain sends or publications.

## External heartbeat configuration

Use a free Healthchecks.io (or equivalent) check with a period of 10 minutes and a grace of 15 minutes. Store the ping URL as `NATIVE_MONITORING_HEARTBEAT_URL`. Do not create a paid plan for this task. If the URL is unset, monitoring still evaluates local state and records `external_heartbeat_ok = null`.

A stopped database cannot ping. That is the point of the external checker.

## Operator responsibilities

Tenant users see queue conditions, review items and usage for their own team. Their alerts are computed from scoped rows. A dash indicates no team-specific completion timestamp is available. Organization-only social and creative data appear in the tenant view only when the organization maps to one team. Operators use `/api/internal/monitoring/health` to inspect platform heartbeats, missing schedules, shared organization activity and alert history for open incidents.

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
| Snapshot queries | 6 database requests per idle evaluation, plus 1 when the external check is configured and 1 per notification batch acknowledgment. Each tenant health request uses 3 scoped RPCs. These counts exclude authentication and request throttling. |
| Storage | heartbeats ≈ 12 rows; runs ≈ worker ticks × 14 days; alerts stay small because of fingerprints |
| External ping | 144 free HTTPS GETs/day if configured |

No extra database, Redis, Edge Function, always-on worker or AI call is required. Free-tier Cron and request quotas still apply; 144 monitoring ticks/day is small next to the existing one-minute outbound and social jobs, but it is not free of quota.

## Staging verification

1. Apply both migrations on a staging database. Confirm authenticated clients cannot read the new tables.
2. Deploy the app with a unique monitoring scheduler token. Leave Cron inactive.
3. Run `MONITORING_TEST_DATABASE_URL=postgresql://127.0.0.1:55441/postgres npm run test:native-monitoring`.
4. Point a staging Vault URL/token at the monitoring route and run [`scripts/sql/activate_native_monitoring_cron.sql`](../../scripts/sql/activate_native_monitoring_cron.sql) only in staging.
5. Confirm the tenant view stays scoped and shows idle or disabled states. Check that a missed heartbeat appears in operator health, produces one test-sink alert and recovers after the fixture clears.
6. Configure a free external heartbeat and confirm pings arrive. Stop the staging scheduler and confirm the external checker notices the silence.

## Activation and rollback

Activate production Cron only after staging verification and Task 21 rehearsal. Use the activation SQL as the database job owner.

Rollback:

```sql
select cron.alter_job(jobid, active := false)
from cron.job
where jobname = 'nexus-native-monitoring';
```

Leave the additive schema in place. Workers continue with monitoring paused. If rolling back the app, keep the old monitoring job paused and restrict access to any previous tenant health handler that returned platform alerts.

## Current status

Implementation and fixture verification are in this change. Hosted migration apply, staging Cron activation, live alert delivery and production heartbeat observation remain **UNVERIFIED**.
