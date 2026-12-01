# 18 · Port LinkedIn publishing

**Start after** 14.

**Inspect first** `n8n_logic/exports/wf8b_social_publish.json`, `lib/social/credentials.ts`, `lib/posts/publish-media.ts`, `app/api/internal/n8n/post-result/route.ts`. Read the [shared build and release rules](README.md) and confirm these entry points on your integration branch.

## Build scope

Implement only the LinkedIn adapter for WF8b under its existing feature switch. Match the existing author/account type and post formatting. Verify current provider API version, author permission and how the returned post identifier is recorded. Verify current official API docs during Plan mode. Keep a disabled provider disabled until a controlled account proves the integration.

## Security and reliability

Resolve the connected LinkedIn identity from the job tenant. Use least-privilege credentials and server-signed media access bound to the post. Restrict outbound requests to expected provider endpoints.

## Acceptance tests

Use a fake provider for expired credential, mismatched author, throttling and lost provider response. Verify logged metadata is redacted and other platforms are untouched. Record an ambiguous outcome for review unless the provider can prove safe retry.

## Codex handoff

Use Plan mode to trace the current caller, storage, failure paths and relevant tests. Identify any schema or permission change and the recovery path. Then build this file’s scope in one reviewable change. Run the relevant existing tests plus the regressions above. Report the files changed, commands and outcomes, rollback procedure, and any checks requiring access to a live system.
