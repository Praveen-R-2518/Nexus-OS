import type { AlertNotification } from "./types";
import { redactMonitoringRecord } from "./redact";

export type AlertSink = {
  send(notification: AlertNotification): Promise<boolean>;
};

const memorySink: AlertNotification[] = [];

export function memoryAlertSink(): AlertSink & { notifications: AlertNotification[] } {
  return {
    notifications: memorySink,
    async send(notification) {
      memorySink.push(notification);
      return true;
    },
  };
}

export function resetMemoryAlertSink(): void {
  memorySink.length = 0;
}

export function webhookAlertSink(url: string, fetchImpl: typeof fetch = fetch): AlertSink {
  return {
    async send(notification) {
      const response = await fetchImpl(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...notification,
          details: redactMonitoringRecord(notification.details),
        }),
        signal: AbortSignal.timeout(5_000),
      });
      return response.ok;
    },
  };
}

export function configuredAlertSink(): AlertSink | null {
  if (process.env.NATIVE_MONITORING_TEST_SINK === "memory") return memoryAlertSink();
  const url = process.env.NATIVE_MONITORING_ALERT_WEBHOOK_URL?.trim();
  if (!url) return null;
  if (!/^https:\/\//.test(url) && process.env.NATIVE_MONITORING_ALLOW_HTTP_SINK !== "true") return null;
  return webhookAlertSink(url);
}

export async function pingExternalHeartbeat(
  url = process.env.NATIVE_MONITORING_HEARTBEAT_URL?.trim(),
  fetchImpl: typeof fetch = fetch,
): Promise<boolean | null> {
  if (!url) return null;
  if (!/^https:\/\//.test(url) && process.env.NATIVE_MONITORING_ALLOW_HTTP_SINK !== "true") return false;
  try {
    const response = await fetchImpl(url, { method: "GET", signal: AbortSignal.timeout(5_000) });
    return response.ok;
  } catch {
    return false;
  }
}
