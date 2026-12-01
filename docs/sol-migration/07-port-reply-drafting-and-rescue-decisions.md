# 07 · Port reply drafting and rescue decisions

**Start after** 06.

**Inspect first** `n8n_logic/exports/wf3_revenue_rescue.json`, `lib/ai/draft.ts`, `lib/approval-policy.ts`, `app/api/internal/n8n/autopilot-send/route.ts`. Read the [shared build and release rules](README.md) and confirm these entry points on your integration branch.

## Build scope

Port WF3 into a worker. Use a stable source identity to persist one draft, lead update and follow-up decision. Route any permitted auto-send intent through the durable outbound path. Keep the native producer off until the sender in 13 is verified.

## Security and reliability

Recheck current team policy on the server. Model-generated content cannot approve or change delivery targets. Store actual draft version and source identifiers.

## Acceptance tests

Exercise manual approval, permitted auto-send intent, policy disabled and AI failure. Restart between draft generation and finalization. Verify one persisted draft and at most one authorized send intent.

## Codex handoff

Use Plan mode to trace the current caller, storage, failure paths and relevant tests. Identify any schema or permission change and the recovery path. Then build this file’s scope in one reviewable change. Run the relevant existing tests plus the regressions above. Report the files changed, commands and outcomes, rollback procedure, and any checks requiring access to a live system.
