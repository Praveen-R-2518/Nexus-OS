# Move NexusOS workflows from n8n to Supabase and the app

Implementation plan for Codex, 26 November 2026. The first release replaces the 15-minute follow-up timer. The final release removes the live dependency on n8n across intake, drafting, approvals, sending and publishing. Each release can ship and roll back separately.

## Platform and access checks

Supabase Cron runs inside Postgres and is available on hosted Free projects. A 15-minute job runs 96 times a day or 2,880 times in 30 days. A database schedule can call an existing Next.js endpoint through pg_net. That design uses database resources and app-host requests. It invokes a Supabase Edge Function only if we choose to route it through one. Free projects can pause after a week of low activity. Timers stop while the database is paused. Use Free to build and test. Price always-on hosting separately before promising a delivery time to customers.

| Platform | Verified in this session | Action for implementation |
|---|---|---|
| GitHub and local repository | GitHub returned `Praveen-R-2518/Nexus-OS` with default branch `main`. Local checkout was `landing-page-update` at `f937cfb`, one commit behind its cached upstream. | Identify the deployed revision with the host. Start an isolated branch from the intended deployment base. Preserve unrelated local files and bring this plan across if needed. |
| Supabase MCP | Authenticated. It lists a different project. Reading metadata for the ref embedded in the repository, `xuvodbcdmfhlbldbvwvt`, returned a permission error. Current NexusOS billing tier and extension status are unknown. | Match the deployed app’s public Supabase URL to the owning dashboard. Authorize the matching organization/project, first for inspection. Check the organization’s billing page, project status, migration history and extensions. |
| n8n MCP | No n8n tools exposed here and no n8n server registered in the local Codex CLI. The repository has workflow exports. Live status and drift are open. | In the intended n8n instance, enable instance-level MCP and use **Connect a client → Codex** with OAuth. Test access by looking up WF4 and reading its trigger. Verify the actual tool list and project scope for publishing or deactivation. If access stays unavailable, an owner can export the workflows and switch each old trigger off in the dashboard. |
| App host | Vercel authentication worked. Searches by name and Git repository returned no project in the connected team. The NexusOS domain alias returned 404 in that team. The repository mentions multiple hosting options. | Locate the service serving the production domain, deployed SHA, environment and request-duration limits. Connect that host/team or use its existing deployment pipeline. A Vercel integration is optional if NexusOS runs elsewhere. |
| Gmail, Meta and other channels | Live channel permissions were not tested. Sandbox transport and saved fixtures exist. | Use fixtures for development. Before migrating an enabled channel, verify its current OAuth scopes and delivery with a dedicated test account. Carry disabled channels forward as disabled. |

For Codex CLI, copy the **Server URL** shown by n8n. Register it with `codex mcp add n8n --url "<SERVER_URL>"`, then complete `codex mcp login n8n`. Verify with a workflow read in the Codex session doing the work. Paste credentials only into the provider’s sign-in or secret-management interface.

## Architecture

1. **Scheduled work.** A named Supabase Cron job runs SQL on schedule. Where practical, an indexed existence check detects due work before calling the app. Keep that check read-only. The authorized worker claims the actual rows. Use pg_net with a fixed HTTPS destination and a narrow scheduler credential held in Supabase Vault and the app’s secret store.
2. **Event-driven work.** Customer activity creates a durable job or inbound event. Save it before acknowledging receipt. Reuse the job tables, identifiers and claim functions that NexusOS already has. A bounded worker processes a batch, records its outcome, and leaves excess work for the next run. An immediate wake-up after commit is optional. The recovery schedule covers missed wake-ups.
3. **Business logic.** Run existing TypeScript handlers on the Next.js host. Keep new scheduler-facing routes thin. During transition the old n8n endpoints may call the same service. A scheduler token should authorize only its assigned work. Sending continues to require the existing approval policy and job authorization.
4. **Ownership.** Keep one active writer per workflow or per explicitly routed pilot tenant. A comparison run can count due records or process synthetic fixtures. It must have no production side effects. Track which system owns each workflow during cutover and rollback.

## Milestones

### 0. Establish the baseline

- Compare the deployed revision, live n8n inventory, and `n8n_logic/exports/`. For each workflow capture its trigger, timezone, active state, callers, next workflow, credential references by name, retries and unexpected consumers. Include workflows present only on the live instance.
- Export the definitions for rollback with secrets and customer execution data excluded. Record execution counts, useful versus empty runs where available, failures, backlog age and current provider usage for a known period. The saved schedules alone cannot establish the actual bill.
- On the confirmed project, inspect existing tables, indexes, grants and migrations. The following read-only check shows which extensions the database offers and which it has enabled.

