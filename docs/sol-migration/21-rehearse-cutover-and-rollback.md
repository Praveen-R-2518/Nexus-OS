# 21 · Rehearse cutover and rollback

**Start after** All applicable workflow plans and 20.

**Inspect first** `docs/N8N_MIGRATION_PLAN.md`, `docs/LAUNCH_ACTIVATION.md`, `scripts/send_e2e.integration.ts`, `package.json`. Read the [shared build and release rules](README.md) and confirm these entry points on your integration branch.

## Build scope

On isolated staging with n8n egress blocked, exercise normal app entry points across intake, AI, approval, delivery, reports, People and enabled publishing. Record old/new workflow ownership, in-flight IDs, verification signal and rollback action for each switch. Reconcile late provider outcomes before transferring ownership back.

## Security and reliability

Use sandbox channels, isolated tenants and mock AI. Smoke-test authorized provider accounts only when separately approved. Check old credentials cannot call new protected routes and preview cannot dispatch production work.

## Acceptance tests

Run the relevant integration suites plus npm run test:gate and npm run test:send-e2e. Rehearse a mid-switch restart and a rollback with pending jobs. Record actual results, backlog recovery and at least one due/empty case as appropriate. Track each hosted verification explicitly.

## Rehearsal record

See the [Task 21 runbook and verification record](TASK-21-REHEARSAL.md) for the local send rehearsal, ownership matrix and hosted observation checklist.

## Codex handoff

Use Plan mode to trace the current caller, storage, failure paths and relevant tests. Identify any schema or permission change and the recovery path. Then build this file’s scope in one reviewable change. Run the relevant existing tests plus the regressions above. Report the files changed, commands and outcomes, rollback procedure, and any checks requiring access to a live system.
