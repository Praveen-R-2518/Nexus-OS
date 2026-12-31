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
    async recordRun(run: RecordedRun) {
      await sql.query(
        "select public.record_native_workflow_run($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9)",
        [run.workflow_key, run.outcome, run.useful, run.http_status, run.duration_ms, run.error_code,
          JSON.stringify(run.counts), run.enabled, run.cadence_seconds],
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
    async claimAlerts(conditions, external, token, now) {
      const { rows } = await sql.query(
        "select public.claim_monitoring_alerts($1::jsonb,$2,$3,$4) as batch",
        [JSON.stringify(conditions), external, token, now],
      );
      return rows[0].batch as AlertRecord[];
    },
    async finishAlerts(token, delivered, now) {
      await sql.query("select public.finish_monitoring_alerts($1,$2::text[],$3)", [token, delivered, now]);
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
      await sql.query(
        `update public.native_monitoring_state set last_evaluated_at = $1,
           last_external_heartbeat_at = case when $2 then $3 else last_external_heartbeat_at end,
           last_external_heartbeat_ok = case when $2 then $4 else last_external_heartbeat_ok end,
           updated_at = now() where id`,
        [patch.last_evaluated_at, "last_external_heartbeat_ok" in patch,
          patch.last_external_heartbeat_at, patch.last_external_heartbeat_ok],
      );
    },
    async cleanup() {
      const { rows } = await sql.query("select public.cleanup_native_monitoring() as result");
      const result = (rows[0]?.result ?? {}) as { runs_deleted?: number; alerts_deleted?: number };
      return { runs_deleted: Number(result.runs_deleted ?? 0), alerts_deleted: Number(result.alerts_deleted ?? 0) };
    },
    async aiUsage(teamId) {
      const { rows } = await sql.query("select public.native_monitoring_ai_usage($1) as usage", [teamId ?? null]);
      return rows[0].usage as { calls: number; input_tokens: number; output_tokens: number };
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