```sql
select name, default_version, installed_version
from pg_available_extensions
where name in ('pg_cron', 'pg_net', 'supabase_vault')
order by name;
```

- If pg_cron is enabled, inspect job names, schedules and active flags. Omit job commands and Vault values from shared output. Enumerate all internal callers, including Gmail backfill, generic mailbox sync, Meta webhooks, manual report runs, outbound fallback, and the CI workflow-export generator.
- **Deliverable:** a verified inventory with one owner and one proposed destination per live workflow. Local work can start from fixtures while live access is being resolved.

### 1. Build and prove the first workflow: due follow-ups

- Start from `lib/followups/drain.ts`, `app/api/internal/n8n/followups/drain/route.ts`, the WF4 export and `scripts/followups_drain.test.ts`. Keep approval-gated drafting and tenant identity intact.
- Fix an existing race first. The handler reads due rows, updates a filtered set to “processing”, then loops over the original selection. Two workers can process the same row. Add a transactional database claim that returns only rows owned by this run, with an expiring lease. Process those returned rows. Prevent duplicate persisted drafts for a follow-up, including a crash between draft insert and follow-up completion. Where possible, finalize the draft and follow-up state in one transaction. Introduce any new uniqueness rule compatibly with historical rows.
- Add a scheduler-scoped entry point and a repeatable migration or activation script. Deploy the handler before activating the named 15-minute job. Keep activation per environment so preview deployments cannot invoke production. Cap batch size to fit host duration; track partial failures even when the handler returns HTTP 200.
- On local Postgres or an isolated test project, test due, future and empty cases, two simultaneous calls, an expired lease, missing AI credentials, an AI failure, and a worker crash around finalization. A pending draft appears once and no message is sent. Empty runs make no AI calls. Reject requests with invalid scheduler credentials.
- In staging, observe a real scheduled tick from Postgres through the app to the saved draft. A successful cron log for an asynchronous HTTP request only proves dispatch. Check the HTTP result and app job outcome too.
- **Release and rollback:** record pending/in-flight IDs, disable the old WF4 trigger, allow its in-flight run to finish, enable the new schedule, verify a due case and the following empty or normal tick. A delayed tick picks up overdue rows. To revert, stop the new timer, reconcile leases/drafts, then re-enable WF4. Keep the shared worker protections in place.

### 2. Move remaining independent timers

- **WF9 People matching.** Retain the 15-minute recovery interval initially. Call the existing `app/api/internal/people/jobs/run` worker. Preserve its retry, job identity, tenant and scoring semantics. An empty queue should do no scoring or AI work.
- **WF5 daily report.** Preserve both scheduled and manual entry points. Confirm the production timezone. The snapshot documents 08:00 Asia/Colombo, equivalent to 02:30 UTC. Prevent duplicate reports or deliveries for the same workspace and reporting date when manual and scheduled triggers overlap. Confirm missed-report recovery and the local reporting-day boundary.
- Cut over each timer independently using the WF4 procedure. Verify an actual daily boundary for WF5 and compare the report facts with the same fixture before and after.

### 3. Rebuild the inbound chain, then move sync and replay

- Start from WF0a and WF1. Map their distinct entry points and any live IMAP trigger. Port tenant routing, normalization, noise filtering, conversation append/create, lead deduplication, logging and inbound finalization. Designate one intake path per mailbox/channel to avoid overlapping imports.
- Port WF2 classification and WF3 rescue. Reuse app AI services, usage recording, profile checks, lead updates, draft persistence, follow-up creation and existing autopilot policy. Give each processing stage a durable identity so replay after a downstream failure resumes without duplicating completed effects.
- Switch every producer of inbound work to the same app-owned dispatcher. This includes Meta webhooks, Gmail sync, Gmail backfill, generic mailbox sync and the inbound-event replay route. Today, replay and sync still call `forwardInboundToN8n`. Replacing only their timers would leave an active dependency on n8n.
- Move **WF0d replay** and **WF0f Gmail sync** at their saved 10-minute cadences if confirmed live. Preserve mailbox cursors, pagination, rate-limit handling and recovery from missed messages. Run **WF0e backfill** only when queued work exists. Leave dormant controls off until needed. Gmail push notifications can be evaluated separately once polling parity is established.
- **Acceptance:** replay the saved Gmail and Meta fixtures, duplicate provider events, a missing tenant, provider throttling and a failed classification. Verify the correct workspace, one conversation event, correct lead/draft effects and recoverable backlog. Disable the old webhook consumer only after the new path is receiving durable events.

### 4. Replace approval sends and outbound recovery

