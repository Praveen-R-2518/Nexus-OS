# 10 · Move historical Gmail import

**Start after** 05, 08 before activation.

**Inspect first** `app/api/internal/n8n/gmail-backfill/route.ts`, `lib/gmail/backfill-jobs.ts`, `scripts/gmail_backfill.test.ts`. Read the [shared build and release rules](README.md) and confirm these entry points on your integration branch.

## Build scope

Replace WF0e with a queued import on connect or explicit request. Claim one bounded page, record all eligible events, then advance the import cursor. Use the same inbound identity as live sync.

## Security and reliability

Authorize the requesting workspace and connected mailbox, bound import volume, and stop processing revoked accounts without logging customer messages.

## Acceptance tests

Interrupt a page, start two workers, overlap an import with live sync, and revoke credentials mid-import. Assert complete coverage, one record per message and a visible resumable or actionable state.

## Codex handoff

Use Plan mode to trace the current caller, storage, failure paths and relevant tests. Identify any schema or permission change and the recovery path. Then build this file’s scope in one reviewable change. Run the relevant existing tests plus the regressions above. Report the files changed, commands and outcomes, rollback procedure, and any checks requiring access to a live system.
