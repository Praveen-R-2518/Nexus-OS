# 08 · Replace inbound replay and Meta dispatch

**Start after** 05–07 and 13 before enabling external effects.

**Inspect first** `app/api/internal/n8n/inbound-replay/route.ts`, `lib/n8n-intake.ts`, `app/api/meta/webhook/route.ts`, `scripts/inbound_replay.test.ts`. Read the [shared build and release rules](README.md) and confirm these entry points on your integration branch.

## Build scope

Move WF0d to a bounded recovery schedule. Wake the native chain after durable ingress, recover lost wake-ups, retry transient failures with backoff and surface exhausted events. Wire Meta and existing direct intake callers through a single owner selection. Track legacy IMAP trigger ownership for switching in 11.

## Security and reliability

Preserve signature verification on raw Meta requests, tenant routing, size limits and replay protection. Expose worker activation only to its scoped caller.

## Acceptance tests

Test signed fixture intake, invalid signature rejection, lost wake-up, expired claim and two dispatchers. Confirm single-owner routing and eventual completion after a crash. Keep a replayable backlog during rollback.

## Codex handoff

Use Plan mode to trace the current caller, storage, failure paths and relevant tests. Identify any schema or permission change and the recovery path. Then build this file’s scope in one reviewable change. Run the relevant existing tests plus the regressions above. Report the files changed, commands and outcomes, rollback procedure, and any checks requiring access to a live system.
