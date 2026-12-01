# Native intake rollout

Steps 05–09 add an application worker for conversation intake, lead classification, draft preparation, inbound recovery and continuous Gmail sync. The app starts with `NATIVE_META_INTAKE=false` and `NATIVE_GMAIL_INTAKE=false`. SQL migrations do not create Cron jobs. Reserve production activation for after outbound step 13 and staging verification.

## What gets saved

- Intake normalizes Gmail and Meta with the existing workflow rules. It records each message as its own conversation row and links it to an active lead where the same sender and receiving account can be established. Historical leads can be linked when the saved conversation proves the account. Legacy leads with no such evidence need reconciliation.
- Intake advances to classification in the same transaction that creates the conversation. Classification records its decision, the lead and either a draft stage or a follow-up. Missing profile or unavailable classification AI leaves a lead for manual review. Invalid output and transient errors are retried up to five times per stage.
- The draft stage records one pending reply and a follow-up decision. A satisfied autopilot policy creates a held intent on the inbound event. Before step 13 can consume it, validate the current draft version, approval policy, sender and recipient again. The step 07 worker never dispatches the held intent.
- Gmail saves the scan window, current page and unrecorded message IDs per credential. The bookmark advances when the full window is complete. A failed write or expired worker leaves work in place. An invalid page token restarts the same window, and provider message IDs deduplicate the restart. Rate-limited accounts wait independently. The legacy Gmail watermark is separate.
- Gmail scans the Inbox in windows of up to 24 hours with an intentional two-second overlap. Each tick handles up to one page of 15 messages per account. Late indexing or label changes can place an older message outside the current query window. Historical import and deliberate resync belong to step 10. An account identity change pauses that credential's native scan for reconciliation.

## Verify in staging

1. Apply the migrations through `20261201040600`. Verify RPC grants and run [the native SQL regression](../../scripts/sql/native_inbound_regression.sql) on a fresh disposable PostgreSQL or Supabase database. Use `psql -X -v ON_ERROR_STOP=1 -f scripts/sql/native_inbound_regression.sql`.
2. Run `node --import tsx scripts/native_inbound.test.ts` and `node --import tsx scripts/native_gmail_sync.test.ts`. The fixtures simulate provider and database responses. They are separate from the real database regression.
3. In the staging host set separate random scheduler secrets for each job. Set the matching HTTPS URL and token in that Supabase project's Vault.

| Job | Endpoint | App secret | Vault names | Activation |
|---|---|---|---|---|
| Inbound recovery | `/api/internal/scheduler/native-inbound` | `NATIVE_INBOUND_SCHEDULER_TOKEN` | `nexus_native_inbound_scheduler_url`, `nexus_native_inbound_scheduler_token` | [SQL](../../scripts/sql/activate_native_inbound_cron.sql) |
| Gmail polling | `/api/internal/scheduler/native-gmail` | `NATIVE_GMAIL_SCHEDULER_TOKEN` | `nexus_native_gmail_scheduler_url`, `nexus_native_gmail_scheduler_token` | [SQL](../../scripts/sql/activate_native_gmail_cron.sql) |

Both jobs use the ten-minute schedule. The Meta request and Gmail poll also attempt an intake wake after durable recording. Cron picks up a missed wake or a later stage after the request expires.

Use a signed staging Meta fixture containing separate receiving accounts, a dedicated staging Gmail account with multiple pages and a mocked draft provider. Run two overlapping recoveries and verify one conversation per scoped provider ID. Check a repeat after the first commit, account isolation, held intents and a failed database write. Confirm outbound delivery remains idle. Before production, also check knowledge search on newly created leads. As in the legacy lead route, embedding runs after commit and a provider failure does not block the lead.

## Switch ownership and roll back

Check the live n8n owners and drain in-flight jobs for the channels being switched. Reconcile old pending and processed provider IDs against the scoped ledger, including the first Gmail scan's overlap. The two ledgers do not share a deduplication key. Enabling the native Gmail owner pauses legacy OAuth sync and backfill. Transfer backfill separately in step 10. Generic email with the explicit `__source=email` path stays legacy until step 11. Confirm whether the old IMAP trigger is active before changing Gmail ownership.

Activate and verify the recovery job first. Enable each channel flag only after its old owner is settled. The legacy replay route excludes channels owned by native intake and leaves those legacy rows available for reconciliation.

For rollback, disable both native Cron jobs for the affected path and wait for dispatched requests and stage leases to settle. Compare persisted conversations, drafts and provider IDs in both ledgers before re-enabling the old owner. Reset the affected app flag to false after reconciling the cutoff. Leave native backlog rows and held intents intact so requirements can be reviewed without resending messages.

For review, list `id`, `team_id`, `channel`, `stage`, `status`, `attempts`, `last_error` and `received_at` from `scoped_inbound_events`. Use `native_gmail_sync.last_error` and its lease and progress fields for Gmail. Keep raw payloads, email content and credentials out of logs.
