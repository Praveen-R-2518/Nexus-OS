# NexusOS workflow migration tasks for GPT‑6.2 Sol

Use one linked task per Codex session, in Plan mode followed by Build. Start with 00 to establish the deployment base. WF4 already exists at commit `48b81d5` in a separate worktree. Task 01 integrates and verifies that work. The plan files are in the current working tree; include them when preparing your integration branch.

Review the [workflow baseline](BASELINE.md) and [timer and inbound rollout instructions](TIMERS-AND-INBOUND-ROLLOUT.md) for tasks 00–04. See the [native intake runbook](NATIVE-INTAKE-ROLLOUT.md) for tasks 05–09. The [mailbox and delivery runbook](NATIVE-DELIVERY-ROLLOUT.md) covers tasks 10–14 and their hosted handover checks. See [native publishing and creative workflows](NATIVE-PUBLISHING-AND-CREATIVE.md) for tasks 15–19. See [native workflow monitoring](NATIVE-MONITORING-ROLLOUT.md) for task 20.

## Copy into Codex

> Read docs/sol-migration/README.md and the task file I selected. Use Plan mode to inspect the current implementation and propose the smallest change meeting its acceptance tests. Identify existing code to reuse, permission boundaries, possible partial failures, and how to verify rollback. When I switch to Build, implement that task, run its tests and report what remains unverified. Use local fixtures and disposable databases for development.

## Order and model choice

Start with 00 and 01, then 02 and 03 for the simplest timer migrations. Implement 12 and 13 before enabling any new path that can send messages. Build 04–11 for intake and recovery and 14–18 for publishing. Run 19 to verify the already-native creative paths. Start 20 as soon as the first worker exists and extend it before each cutover. Finish with 21 and 22. A dependency on activation permits earlier work on isolated fixtures. Coordinate changes on one integration branch. Each publisher task covers one platform.

Sol 6.2 is my choice for the scoped builds. One shot means a coherent change you can review, including time to run and fix tests. Live access, long observation periods and provider approval can require another session. An independent review is especially valuable for 04 (tenant identity), 12–13 (delivery), and 21–22 (cutover and removal). Use a human familiar with production or a stronger reasoning model such as Astra for that review. If live workflow behavior conflicts with the exports, record the discrepancy and re-scope the affected task.

| Task | Start after |
|---|---|
| [00 · Establish the baseline](00-establish-the-baseline.md) | Start here |
| [01 · Integrate and verify the existing follow-up worker](01-integrate-and-verify-the-existing-follow-up-worker.md) | 00 |
| [02 · Move the People matching timer](02-move-the-people-matching-timer.md) | 01 |
| [03 · Move the daily report timer](03-move-the-daily-report-timer.md) | 01 |
| [04 · Fix inbound message identity and durable claims](04-fix-inbound-message-identity-and-durable-claims.md) | 00 |
| [05 · Port conversation intake](05-port-conversation-intake.md) | 04 |
| [06 · Port classification and lead routing](06-port-classification-and-lead-routing.md) | 05 |
| [07 · Port reply drafting and rescue decisions](07-port-reply-drafting-and-rescue-decisions.md) | 06 |
| [08 · Replace inbound replay and Meta dispatch](08-replace-inbound-replay-and-meta-dispatch.md) | 05–07 and 13 before enabling external effects |
| [09 · Make Gmail sync resumable](09-make-gmail-sync-resumable.md) | 05, 08 before activation |
| [10 · Move historical Gmail import](10-move-historical-gmail-import.md) | 05, 08 before activation |
| [11 · Move generic mailbox sync and retire duplicate intake triggers](11-move-generic-mailbox-sync-and-retire-duplicate-intake-triggers.md) | 05, 08 |
| [12 · Make approval and outbound enqueue atomic](12-make-approval-and-outbound-enqueue-atomic.md) | 00; coordinate with 07 |
| [13 · Make outbound delivery recoverable](13-make-outbound-delivery-recoverable.md) | 12 |
| [14 · Create durable social publication jobs](14-create-durable-social-publication-jobs.md) | 00 |
| [15 · Port Facebook publishing](15-port-facebook-publishing.md) | 14 |
| [16 · Port Instagram publishing](16-port-instagram-publishing.md) | 14 |
| [17 · Port X publishing](17-port-x-publishing.md) | 14 |
| [18 · Port LinkedIn publishing](18-port-linkedin-publishing.md) | 14 |
| [19 · Verify creative workflows already run in the app](19-verify-creative-workflows-already-run-in-the-app.md) | 00 |
| [20 · Make failed and missing runs visible](20-make-failed-and-missing-runs-visible.md) | 01. Local PostgreSQL tests cover tenant isolation, missed runs, concurrent notifications and recovery. Hosted activation remains unverified. See [NATIVE-MONITORING-ROLLOUT.md](NATIVE-MONITORING-ROLLOUT.md). |
| [21 · Rehearse cutover and rollback](21-rehearse-cutover-and-rollback.md) | All applicable workflow plans and 20 |
| [22 · Remove n8n from the project](22-remove-n8n-from-the-project.md) | 21 plus observed production handover and agreed rollback window |

## Shared build and release rules

- Trace normal callers before editing. Preserve existing behavior for historical rows, provider permissions, disabled channels, approval policy and workspace boundaries. Reconcile live-only workflows against the master plan.
- For database changes, deliver versioned migrations with narrow privileges, compatible rollout and recovery instructions. Derive identity server-side and enforce access on every request. Test denial with two isolated tenants. Use real local Postgres for constraints, grants, transactions and concurrency. Protect secret material in server-side storage.
- Admit a bounded amount of work per run. Use stable job identities, transactional writes, expiring claims and ownership checks where appropriate. Record known failure separately from unknown external delivery. Use bounded retries with delay and surface exhausted work for review.
- Keep timers and provider sends inactive by default during development. Use mock providers and verify observable business effects. Log IDs, counts and outcomes. Track backlog age, end-to-end completion and cost; an accepted HTTP request alone cannot prove completion.
- Ship each feature with a way to pause it. Assign a single writer per job or tenant. Before live handover, drain or reconcile in-flight jobs, switch ownership, and verify a real outcome. For rollback, stop the new owner, reconcile uncertain effects, then restore the old one. Production cutover and account retirement are separate from building a task.
- For a missing external credential, complete independent local work, record the missing check and leave activation pending. Never describe a fixture pass as a live provider test.

[Master migration plan](../N8N_MIGRATION_PLAN.md) · [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security) · [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) · [AWS on safe retries](https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/)
