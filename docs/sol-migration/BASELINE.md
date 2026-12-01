# NexusOS workflow baseline

Checked 1 December 2026. Implementation branch `n8n-migration-00-04` uses the existing WF4 commit `48b81d5` on GitHub `main` at `426fc6a`. The original Git metadata was read-only, so the integration branch was created in a separate local clone.

## Deployment and access

| Item | Evidence | Open before cutover |
|---|---|---|
| App | GitHub reports a successful Vercel deployment for `426fc6a` in the Knurdz `nexus-os` project. Repository docs name `nexusos.knurdz.org`. | Vercel returned 403 for the Knurdz project and the domain deployment lookup. Confirm the current production alias, deployment SHA, request limits and the public Supabase project URL on that deployment. |
| Database | The Knurdz Supabase connection returned project `xuvodbcdmfhlbldbvwvt` (NexusOs, PostgreSQL 17) with status `INACTIVE`. It matches the repository reference. | Confirm the app-to-database mapping, plan, applied migrations, Cron and pg_net extension status, active job names and scheduler timezone. |
| n8n | Repository has 16 JSON exports and historical notes on WF8a. The CLI has an enabled n8n server registration. | Live tools were unavailable. Confirm exact activation, timezone, trigger settings, credential bindings and retry behavior. Check for live-only workflows and compare the active versions with the snapshots. |
| Usage and recovery | Repository documents legacy triggers and follow-up rollback. | Get recent execution and error counts, useful/empty ticks, backlog age and usage. Export rollback definitions without customer execution data. Assign a named operator for each rollback. |

## Workflow inventory

“Saved” is the JSON `active` field. A dash means the export omits it. The historical notes describe an earlier live snapshot and disagree with some exports. All current live states are OPEN. Only WF5 sets a workflow timezone in these exports.

| Export | Saved | Trigger and app handoff | Disposition and rollback surface |
|---|---|---|---|
| `wf0a_gmail_intake` | — | Gmail test/inbound webhook used by Gmail sync, backfill, mailbox sync, Meta and replay. IMAP trigger definition is also present. Persists/appends conversation, calls WF2 and finalizes the ledger. | Tasks 04–05 and 08–11. Confirm whether any IMAP trigger is configured. Keep the old account-specific intake path available through cutover. |
| `wf0d_ledger_drain` | On | Every 10 minutes → app inbound replay → WF0a. | Task 08. Keep the n8n replay trigger available for reactivation after backlog reconciliation. |
| `wf0e_gmail_backfill` | Off | Every five minutes if enabled → app backfill → WF0a. | Task 10. Keep off until backfill ownership is verified. Resume from the recorded job and cursor if reverted. |
| `wf0f_gmail_sync` | On | Every 10 minutes → app Gmail sync → WF0a. | Task 09. Record cursors and reconcile near the ownership boundary before resuming the old timer. |
| `wf0g_outbound_drain` | On | Every two minutes → claim, send and report result via the app. | Tasks 12–13. Reconcile ambiguous delivery before restoring the old drainer. |
| `wf1_message_intake` | Off | Webhook for normalized messages → conversation insert → WF2. Older live notes say active. | Task 05. Find actual webhook clients before switching. Restore their old routing if reverted. |
| `wf2_classification` | On | WF0a/WF1 webhook → app classification and lead creation → WF3 or follow-up. | Task 06. Reconcile classification stage state before reverting the caller routing. |
| `wf3_revenue_rescue` | Off | WF2 lead webhook → app draft, optional policy-gated autopilot, lead update and follow-up. Older live notes say active. | Task 07. Coordinate with outbound recovery before migration. |
| `wf4_followup_scheduler` | On | Every 15 minutes → legacy app follow-up worker. | Task 01. The old and new routes share one worker. Pause Cron, reconcile expired claims and restore WF4. |
| `wf5_daily_buy_back_report` | On | Daily at 08:00 Asia/Colombo and manual webhook → legacy app daily report. | Task 03. Pause native Cron, let requests settle and restore the n8n timer. Check whether any clients still call the manual webhook. |
| `wf8b_social_publish` | On | App publish or WF8d → n8n worker → app media/credentials endpoints → platform → app result. | Tasks 14–18. Reconcile each destination before reverting ownership. |
| `wf8c_post_image_generation` | On | Image-generation webhook → AI/storage. Historical notes say inactive. | Task 19. Verify app composer paths and identify legacy callers before retirement. |
| `wf8d_social_scheduler` | Off | Every five minutes if enabled → app scheduled-post claim → WF8b. | Tasks 14–18. Confirm live state and leave dormant controls off until ownership is verified. |
| `wf9_people_match_drain` | On | Every 15 minutes → legacy People worker. | Task 02. Pause Cron, let in-flight work settle and restore WF9. |
| `approval_trigger` | Off | App approval wake-up → send executor. Older live notes say active. | Tasks 12–13. Verify use and reconcile outbound jobs before restoring the trigger. |
| `wf_error_alerts` | Off | Error Trigger → workflow-log stub. | Task 20. Check live alert behavior and recipient before retirement. |
| Legacy WF8a | — | Older caption-generation workflow. Legacy notes mark it inactive. | Task 19. Confirm no fallback or live callers before retirement. |
| Live-only workflows | OPEN | The live workflow list is unavailable. | Resolve unmatched triggers and consumers before retirement. |

Other callers to verify include the signed Meta webhook, Gmail connection backfill, generic IMAP mailbox sync, manual report and approval entry points, and the CI gate that runs `npm run n8n:export-workflows`. Legacy app worker routes use bootstrap/ingest credentials. App-to-n8n webhooks use the configured webhook header. Some historical workflows reference Supabase custom auth, IMAP or social provider connections. Recheck their current bindings by name without retrieving values.

Repository sources [exports](../../n8n_logic/exports/README.md) and [activation runbook](../LAUNCH_ACTIVATION.md). [GitHub baseline commit](https://github.com/Praveen-R-2518/Nexus-OS/commit/426fc6a4e20d9f5b482efa52090677bc04efe808).
