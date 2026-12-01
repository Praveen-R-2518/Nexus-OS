# 14 · Create durable social publication jobs

**Start after** 00.

**Inspect first** `app/api/posts/publish/route.ts`, `app/api/internal/n8n/scheduled-posts/route.ts`, `lib/posts/data.ts`, `supabase/migrations/20260715120000_post_scheduling_lifecycle.sql`. Read the [shared build and release rules](README.md) and confirm these entry points on your integration branch.

## Build scope

Replace WF8d and the immediate publish handoff with one enqueue operation. Scope work by post version and platform. Claim due posts with scheduled time at or before now, retain per-platform outcomes, and derive the overall UI status. Establish the provider adapter contract with a fixture adapter.

## Security and reliability

Resolve account, workspace, post ownership and feature flags on the server. Bind jobs to approved content/media. Define cancellation or edit behavior when a worker already holds a claim.

## Acceptance tests

Test missed tick, immediate versus scheduled collision, edit/cancel during claim, two platforms with mixed outcomes and two workers. Confirm only the unfinished platform is eligible and unknown delivery goes to reconciliation.

## Codex handoff

Use Plan mode to trace the current caller, storage, failure paths and relevant tests. Identify any schema or permission change and the recovery path. Then build this file’s scope in one reviewable change. Run the relevant existing tests plus the regressions above. Report the files changed, commands and outcomes, rollback procedure, and any checks requiring access to a live system.
