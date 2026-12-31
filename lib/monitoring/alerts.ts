import { randomUUID } from "node:crypto";
import type { MonitoringDb } from "./db";
import type { AlertCondition } from "./evaluate";
import { redactMonitoringRecord } from "./redact";
import type { AlertSink } from "./sink";
import type { AlertNotification, AlertRecord } from "./types";

export async function reconcileAlerts(
  db: MonitoringDb,
  conditions: AlertCondition[],
  sink: AlertSink | null,
  now = new Date(),
  external = false,
) {
  // One short database transaction reserves both fingerprints and hourly quota.
  // Network calls never hold the database lock. A crashed batch expires in 90s.
  const token = randomUUID();
  const batch = await db.claimAlerts(conditions.map((condition) => ({
    ...condition, details: redactMonitoringRecord(condition.details),
  })), external, sink ? token : null, now.toISOString());
  const delivered: string[] = [];
  let notified = 0;
  let recovered = 0;
  if (sink && batch.length) {
    for (let i = 0; i < batch.length; i += 5) {
      await Promise.all(batch.slice(i, i + 5).map(async (alert) => {
        const kind = alert.status === "resolved" ? "recovery" : "alert";
        let ok = false;
        try {
          ok = await sink.send(toNotification(kind, alert, now));
        } catch {
          // Timeout or transport error. Leave the notification pending for the next tick.
        }
        if (!ok) return;
        delivered.push(alert.fingerprint);
        if (kind === "recovery") recovered++;
        else notified++;
      }));
    }
    await db.finishAlerts(token, delivered, now.toISOString());
  }
  return { notified, recovered, failed: batch.length - delivered.length };
}

function toNotification(kind: "alert" | "recovery", alert: AlertRecord, now: Date): AlertNotification {
  return {
    kind,
    fingerprint: alert.fingerprint,
    workflow_key: alert.workflow_key,
    alert_type: alert.alert_type,
    severity: alert.severity,
    summary: kind === "recovery" ? `${alert.summary} recovered` : alert.summary,
    details: redactMonitoringRecord(alert.details),
    fired_at: now.toISOString(),
  };
}
