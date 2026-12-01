# 19 · Verify creative workflows already run in the app

**Start after** 00.

**Inspect first** `lib/posts/ai.ts`, `app/api/posts/generate-image/route.ts`, `app/api/posts/edit-image/route.ts`, `app/api/posts/generate-captions/route.ts`. Read the [shared build and release rules](README.md) and confirm these entry points on your integration branch.

## Build scope

Verify WF8c and legacy WF8a parity across generate, edit, caption and image-based caption entry points with n8n unavailable. Change only an uncovered runtime dependency or concrete reliability defect.

## Security and reliability

Use authorized workspace assets. Validate uploads and bound request size, rate and provider spend. Deduplicate accidental resubmissions without blocking intentional regenerations.

## Acceptance tests

Mock AI for normal and duplicate requests, invalid media, wrong tenant, and storage failure after generation. Confirm usable saved results. Record model availability as a hosted check.

## Codex handoff

Use Plan mode to trace the current caller, storage, failure paths and relevant tests. Identify any schema or permission change and the recovery path. Then build this file’s scope in one reviewable change. Run the relevant existing tests plus the regressions above. Report the files changed, commands and outcomes, rollback procedure, and any checks requiring access to a live system.
