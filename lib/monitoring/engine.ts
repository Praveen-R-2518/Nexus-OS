import { WORKFLOW_CATALOG, workflowEnabled } from "./catalog";
import type { MonitoringDb } from "./db";
import { collectAlertConditions, evaluateAll } from "./evaluate";
import { reconcileAlerts } from "./alerts";
import { configuredAlertSink, pingExternalHeartbeat, type AlertSink } from "./sink";

export async function runNativeMonitoring(
  db: MonitoringDb,
  options: { sink?: AlertSink | null; now?: Date; pingHeartbeat?: typeof pingExternalHeartbeat } = {},
) {
  const started = Date.now();
  const now = options.now ?? new Date(started);
  const run = {
    workflow_key: "native-monitoring" as const,
    enabled: workflowEnabled("native-monitoring"),
    cadence_seconds: WORKFLOW_CATALOG["native-monitoring"].cadenceSeconds,
  };
  let result;
  try {
    const [heartbeats, queues] = await Promise.all([db.listHeartbeats(), db.queueSnapshots(null)]);
    // The independent checker observes a missing evaluator. Do not alert on our own first tick.
    const health = evaluateAll(heartbeats, queues, now).filter(w => w.workflow_key !== run.workflow_key);
    const conditions = collectAlertConditions(health, now, null);
    const sink = options.sink === undefined ? configuredAlertSink() : options.sink;
    const alerts = await reconcileAlerts(db, conditions, sink, now);
    const cleanup = await db.cleanup();
    const heartbeatOk = alerts.failed ? null : await (options.pingHeartbeat ?? pingExternalHeartbeat)();
    // A skipped ping cannot resolve a prior heartbeat incident.
    const external = heartbeatOk == null ? { notified: 0, recovered: 0, failed: 0 }
      : await reconcileAlerts(db, collectAlertConditions([], now, heartbeatOk), sink, now, true);
    const notified = alerts.notified + external.notified;
    const recovered = alerts.recovered + external.recovered;
    const failed = alerts.failed + external.failed;
    await db.updateState({
      last_evaluated_at: now.toISOString(),
      ...(alerts.failed ? {} : {
        last_external_heartbeat_at: heartbeatOk == null ? null : now.toISOString(),
        last_external_heartbeat_ok: heartbeatOk,
      }),
    });
    result = {
      success: !failed && heartbeatOk !== false,
      evaluated: health.length,
      firing: conditions.length + Number(heartbeatOk === false),
      notified, recovered, failed,
      ...cleanup,
      external_heartbeat_ok: heartbeatOk,
      useful: notified + recovered,
    };
  } catch (error) {
    await db.recordRun({
      ...run, outcome: "failed", useful: false, http_status: 502, duration_ms: Date.now() - started,
      error_code: "evaluation_failed", counts: { failed: 1 },
    }).catch(() => undefined);
    throw error;
  }
  await db.recordRun({
    ...run, outcome: result.success ? "success" : "partial", useful: result.useful > 0,
    http_status: result.success ? 200 : 502, duration_ms: Date.now() - started,
    error_code: result.failed ? "notification_failed" : result.success ? null : "heartbeat_failed",
    counts: { processed: result.evaluated, completed: result.useful, failed: result.failed },
  });
  return result;
}
