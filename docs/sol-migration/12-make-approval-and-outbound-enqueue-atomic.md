# 12 · Make approval and outbound enqueue atomic

**Start after** 00; coordinate with 07.

**Inspect first** `app/api/approval/route.ts`, `lib/outbound-jobs.ts`, `lib/approval-policy.ts`, `scripts/approval_route.test.ts`. Read the [shared build and release rules](README.md) and confirm these entry points on your integration branch.

## Build scope

Replace the Approval Trigger handoff with a single transaction recording the approved draft version and one outbound job. Preserve edit, reject, repeated approval and policy-gated autopilot semantics. Reuse existing jobs or reconcile them during rollout.

## Security and reliability

Authorize the actor, team, current draft version and permitted recipient server-side. Restrict the queue RPC to the calling role. Pin approved content so later edits cannot silently change a queued send.

## Acceptance tests

Test double click, concurrent approval and edit, rejection, stale version, wrong team and crash around commit. Verify one send intent for the approved version and zero provider calls in this step.

## Codex handoff

Use Plan mode to trace the current caller, storage, failure paths and relevant tests. Identify any schema or permission change and the recovery path. Then build this file’s scope in one reviewable change. Run the relevant existing tests plus the regressions above. Report the files changed, commands and outcomes, rollback procedure, and any checks requiring access to a live system.
