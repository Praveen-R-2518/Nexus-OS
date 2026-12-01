# 00 · Establish the baseline

**Start after** Start here.

**Inspect first** `docs/N8N_MIGRATION_PLAN.md`, `n8n_logic/exports/`, `docs/LAUNCH_ACTIVATION.md`, `git worktree list`. Read the [shared build and release rules](README.md) and confirm these entry points on your integration branch.

## Build scope

Read-only inventory. Match the deployed SHA, project ref and enabled triggers to their owners. Compare all 16 exports plus legacy WF8a and any live-only workflows. Record active callers, handoffs, timezone, rollback owner and evidence in one inventory. Mark inaccessible facts OPEN. Prepare one integration worktree containing these plans from the intended base.

## Security and reliability

Inspect names, schedules and references only. Omit secret values, headers, customer payloads and credential exports.

## Acceptance tests

Every export has a disposition. Verify which database and app host belong together. Unverified live facts block only their associated cutover.

## Codex handoff

Use Plan mode to trace the current caller, storage, failure paths and relevant tests. Identify any schema or permission change and the recovery path. Then build this file’s scope in one reviewable change. Run the relevant existing tests plus the regressions above. Report the files changed, commands and outcomes, rollback procedure, and any checks requiring access to a live system.
