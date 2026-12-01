# 03 · Move the daily report timer

**Start after** 01.

**Inspect first** `lib/reports/daily-buyback.ts`, `app/api/internal/n8n/daily-report/route.ts`, `scripts/daily_report_route.test.ts`. Read the [shared build and release rules](README.md) and confirm these entry points on your integration branch.

## Build scope

Move WF5 to 08:00 Asia/Colombo. Keep the manual entry point and existing team/date upsert. Compute the intended local report date explicitly. Add bounded catch-up for missing eligible dates after downtime.

## Security and reliability

Authorize manual runs for the signed-in team. Scope scheduled access separately. Bound catch-up dates, teams and AI calls per tick.

## Acceptance tests

Test local midnight, a missed day, repeated ticks, manual and automatic overlap, and partial failure across two teams. Check actual report contents and one row per team/date.

## Codex handoff

Use Plan mode to trace the current caller, storage, failure paths and relevant tests. Identify any schema or permission change and the recovery path. Then build this file’s scope in one reviewable change. Run the relevant existing tests plus the regressions above. Report the files changed, commands and outcomes, rollback procedure, and any checks requiring access to a live system.
