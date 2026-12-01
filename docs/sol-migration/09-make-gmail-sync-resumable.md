# 09 · Make Gmail sync resumable

**Start after** 05, 08 before activation.

**Inspect first** `app/api/internal/n8n/gmail-sync/handler.ts`, `lib/gmail/backfill.ts`, `scripts/gmail_sync.test.ts`. Read the [shared build and release rules](README.md) and confirm these entry points on your integration branch.

## Build scope

Replace WF0f using the current polling interval. Fix the first-page/time-budget issue by persisting a stable mailbox scan boundary and page progress or a Gmail history cursor. Advance the completed bookmark only after durable recording. Recover expired cursors by bounded resync.

## Security and reliability

Use mailbox-bound OAuth credentials from server storage. Reject account/workspace mismatches. Handle throttling per account without logging tokens or email content.

## Acceptance tests

Use multiple pages, incoming mail during the scan, time-limit interruption, a failed DB write, invalid cursor and rate limit. Resume and prove no fixture message is skipped or recorded twice.

## Codex handoff

Use Plan mode to trace the current caller, storage, failure paths and relevant tests. Identify any schema or permission change and the recovery path. Then build this file’s scope in one reviewable change. Run the relevant existing tests plus the regressions above. Report the files changed, commands and outcomes, rollback procedure, and any checks requiring access to a live system.
