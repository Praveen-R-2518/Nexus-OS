# 02 · Move the People matching timer

**Start after** 01.

**Inspect first** `app/api/internal/people/jobs/run/route.ts`, `lib/people/background-jobs.ts`, `scripts/people_match_worker.test.ts`. Read the [shared build and release rules](README.md) and confirm these entry points on your integration branch.

## Build scope

Adapt the WF4 schedule pattern for WF9. Reuse the current matching worker, queue and scoring behavior. Keep the 15-minute recovery interval, supply activation and pause steps, and bound each run.

## Security and reliability

Use a credential scoped to this job. Resolve workspace from the claimed job and constrain candidate reads and result writes to that workspace.

## Acceptance tests

Test concurrent ticks, an empty queue, a stale claim and a failed candidate. Verify one completed result per eligible job and rejection of a credential for another job.

## Codex handoff

Use Plan mode to trace the current caller, storage, failure paths and relevant tests. Identify any schema or permission change and the recovery path. Then build this file’s scope in one reviewable change. Run the relevant existing tests plus the regressions above. Report the files changed, commands and outcomes, rollback procedure, and any checks requiring access to a live system.
