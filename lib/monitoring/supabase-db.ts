import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { MonitoringDb, MonitoringState, RecordedRun } from "./db";
import type { AlertRecord, HeartbeatRow, NativeWorkflowKey, QueueSnapshot, ReviewItem, WorkflowCounts } from "./types";

function iso(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function createSupabaseMonitoringDb(supabase: SupabaseClient): MonitoringDb {
  return {
    async ping() {
      const { data, error } = await supabase.rpc("native_monitoring_ping");
      return !error && data === true;
    },
    async recordRun(run: RecordedRun) {
      const { error } = await supabase.rpc("record_native_workflow_run", {
        p_workflow_key: run.workflow_key,
        p_outcome: run.outcome,
        p_useful: run.useful,
        p_http_status: run.http_status,
        p_duration_ms: run.duration_ms,
        p_error_code: run.error_code,
        p_counts: run.counts,
        p_enabled: run.enabled,
        p_cadence_seconds: run.cadence_seconds,
      });
      if (error) throw error;
    },
    async listHeartbeats() {
      const { data, error } = await supabase.from("native_workflow_heartbeats").select("*");
      if (error) throw error;
      return (data ?? []).map((row) => ({
        workflow_key: row.workflow_key as NativeWorkflowKey,
        enabled: Boolean(row.enabled),
        cadence_seconds: Number(row.cadence_seconds),
        last_attempt_at: iso(row.last_attempt_at),
        last_success_at: iso(row.last_success_at),
        last_empty_at: iso(row.last_empty_at),
        last_outcome: row.last_outcome,
        last_http_status: row.last_http_status,
        consecutive_failures: Number(row.consecutive_failures ?? 0),
        last_error_code: row.last_error_code,
        last_counts: (row.last_counts as WorkflowCounts) ?? {},
        updated_at: iso(row.updated_at) ?? new Date().toISOString(),
      })) as HeartbeatRow[];
    },
    async queueSnapshots(teamId) {
      const { data, error } = await supabase.rpc("native_monitoring_queue_snapshots", {
        p_team_id: teamId ?? null,
      });
      if (error) throw error;
      return (Array.isArray(data) ? data : []) as QueueSnapshot[];
    },
    async reviewItems(teamId, limit) {
      const { data, error } = await supabase.rpc("native_monitoring_review_items", {
        p_team_id: teamId ?? null,
        p_limit: limit ?? 25,
      });
      if (error) throw error;
      return (Array.isArray(data) ? data : []) as ReviewItem[];
    },
    async listAlerts() {
      const { data, error } = await supabase.from("native_workflow_alerts").select("*");
      if (error) throw error;
      return (data ?? []).map((row) => ({
        fingerprint: row.fingerprint,
        workflow_key: row.workflow_key,
        team_id: row.team_id,
        alert_type: row.alert_type,
        status: row.status,
        severity: row.severity,
        summary: row.summary,
        details: row.details ?? {},
        first_fired_at: iso(row.first_fired_at) ?? new Date().toISOString(),
        last_fired_at: iso(row.last_fired_at) ?? new Date().toISOString(),
        last_notified_at: iso(row.last_notified_at),
        notify_count: Number(row.notify_count ?? 0),
        resolved_at: iso(row.resolved_at),
        cooldown_until: iso(row.cooldown_until),
      })) as AlertRecord[];
    },
    async upsertAlert(alert) {
      const { error } = await supabase.from("native_workflow_alerts").upsert(alert, { onConflict: "fingerprint" });
      if (error) throw error;
    },
    async getState() {
      const { data, error } = await supabase.from("native_monitoring_state").select("*").eq("id", true).maybeSingle();
      if (error) throw error;
      return {
        last_evaluated_at: iso(data?.last_evaluated_at),
        last_external_heartbeat_at: iso(data?.last_external_heartbeat_at),
        last_external_heartbeat_ok: data?.last_external_heartbeat_ok ?? null,
        last_alert_dispatch_at: iso(data?.last_alert_dispatch_at),
        notifications_hour_window_start: iso(data?.notifications_hour_window_start),
        notifications_hour_count: Number(data?.notifications_hour_count ?? 0),
      } satisfies MonitoringState;
    },
    async updateState(patch) {
      const current = await this.getState();
      const { error } = await supabase.from("native_monitoring_state").update({
        ...current,
        ...patch,
        updated_at: new Date().toISOString(),
      }).eq("id", true);
      if (error) throw error;
    },
    async cleanup() {
      const { data, error } = await supabase.rpc("cleanup_native_monitoring");
      if (error) throw error;
      const result = (data ?? {}) as { runs_deleted?: number; alerts_deleted?: number };
      return {
        runs_deleted: Number(result.runs_deleted ?? 0),
        alerts_deleted: Number(result.alerts_deleted ?? 0),
      };
    },
    async aiUsage(teamId) {
      let query = supabase
        .from("ai_usage")
        .select("input_tokens, output_tokens")
        .gte("created_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
      if (teamId) query = query.eq("team_id", teamId);
      const { data, error } = await query;
      if (error) throw error;
      return {
        calls: data?.length ?? 0,
        input_tokens: (data ?? []).reduce((sum, row) => sum + Number(row.input_tokens ?? 0), 0),
        output_tokens: (data ?? []).reduce((sum, row) => sum + Number(row.output_tokens ?? 0), 0),
      };
    },
    async tenantsWithReview() {
      const [outbound, inbound, people] = await Promise.all([
        supabase.from("outbound_jobs").select("team_id").eq("status", "needs_review"),
        supabase.from("scoped_inbound_events").select("team_id").eq("status", "failed"),
        supabase.from("background_jobs").select("team_id").eq("kind", "people.match").eq("status", "failed"),
      ]);
      if (outbound.error || inbound.error || people.error) {
        throw outbound.error ?? inbound.error ?? people.error;
      }
      const teams = new Set(
        [...(outbound.data ?? []), ...(inbound.data ?? []), ...(people.data ?? [])]
          .map((row) => row.team_id)
          .filter((teamId): teamId is string => typeof teamId === "string"),
      );
      return teams.size;
    },
  };
}
