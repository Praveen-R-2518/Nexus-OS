# 05 · Port conversation intake

**Start after** 04.

**Inspect first** `n8n_logic/exports/wf0a_gmail_intake.json`, `n8n_logic/exports/wf1_message_intake.json`, `n8n_logic/fixtures/`, `app/api/internal/n8n/inbound-record/route.ts`. Read the [shared build and release rules](README.md) and confirm these entry points on your integration branch.

## Build scope

Port WF0a/WF1 normalization, noise filtering, append/create and lead-touch behavior into one app-owned processor of saved events. Record intake completion and the request for classification in the same transaction. Build behind the existing routing choice.

## Security and reliability

Treat sender fields and message bodies as data. Resolve all tenant joins from the persisted receiving account. Limit payload sizes and redact logs.

## Acceptance tests

Replay the saved Gmail, Facebook, Instagram and WhatsApp fixtures. Check duplicates, unknown tenant, noise, new conversation and append. Crash around commit and verify one conversation effect and one classification request.

## Codex handoff

Use Plan mode to trace the current caller, storage, failure paths and relevant tests. Identify any schema or permission change and the recovery path. Then build this file’s scope in one reviewable change. Run the relevant existing tests plus the regressions above. Report the files changed, commands and outcomes, rollback procedure, and any checks requiring access to a live system.