- Move `approval_trigger.json` and `wf0g_outbound_drain.json` together. Trace `app/api/approval/route.ts`, `lib/outbound-jobs.ts`, `lib/channel-sender.ts` and the claim/result routes. Approval already persists outbound work and can also trigger n8n. Make the durable job the single authority to send. Preserve rejection, manual approval and configured autopilot behavior.
- Use one worker to claim a job, enforce the current policy, send once and persist the provider result. Distinguish a clear rejection from an uncertain outcome such as a timeout after provider acceptance. Use provider idempotency or delivery reconciliation where supported. Otherwise mark the outcome for review before attempting another send.
- **Acceptance:** sandbox sends cover simultaneous approvals, duplicate wake-ups, worker restart, a provider accepting the send before timeout, an expired token and a cross-tenant request. Check the user-facing delivery status as well as provider calls. Confirm which outbound trigger was truly active before enabling a replacement.

### 5. Replace social publication; retire obsolete workflows

- **WF8b publishing and WF8d scheduled posts.** Port immediate and scheduled publishing into a common app worker. Preserve media URL lifetime, caption composition, per-channel credentials and status reporting. Track success separately for each post and platform. If Facebook succeeds and another platform fails, retry only the failed destination. Keep platform verification and existing feature flags in effect.
- **WF8c image generation and legacy WF8a captions, if present live.** Verify that the composer already uses app routes and has no n8n fallback. Retire those workflows when that check passes. Creative pricing and model changes are separate projects.
- **Error-alert stub and any unmatched workflow.** Map real failures to the existing workflow logs and an operator-visible alert or review queue. Check whether a live error workflow has additional behavior before retiring it. Resolve every extra or differently named live workflow in the inventory.
- **Acceptance:** use provider fixtures for each supported platform, including partial success and retry. Require an end-to-end result from an authorized test account before migrating an enabled production channel. Record unavailable verification explicitly.

### 6. Prove independence and retire n8n

- Run the normal app entry points with outgoing n8n calls disabled in staging and with n8n configuration absent. Exercise inbox → lead → draft → approval → sandbox delivery, missed-event replay, People matching, reports and enabled post flows. Confirm chat and the post composer still work through their existing paths.
- Run `npm run test:followups-drain`, `npm run test:daily-report`, `npm run test:gmail-sync`, `npm run test:mailbox-sync`, `npm run test:social-post-route`, `npm run test:send-e2e` and the repo’s `npm run test:gate` on the applicable revision. Use isolated data and mock AI for repeatable tests. The current gate regenerates n8n exports; inspect its diff and replace obsolete export checks with native integration coverage at retirement.
- For every production move, monitor queue age, jobs claimed/completed/failed, retries, duplicate side effects, HTTP delivery errors, AI use and app-host usage. Set alert thresholds from the baseline and host limits. Cap and prune scheduler history so Free database storage stays usable. Verify the new worker catches up after a skipped tick or downtime.
- Complete at least one full cycle of each enabled schedule, including the daily job. Check that enabled event paths handled representative traffic and n8n recorded no remaining NexusOS activity. Compare actual workload and hosting costs against the baseline.
- Keep a recoverable copy of definitions and routing instructions through the agreed rollback window. Afterwards remove runtime n8n webhooks, credentials, callbacks, compatibility paths and obsolete activation docs. Check for other projects using the same subscription. The account owner can cancel once dependencies and rollback needs are closed.

## First Codex task to run

> Read this plan and the current deployed-base equivalents of WF4, the follow-up handler, its route, migrations and tests. Implement milestone 1 on an isolated branch using local or sandbox data. Start with a regression test that runs two workers against the same due follow-up. Deliver the atomic claim, crash recovery, duplicate-draft protection, scheduler-scoped entry point, inactive-by-default scheduler setup and rollback steps. Prove that one due follow-up produces one pending draft, a future one produces none, and neither sends a message. Report the test commands and any hosted checks still pending. Live cutover is a separate deployment step.

## References

- [Supabase Cron](https://supabase.com/docs/guides/cron), [installation](https://supabase.com/docs/guides/cron/install), [scheduling HTTP calls and Vault](https://supabase.com/docs/guides/functions/schedule-functions)
- [Supabase pricing](https://supabase.com/pricing), [Free project pausing](https://supabase.com/docs/guides/platform/free-project-pausing), [Free plan Cron example](https://www.vovy.ai/tasks/schedule-cron-job-supabase)
- [n8n instance-level MCP](https://docs.n8n.io/connect/connect-to-n8n-mcp-server/), [n8n’s Codex setup](https://docs.n8n.io/connect/connect-to-n8n-mcp-server/mcp-client-examples/)
- Repository starting points: `n8n_logic/exports/`, `docs/LAUNCH_ACTIVATION.md`, `supabase/migrations/`, `lib/inbound-events.ts`, `lib/people/background-jobs.ts`, `app/api/internal/`, `package.json`.
