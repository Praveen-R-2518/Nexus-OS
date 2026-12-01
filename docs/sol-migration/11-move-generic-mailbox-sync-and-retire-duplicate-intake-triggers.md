# 11 · Move generic mailbox sync and retire duplicate intake triggers

**Start after** 05, 08.

**Inspect first** `lib/mailbox/sync.ts`, `lib/mailbox/imap.ts`, `app/api/internal/n8n/mailbox-sync/route.ts`, `scripts/mailbox_sync.test.ts`. Read the [shared build and release rules](README.md) and confirm these entry points on your integration branch.

## Build scope

Switch generic IMAP to the native dispatcher. Track a stable mailbox checkpoint with UID validity where available. On mailbox reset, rescan a bounded window with deduplication and surface any coverage gap. Reconcile every legacy direct IMAP subscription before switching a mailbox.

## Security and reliability

Preserve TLS checks and credential isolation. Validate user-configured mail destinations under the existing networking policy, including protection of internal addresses. Keep secrets server-side.

## Acceptance tests

Interrupt a multi-page scan, reset mailbox identity, overlap an old/new trigger and simulate revoked credentials. Distinguish two accounts receiving the same email. Test an unauthorized destination using local fixtures.

## Codex handoff

Use Plan mode to trace the current caller, storage, failure paths and relevant tests. Identify any schema or permission change and the recovery path. Then build this file’s scope in one reviewable change. Run the relevant existing tests plus the regressions above. Report the files changed, commands and outcomes, rollback procedure, and any checks requiring access to a live system.
