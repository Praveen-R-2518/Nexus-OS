import type { MonitoringDb } from "./db";
import { collectAlertConditions, evaluateAll } from "./evaluate";
import type { OperatorHealthSnapshot, TenantHealthSnapshot } from "./types";

export async function buildTenantSnapshot(db: MonitoringDb, teamId: string): Promise<TenantHealthSnapshot> {
  if (!teamId?.trim()) throw new Error("Team required");
  // Scheduler runs can span multiple teams. Derive the tenant view solely from
  // scoped business rows, never from platform heartbeats or alert summaries.
  const [queues, review, ai] = await Promise.all([
    db.queueSnapshots(teamId), db.reviewItems(teamId, 25), db.aiUsage(teamId),
  ]);
  const now = new Date();
  const workflows = evaluateAll([], queues, now, true);
  return {
    generated_at: now.toISOString(),
    workflows,
    review_items: review,
    firing_alerts: collectAlertConditions(workflows, now, null, true).map(alert => ({
      fingerprint: `${alert.alert_type}:${alert.workflow_key}:team`,
      workflow_key: alert.workflow_key,
      alert_type: alert.alert_type,
      severity: alert.severity,
      summary: alert.summary,
      last_fired_at: now.toISOString(),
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
