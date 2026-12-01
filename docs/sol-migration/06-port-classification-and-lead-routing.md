# 06 · Port classification and lead routing

**Start after** 05.

**Inspect first** `n8n_logic/exports/wf2_classification.json`, `lib/ai/classify.ts`, `app/api/internal/n8n/leads/route.ts`, `scripts/wf2_tenant_contract.test.ts`. Read the [shared build and release rules](README.md) and confirm these entry points on your integration branch.

## Build scope

Port the WF2 decision branches to the app. Record the accepted classification, lead update and next job or follow-up atomically. Preserve existing action meanings and AI usage accounting.

## Security and reliability

Validate model output against allowed actions and fields. Tenant, recipient, policy and permissions come from trusted records. Limit attempts and cost for malformed responses.

## Acceptance tests

Test each exported action, missing profile, invalid output, unavailable AI and duplicate delivery. After a committed classification a replay must reuse it. Check one lead/follow-up effect and isolation across teams.

## Codex handoff

Use Plan mode to trace the current caller, storage, failure paths and relevant tests. Identify any schema or permission change and the recovery path. Then build this file’s scope in one reviewable change. Run the relevant existing tests plus the regressions above. Report the files changed, commands and outcomes, rollback procedure, and any checks requiring access to a live system.
