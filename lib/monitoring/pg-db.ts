import { WORKFLOW_CATALOG } from "./catalog";
import type { MonitoringDb, MonitoringState, RecordedRun } from "./db";
import { queryQueueSnapshots, queryReviewItems, type SqlClient } from "./sql";
import type { AlertRecord, HeartbeatRow, NativeWorkflowKey, WorkflowCounts } from "./types";

function iso(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function createPgMonitoringDb(sql: SqlClient): MonitoringDb {
  return {
    async ping() {
      const { rows } = await sql.query("select 1 as ok");
      return rows[0]?.ok === 1 || rows[0]?.ok === "1";
    },
    async recordRun(run: RecordedRun) {
      await sql.query(
        `insert into public.native_workflow_runs
          (workflow_key, outcome, useful, http_status, duration_ms, error_code, counts)
         values ($1,$2,$3,$4,$5,$6,$7::jsonb)`,
        [run.workflow_key, run.outcome, run.useful, run.http_status, run.duration_ms, run.error_code, JSON.stringify(run.counts)],
      );
      const success = run.outcome === "success" || run.outcome === "empty";
      await sql.query(
        `insert into public.native_workflow_heartbeats as h
          (workflow_key, enabled, cadence_seconds, last_attempt_at, last_success_at, last_empty_at,
           last_outcome, last_http_status, consecutive_failures, last_error_code, last_counts, updated_at)
         values ($1,$2,$3, now(), case when $4 then now() else null end, case when $5 = 'empty' then now() else null end,
           $5, $6, case when $5 in ('failed','partial') then 1 else 0 end, $7, $8::jsonb, now())
         on conflict (workflow_key) do update set
           enabled = excluded.enabled,
           cadence_seconds = excluded.cadence_seconds,
           last_attempt_at = now(),
           last_success_at = case when $4 then now() else h.last_success_at end,
           last_empty_at = case when $5 = 'empty' then now() else h.last_empty_at end,
           last_outcome = excluded.last_outcome,
           last_http_status = excluded.last_http_status,
           consecutive_failures = case when $5 in ('failed','partial') then h.consecutive_failures + 1 else 0 end,
           last_error_code = excluded.last_error_code,
           last_counts = excluded.last_counts,
           updated_at = now()`,
        [
          run.workflow_key, run.enabled, run.cadence_seconds, success, run.outcome,
          run.http_status, run.error_code, JSON.stringify(run.counts),
        ],
      );
    },
    async listHeartbeats() {
      const { rows } = await sql.query("select * from public.native_workflow_heartbeats");
      return rows.map((row) => ({
        workflow_key: row.workflow_key as NativeWorkflowKey,
        enabled: Boolean(row.enabled),
        cadence_seconds: Number(row.cadence_seconds),
        last_attempt_at: iso(row.last_attempt_at),
        last_success_at: iso(row.last_success_at),
        last_empty_at: iso(row.last_empty_at),
        last_outcome: (row.last_outcome as HeartbeatRow["last_outcome"]) ?? null,
        last_http_status: row.last_http_status == null ? null : Number(row.last_http_status),
        consecutive_failures: Number(row.consecutive_failures ?? 0),
        last_error_code: (row.last_error_code as string | null) ?? null,
        last_counts: (row.last_counts as WorkflowCounts) ?? {},
        updated_at: iso(row.updated_at) ?? new Date().toISOString(),
      }));
    },
    queueSnapshots(teamId) {
      return queryQueueSnapshots(sql, teamId ?? null);
    },
    reviewItems(teamId, limit) {
      return queryReviewItems(sql, teamId ?? null, limit);
    },
    async listAlerts() {
      const { rows } = await sql.query("select * from public.native_workflow_alerts");
      return rows.map(rowToAlert);
    },
    async upsertAlert(alert: AlertRecord) {
      await sql.query(
        `insert into public.native_workflow_alerts
          (fingerprint, workflow_key, team_id, alert_type, status, severity, summary, details,
           first_fired_at, last_fired_at, last_notified_at, notify_count, resolved_at, cooldown_until)
         values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14)
         on conflict (fingerprint) do update set
           status = excluded.status,
           severity = excluded.severity,
           summary = excluded.summary,
           details = excluded.details,
           last_fired_at = excluded.last_fired_at,
           last_notified_at = excluded.last_notified_at,
           notify_count = excluded.notify_count,
           resolved_at = excluded.resolved_at,
           cooldown_until = excluded.cooldown_until`,
        [
          alert.fingerprint, alert.workflow_key, alert.team_id, alert.alert_type, alert.status,
          alert.severity, alert.summary, JSON.stringify(alert.details), alert.first_fired_at,
          alert.last_fired_at, alert.last_notified_at, alert.notify_count, alert.resolved_at, alert.cooldown_until,
        ],
      );
    },
    async getState() {
      const { rows } = await sql.query("select * from public.native_monitoring_state where id = true");
      const row = rows[0] ?? {};
      return {
        last_evaluated_at: iso(row.last_evaluated_at),
        last_external_heartbeat_at: iso(row.last_external_heartbeat_at),
        last_external_heartbeat_ok: row.last_external_heartbeat_ok == null ? null : Boolean(row.last_external_heartbeat_ok),
        last_alert_dispatch_at: iso(row.last_alert_dispatch_at),
        notifications_hour_window_start: iso(row.notifications_hour_window_start),
        notifications_hour_count: Number(row.notifications_hour_count ?? 0),
      } satisfies MonitoringState;
    },
    async updateState(patch) {
      const current = await this.getState();
      const next = { ...current, ...patch };
      await sql.query(
        `update public.native_monitoring_state set
           last_evaluated_at = $1, last_external_heartbeat_at = $2, last_external_heartbeat_ok = $3,
           last_alert_dispatch_at = $4, notifications_hour_window_start = $5, notifications_hour_count = $6,
           updated_at = now()
         where id = true`,
        [
          next.last_evaluated_at, next.last_external_heartbeat_at, next.last_external_heartbeat_ok,
          next.last_alert_dispatch_at, next.notifications_hour_window_start, next.notifications_hour_count,
        ],
      );
    },
    async cleanup() {
      const { rows } = await sql.query("select public.cleanup_native_monitoring() as result");
      const result = (rows[0]?.result ?? {}) as { runs_deleted?: number; alerts_deleted?: number };
      return { runs_deleted: Number(result.runs_deleted ?? 0), alerts_deleted: Number(result.alerts_deleted ?? 0) };
    },
    async aiUsage(teamId) {
      const { rows } = await sql.query(
        `select count(*)::int as calls,
                coalesce(sum(input_tokens),0)::int as input_tokens,
                coalesce(sum(output_tokens),0)::int as output_tokens
         from public.ai_usage
         where created_at > now() - interval '24 hours'
           ${teamId ? "and team_id = $1" : ""}`,
        teamId ? [teamId] : [],
      );
      return {
        calls: Number(rows[0]?.calls ?? 0),
        input_tokens: Number(rows[0]?.input_tokens ?? 0),
        output_tokens: Number(rows[0]?.output_tokens ?? 0),
      };
    },
    async tenantsWithReview() {
      const { rows } = await sql.query(`
        select count(distinct team_id)::int as n from (
          select team_id from public.outbound_jobs where status = 'needs_review'
          union
          select team_id from public.scoped_inbound_events where status = 'failed'
          union
          select team_id from public.background_jobs where kind = 'people.match' and status = 'failed'
        ) t where team_id is not null
      `);
      return Number(rows[0]?.n ?? 0);
    },
  };
}

function rowToAlert(row: Record<string, unknown>): AlertRecord {
  return {
    fingerprint: String(row.fingerprint),
    workflow_key: row.workflow_key as NativeWorkflowKey,
    team_id: (row.team_id as string | null) ?? null,
    alert_type: row.alert_type as AlertRecord["alert_type"],
    status: row.status as AlertRecord["status"],
    severity: row.severity as AlertRecord["severity"],
    summary: String(row.summary),
    details: (row.details as Record<string, unknown>) ?? {},
    first_fired_at: iso(row.first_fired_at) ?? new Date().toISOString(),
    last_fired_at: iso(row.last_fired_at) ?? new Date().toISOString(),
    last_notified_at: iso(row.last_notified_at),
    notify_count: Number(row.notify_count ?? 0),
    resolved_at: iso(row.resolved_at),
    cooldown_until: iso(row.cooldown_until),
  };
}

export function cadenceFor(key: NativeWorkflowKey): number {
  return WORKFLOW_CATALOG[key].cadenceSeconds;
}
