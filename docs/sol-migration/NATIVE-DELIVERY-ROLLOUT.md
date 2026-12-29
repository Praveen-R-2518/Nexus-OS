# Native mailbox intake and delivery

Steps 10–14 build on the scoped inbound ledger and scheduler setup from steps 00–09. The migration files install database functions and job state. Apply them before deploying the app. Scheduled activation is a separate operation for each environment.

| Work | Local behavior | Live handover dependency |
|---|---|---|
| 10 Gmail history | The OAuth callback queues a 90-day import for the connected mailbox. Each job keeps its original time window, saved page and remaining message IDs. Completing a message and updating its checkpoint are atomic. | Reconcile legacy WF0e cursors and overlap with the prior inbox owner. Confirm native Gmail recovery and live OAuth permissions. |
| 11 Generic IMAP | Reads one bounded page per mailbox per tick, with a UIDVALIDITY and UID checkpoint. A reset scans the recent window again and records the time of the coverage gap. | Inventory live IMAP subscriptions and have the responsible owner pause each duplicate or direct trigger. Confirm provider TLS, credentials and first-scan coverage. |
| 12 Reply approval | A single transaction records the version, approval, conversation status and outbound intent. Repeated unchanged approvals reuse the same job. The decision rejects a stale edit or a conflicting earlier delivery. | Drain legacy Approval Trigger and WF0g work before switching queue ownership. |
| 13 Reply delivery | Workers record dispatch before contacting the provider. A confirmed rejection or exhausted preparation retry becomes failed. Unknown delivery stays in review. Gmail can confirm an exact Sent-folder message ID when provider access permits. | Run staging sandbox checks, confirm provider permissions and assign someone to review ambiguous outcomes before enabling real sends. |
| 14 Social publication | Immediate and due posts enter the same queue. Media object version, caption and connected account are pinned per post version and platform. A platform that already published stays complete when another platform fails. | Steps 15–18 supply the [provider adapters and verification procedure](NATIVE-PUBLISHING-AND-CREATIVE.md). Leave the native social queue and Cron off in hosted environments until enabled platforms have been verified. |

## Historical email

Pause mailbox polls and both import timers before applying [the archive migration](../../supabase/migrations/20261201041300_archive_historical_email.sql) and updating the app. This applies even when the legacy timer owns backfill. The migration revokes the old import RPC from the worker role. Keep imports paused if rolling back to an older build that forwards history to live intake.

Gmail backfill stops at the earlier of connection verification and job creation. Both native and legacy mailbox polls compare provider delivery time with the last successful connection verification, falling back to the credential creation time. A reconnect resets that boundary. Mail delivered before the boundary and mail without a reliable timestamp take the archive path. A delayed poll can still process new mail delivered after the boundary.

The archive applies the same noise filter and stores eligible conversations. Its scoped events have `historical = true` and `status = 'processed'`. No classification, embeddings, lead creation, drafting, follow-ups or automatic replies run for these events. Native imports save the result and checkpoint in one transaction. A repeated poll or import reuses the original account and message identity. Existing jobs and conversations retain their state.

Before resuming, review any pre-upgrade inbound backlog, held intents, drafts, follow-ups and outbound jobs for older messages. Earlier imports had no reliable origin marker. Treat unbound legacy cursors as requiring review. Verify a mixed page in staging and confirm that only new mail enters live intake. Keep the two owners mutually exclusive.

## Verify locally

Use a disposable local PostgreSQL admin connection. The regression creates and drops a fresh database and uses the actual worker migrations, multiple independent sessions and fixture transports.

```sh
NATIVE_DELIVERY_TEST_DATABASE_URL=postgresql://localhost:55441/postgres npm run test:native-delivery
```

The PR gate runs the complete suite against a disposable PostgreSQL 17 service. To reproduce it with a fresh local cluster, use the same local admin URL for all three database suites. The delivery test also executes the timer and native intake SQL regressions.

```sh
export NATIVE_DELIVERY_TEST_DATABASE_URL=postgresql://localhost:55441/postgres
export NATIVE_SOCIAL_TEST_DATABASE_URL="$NATIVE_DELIVERY_TEST_DATABASE_URL"
export FOLLOWUP_TEST_DATABASE_URL="$NATIVE_DELIVERY_TEST_DATABASE_URL"
CHANNEL_SENDER_TRANSPORT=sandbox npm run test:native
```

The app can accept a legacy browser request without a draft version and uses the server's observed version for the transaction. Current clients submit the version shown to the user. Social publishing keeps the existing organization scope. The native queue requires media under that organization's post-media path. The provider contract supplies the media path and stored version so adapters can prepare the approved object before dispatch.

## Configure staging

Use a separate random URL-safe bearer token for each job and environment. Store it under the app variable and corresponding Vault token name. Set the matching Vault URL to the exact scheduler endpoint on the stable HTTPS host.

