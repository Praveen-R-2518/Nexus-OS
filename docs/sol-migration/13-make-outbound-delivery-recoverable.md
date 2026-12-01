# 13 · Make outbound delivery recoverable

**Start after** 12.

**Inspect first** `n8n_logic/exports/wf0g_outbound_drain.json`, `lib/outbound-jobs.ts`, `lib/channel-sender.ts`, `lib/gmail/send.ts`, `lib/mailbox/smtp-send.ts`, `lib/meta/send.ts`. Read the [shared build and release rules](README.md) and confirm these entry points on your integration branch.

## Build scope

Replace WF0g and the immediate approval sender with one worker reusing existing transports. Persist a dispatch attempt before contacting the provider. Save provider IDs. Reconcile unknown delivery where supported; otherwise expose a review state. Reclaiming a stale job after dispatch must enter reconciliation. Keep new and old senders mutually exclusive.

## Security and reliability

Revalidate job ownership, approved version, provider account and channel policy at dispatch. Constrain retries and keep tokens, message bodies and recipients out of operational logs.

## Acceptance tests

In sandbox test a confirmed rejection, failure before dispatch, acceptance followed by timeout, crash before recording success, and overlapping workers. Count provider calls. An ambiguous outcome must never cause an automatic second send without evidence it is safe.

## Codex handoff

Use Plan mode to trace the current caller, storage, failure paths and relevant tests. Identify any schema or permission change and the recovery path. Then build this file’s scope in one reviewable change. Run the relevant existing tests plus the regressions above. Report the files changed, commands and outcomes, rollback procedure, and any checks requiring access to a live system.
