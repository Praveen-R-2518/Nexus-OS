# 04 · Fix inbound message identity and durable claims

**Start after** 00.

**Inspect first** `lib/inbound-events.ts`, `supabase/migrations/20260620120000_inbound_events_idempotency.sql`, `scripts/inbound_events_idempotency.test.ts`. Read the [shared build and release rules](README.md) and confirm these entry points on your integration branch.

## Build scope

Define the identity of an event using the verified tenant, receiving account, channel and stable provider ID. Audit the existing platform/message unique index and all conflict lookups before changing them. Introduce compatible claims, lease expiry and guarded completion for an inbound processing stage. Give unresolved historical rows a reconciliation path.

## Security and reliability

Derive the receiving account from server-owned routing. Apply RLS and worker-only writes. Scope each lookup even when using a service credential.

## Acceptance tests

With real database constraints, deliver the same event twice to one account and to two different accounts. Verify one event per account, compatibility with existing rows, and rejection of a stale worker completing another claim. Test mixed-version rollout before retiring the old index.

## Codex handoff

Use Plan mode to trace the current caller, storage, failure paths and relevant tests. Identify any schema or permission change and the recovery path. Then build this file’s scope in one reviewable change. Run the relevant existing tests plus the regressions above. Report the files changed, commands and outcomes, rollback procedure, and any checks requiring access to a live system.