| Job | Endpoint under `/api/internal/scheduler/` | App token | Vault names | Activation |
|---|---|---|---|---|
| Gmail history, every 2 minutes | `gmail-import` | `GMAIL_IMPORT_SCHEDULER_TOKEN` | `nexus_gmail_import_scheduler_url`, `nexus_gmail_import_scheduler_token` | [SQL](../../scripts/sql/activate_gmail_import_cron.sql) |
| IMAP, every 10 minutes | `native-mailbox` | `NATIVE_MAILBOX_SCHEDULER_TOKEN` | `nexus_native_mailbox_scheduler_url`, `nexus_native_mailbox_scheduler_token` | [SQL](../../scripts/sql/activate_native_mailbox_cron.sql) |
| Outbound, every minute | `native-outbound` | `NATIVE_OUTBOUND_SCHEDULER_TOKEN` | `nexus_native_outbound_scheduler_url`, `nexus_native_outbound_scheduler_token` | [SQL](../../scripts/sql/activate_native_outbound_cron.sql) |
| Social publication, every minute | `social-publication` | `SOCIAL_PUBLICATION_SCHEDULER_TOKEN` | `nexus_social_publication_scheduler_url`, `nexus_social_publication_scheduler_token` | [SQL](../../scripts/sql/activate_social_publication_cron.sql) |

### Intake handover

1. Identify active WF0e and IMAP producers, including direct subscriptions outside the repository. Stop the matching old timers and wait for in-flight app requests. Reconcile recent provider IDs in the old and new inbound ledgers by receiving account. A historical Gmail cursor that predates account binding needs review. Resolve it before cutover or record its known scope and queue a fresh import for the verified mailbox.
2. Verify that native inbound recovery processes events for the selected channel. Enable `NATIVE_GMAIL_INTAKE` for OAuth polling and history or `NATIVE_IMAP_INTAKE` for generic mailboxes. Enable the matching Cron jobs. The old replay endpoint excludes newly owned channels. Direct n8n subscriptions require an explicit pause by their owner.
3. Check the connected workspace, `gmail_backfill_jobs` status and checkpoint, `native_mailbox_sync` UID and coverage-gap fields, and resulting conversations. IMAP uses the Inbox, the recent 24-hour window on initial connection or UID reset, and server day granularity. Ask the mailbox owner to verify coverage around a reset. Deleting or moving a message before retrieval can make it unavailable.
4. To roll back, pause Cron, wait for leases and outstanding requests, and reconcile the scoped event IDs and created conversations. Restore the old owner only once the cutoff is verified. Legacy and native mailbox checkpoints are separate. Jobs already claimed by the native Gmail import stay with that worker.

### Delivery handover

1. Stop WF0g and Approval Trigger and let in-flight work finish. Inspect legacy queued, claiming, sending and failed rows by draft and reconcile delivery evidence before reapproval. Existing legacy jobs are deliberately held out of the native worker. Confirmed unsent legacy rows can be cancelled by an operator after reconciliation, then reapproved.
2. Set `NATIVE_OUTBOUND_QUEUE=true` when the app becomes the intent owner. The legacy Approval Trigger sender and WF0g claim paths then stand down. Verify that a manual approval changes the UI to queued and that a policy-gated autopilot draft still requires review. Native inbound's held autopilot intents are checked against the current policy before queueing and before dispatch.
3. Enable `NATIVE_OUTBOUND_DELIVERY` and Cron in staging with `CHANNEL_SENDER_TRANSPORT=sandbox`. Confirm sent state, per-job outcomes and no provider traffic. Hosted real delivery additionally requires the corresponding provider scopes and platform flags.
4. For rollback, pause Cron and turn off delivery before restoring legacy intake of new approvals. Leave the decision queue enabled while settling native attempts. Use `outbound_jobs` status, provider IDs and provider evidence to reconcile. For an unknown Gmail attempt, the worker looks in Sent for its stable RFC Message-ID for up to one day. If evidence stays unavailable or the provider is SMTP or Meta, the workspace operator reviews the provider's logs. Only positive evidence changes unknown delivery to sent. Keep native jobs out of the legacy worker; avoid requeueing based on a timeout or missing record alone.

### Social queue handover

Leave `NATIVE_SOCIAL_PUBLICATION_QUEUE=false` until adapters for enabled platforms are ready and WF8b and WF8d have stopped. A queued or attempted post version is protected from edit and cancellation. A confirmed failure can be retried for the same account version. Changing the connected credential requires a new approval after the previous outcomes have been reconciled. The board reflects the aggregate result and identifies platforms needing review. Pause the new owner and reconcile per-platform outcomes before restoring any legacy trigger.

For operational checks, correlate Cron request IDs and HTTP outcome counts with database job IDs, last errors and the resulting conversation, draft or post status. Keep tokens, request bodies, recipients and signed URLs out of operational records.
