import type { MonitoringDb } from "./db";
import { evaluateAll } from "./evaluate";
import type { OperatorHealthSnapshot, TenantHealthSnapshot } from "./types";

export async function buildTenantSnapshot(db: MonitoringDb, teamId: string): Promise<TenantHealthSnapshot> {
  const heartbeats = await db.listHeartbeats();
  const queues = await db.queueSnapshots(teamId);
  const review = await db.reviewItems(teamId, 25);
  const alerts = await db.listAlerts();
  const ai = await db.aiUsage(teamId);
  const workflows = evaluateAll(heartbeats, queues, new Date());
  return {
    generated_at: new Date().toISOString(),
    workflows,
    review_items: review,
    firing_alerts: alerts
      .filter((alert) => alert.status === "firing" && (alert.team_id == null || alert.team_id === teamId))
      .map((alert) => ({
        fingerprint: alert.fingerprint,
        workflow_key: alert.workflow_key,
        alert_type: alert.alert_type,
        severity: alert.severity,
        summary: alert.summary,
        last_fired_at: alert.last_fired_at,
      })),
    ai_usage: ai,
  };
}

export async function buildOperatorSnapshot(db: MonitoringDb): Promise<OperatorHealthSnapshot> {
  const heartbeats = await db.listHeartbeats();
  const queues = await db.queueSnapshots(null);
  const review = await db.reviewItems(null, 50);
  const alerts = await db.listAlerts();
  const ai = await db.aiUsage(null);
  const tenants = await db.tenantsWithReview();
  const state = await db.getState();
  return {
    generated_at: new Date().toISOString(),
    workflows: evaluateAll(heartbeats, queues, new Date()),
    review_items: review,
    firing_alerts: alerts
      .filter((alert) => alert.status === "firing")
      .map((alert) => ({
        fingerprint: alert.fingerprint,
        workflow_key: alert.workflow_key,
        alert_type: alert.alert_type,
        severity: alert.severity,
        summary: alert.summary,
        last_fired_at: alert.last_fired_at,
      })),
    ai_usage: ai,
    tenants_with_review: tenants,
    external_heartbeat_ok: state.last_external_heartbeat_ok,
    last_evaluated_at: state.last_evaluated_at,
  };
}
