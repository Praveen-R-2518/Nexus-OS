const SENSITIVE_KEY = /(token|secret|password|authorization|cookie|credential|payload|body|raw|signed|recipient|email|phone|caption|message|html|smtp|imap)/i;
const SENSITIVE_VALUE = /(bearer\s+[a-z0-9._-]+|https?:\/\/\S*(token|signature|sig|expires)=)/i;

export function redactMonitoringValue(value: unknown, depth = 0): unknown {
  if (value == null) return value;
  if (depth > 4) return "[redacted]";
  if (typeof value === "string") {
    if (SENSITIVE_VALUE.test(value) || value.length > 240) return "[redacted]";
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => redactMonitoringValue(item, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      out[key] = SENSITIVE_KEY.test(key) ? "[redacted]" : redactMonitoringValue(nested, depth + 1);
    }
    return out;
  }
  return "[redacted]";
}

export function redactMonitoringRecord(value: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const redacted = redactMonitoringValue(value ?? {});
  return redacted && typeof redacted === "object" && !Array.isArray(redacted)
    ? redacted as Record<string, unknown>
    : {};
}

export function safeErrorCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, 80);
  if (!trimmed) return null;
  if (SENSITIVE_VALUE.test(trimmed) || trimmed.includes("@")) return "redacted_error";
  return trimmed.replace(/[^a-zA-Z0-9_.:-]/g, "_");
}
