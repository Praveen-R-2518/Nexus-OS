import { workflowEnabled } from "./catalog";
import type { MonitoringDb } from "./db";
import { collectAlertConditions, evaluateAll } from "./evaluate";
import { reconcileAlerts } from "./alerts";
import { configuredAlertSink, pingExternalHeartbeat, type AlertSink } from "./sink";

export async function runNativeMonitoring(
  db: MonitoringDb,
  options: { sink?: AlertSink | null; now?: Date; pingHeartbeat?: typeof pingExternalHeartbeat } = {},
) {
  const now = options.now ?? new Date();
  const alive = await db.ping();
  if (!alive) {
    return { success: false, error: "database_unavailable", evaluated: 0, notified: 0, recovered: 0 };
  }

  await db.recordRun({
    workflow_key: "native-monitoring",
    outcome: "success",
    useful: false,
    http_status: 200,
    duration_ms: 0,
    error_code: null,
    counts: {},
    enabled: workflowEnabled("native-monitoring"),
    cadence_seconds: 600,
  });

  const heartbeats = await db.listHeartbeats();
  const queues = await db.queueSnapshots(null);
  const health = evaluateAll(heartbeats, queues, now);
  const heartbeatOk = await (options.pingHeartbeat ?? pingExternalHeartbeat)();
  const conditions = collectAlertConditions(health, now, heartbeatOk);
  const sink = options.sink === undefined ? configuredAlertSink() : options.sink;
  const alerts = await reconcileAlerts(db, conditions, sink, now);
  const cleanup = await db.cleanup();

  await db.recordRun({
    workflow_key: "native-monitoring",
    outcome: "success",
    useful: alerts.notified + alerts.recovered > 0,
    http_status: 200,
    duration_ms: Math.max(0, Date.now() - now.getTime()),
    error_code: null,
    counts: { processed: health.length, completed: alerts.notified, failed: alerts.recovered },
    enabled: workflowEnabled("native-monitoring"),
    cadence_seconds: 600,
  });

  await db.updateState({
    last_evaluated_at: now.toISOString(),
    last_external_heartbeat_at: heartbeatOk == null ? null : now.toISOString(),
    last_external_heartbeat_ok: heartbeatOk,
  });

  return {
    success: true,
    evaluated: health.length,
    firing: conditions.length,
    notified: alerts.notified,
    recovered: alerts.recovered,
    runs_deleted: cleanup.runs_deleted,
    alerts_deleted: cleanup.alerts_deleted,
    external_heartbeat_ok: heartbeatOk,
    useful: alerts.notified + alerts.recovered,
  };
}
