import { ALERT_COOLDOWN_MS, ALERT_HOURLY_LIMIT } from "./catalog";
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
): Promise<{ notified: number; recovered: number }> {
  const existing = await db.listAlerts();
  const byFingerprint = new Map(existing.map((alert) => [alert.fingerprint, alert]));
  const active = new Set(conditions.map((condition) => condition.fingerprint));
  const state = await db.getState();
  let windowStart = state.notifications_hour_window_start ? Date.parse(state.notifications_hour_window_start) : now.getTime();
  let hourCount = state.notifications_hour_count;
  if (now.getTime() - windowStart >= 60 * 60 * 1000) {
    windowStart = now.getTime();
    hourCount = 0;
  }

  let notified = 0;
  let recovered = 0;

  for (const condition of conditions) {
    const previous = byFingerprint.get(condition.fingerprint);
    const firing: AlertRecord = {
      fingerprint: condition.fingerprint,
      workflow_key: condition.workflow_key,
      team_id: condition.team_id,
      alert_type: condition.alert_type,
      status: "firing",
      severity: condition.severity,
      summary: condition.summary,
      details: redactMonitoringRecord(condition.details),
      first_fired_at: previous?.status === "firing" ? previous.first_fired_at : now.toISOString(),
      last_fired_at: now.toISOString(),
      last_notified_at: previous?.last_notified_at ?? null,
      notify_count: previous?.notify_count ?? 0,
      resolved_at: null,
      cooldown_until: previous?.cooldown_until ?? null,
    };

    const cooldownActive = firing.cooldown_until ? Date.parse(firing.cooldown_until) > now.getTime() : false;
    const shouldNotify = sink && !cooldownActive && hourCount < ALERT_HOURLY_LIMIT
      && (previous?.status !== "firing" || !previous.last_notified_at || Date.parse(previous.last_notified_at) + ALERT_COOLDOWN_MS <= now.getTime());

    if (shouldNotify && sink) {
      const delivered = await sink.send(toNotification("alert", firing, now));
      if (delivered) {
        firing.last_notified_at = now.toISOString();
        firing.notify_count += 1;
        firing.cooldown_until = new Date(now.getTime() + ALERT_COOLDOWN_MS).toISOString();
        hourCount += 1;
        notified += 1;
      }
    }
    await db.upsertAlert(firing);
  }

  for (const previous of existing) {
    if (previous.status !== "firing" || active.has(previous.fingerprint)) continue;
    const resolved: AlertRecord = {
      ...previous,
      status: "resolved",
      resolved_at: now.toISOString(),
      last_fired_at: previous.last_fired_at,
    };
    if (sink && previous.last_notified_at && hourCount < ALERT_HOURLY_LIMIT) {
      const delivered = await sink.send(toNotification("recovery", resolved, now));
      if (delivered) {
        resolved.last_notified_at = now.toISOString();
        resolved.notify_count += 1;
        hourCount += 1;
        recovered += 1;
      }
    }
    await db.upsertAlert(resolved);
  }

  await db.updateState({
    last_alert_dispatch_at: now.toISOString(),
    notifications_hour_window_start: new Date(windowStart).toISOString(),
    notifications_hour_count: hourCount,
  });

  return { notified, recovered };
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
