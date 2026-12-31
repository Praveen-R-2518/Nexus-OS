# 20 · Make failed and missing runs visible

**Start after** 01; extend across subsequent workers.

**Inspect first** `app/api/workflow-logs/route.ts`, `scripts/workflow_logs_route.test.ts`, `n8n_logic/exports/wf_error_alerts.json`. Read the [shared build and release rules](README.md) and confirm these entry points on your integration branch.

## Build scope

Replace the error-alert stub with job outcome metrics, oldest waiting job, exhausted jobs and last successful end-to-end run. Reuse existing host monitoring and agree thresholds from cadence and baseline. Provide an external heartbeat check for a stopped database or worker. Document who reviews unknown sends and how they are resolved.

## Security and reliability

Expose tenant-filtered status to authorized users and cross-team operational data only to operators. Redact body, credential, provider response and signed URL data. Rate-limit and deduplicate alerts.

## Acceptance tests

Use synthetic failures, a missed heartbeat, partial failures reported with HTTP 200 and two tenants. Confirm one actionable alert reaches a test sink and recovers when healthy. Flag external monitoring activation separately.

Implementation status: native heartbeats, queue snapshots, alerts, `/logs` health and fixture tests are in the repository. Hosted Cron, live alert delivery and production heartbeat observation are not activated. Follow [NATIVE-MONITORING-ROLLOUT.md](NATIVE-MONITORING-ROLLOUT.md).

## Codex handoff

Use Plan mode to trace the current caller, storage, failure paths and relevant tests. Identify any schema or permission change and the recovery path. Then build this file’s scope in one reviewable change. Run the relevant existing tests plus the regressions above. Report the files changed, commands and outcomes, rollback procedure, and any checks requiring access to a live system.
