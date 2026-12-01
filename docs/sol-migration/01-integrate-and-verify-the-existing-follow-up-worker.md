# 01 · Integrate and verify the existing follow-up worker

**Start after** 00.

**Inspect first** `48b81d5 on wf4-supabase-cron`, `lib/followups/drain.ts`, `scripts/followups_drain.test.ts`. Read the [shared build and release rules](README.md) and confirm these entry points on your integration branch.

## Build scope

Bring the existing WF4 change onto the chosen integration branch if absent. Inspect the migration, scheduler route and activation SQL. Use the existing regression harness against disposable Postgres. Document remaining hosted checks.

## Security and reliability

Verify scheduler-only authentication, scoped RPC grants, fixed HTTPS destination, and separation of preview and production credentials.

## Acceptance tests

Two workers claiming the same due row yield one pending draft and no send. Expired leases recover. Empty ticks incur zero AI calls. Verify legacy processing rows and preserve the n8n route during transition.

## Codex handoff

Use Plan mode to trace the current caller, storage, failure paths and relevant tests. Identify any schema or permission change and the recovery path. Then build this file’s scope in one reviewable change. Run the relevant existing tests plus the regressions above. Report the files changed, commands and outcomes, rollback procedure, and any checks requiring access to a live system.
