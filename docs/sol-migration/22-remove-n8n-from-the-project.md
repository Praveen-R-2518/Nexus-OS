# 22 · Remove n8n from the project

**Start after** 21 plus observed production handover and agreed rollback window.

**Inspect first** `package.json`, `.env.example`, `.github/workflows/`, `n8n_logic/`, `app/api/internal/n8n/`, `scripts/build_n8n_workflow_exports.js`, `README.md`. Read the [shared build and release rules](README.md) and confirm these entry points on your integration branch.

## Build scope

After observed handover, remove n8n runtime calls, old routes/auth helpers, export-generation CI and obsolete setup instructions. Retain any shared business logic via the native paths. Archive sanitized workflow definitions for recovery. Add a CI check against reintroducing runtime n8n dependencies. Separate repo cleanup from account cancellation.

## Security and reliability

Inventory consumers before revoking dedicated tokens, restrict historical archives, preserve audit records and applied migrations. Verify removed endpoints are inaccessible. External deletion, credential revocation and billing cancellation need owner authorization.

## Acceptance tests

From a clean checkout with no n8n settings run build and normal sandbox integration paths. Confirm the checked-in app, production schedules and CI work independently and the old instance records zero NexusOS activity over representative traffic and schedule cycles. Identify any shared subscription users before account retirement.

## Codex handoff

Use Plan mode to trace the current caller, storage, failure paths and relevant tests. Identify any schema or permission change and the recovery path. Then build this file’s scope in one reviewable change. Run the relevant existing tests plus the regressions above. Report the files changed, commands and outcomes, rollback procedure, and any checks requiring access to a live system.
