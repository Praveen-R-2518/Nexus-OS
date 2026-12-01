import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Pure, dependency-free webhook parsing helpers — kept separate from route.ts so they can be
 * unit-tested without pulling in Next route plumbing or the Supabase client.
 */

export type WebhookPlatform = "whatsapp" | "instagram" | "facebook";

export interface ExtractedMessage {
  platform: WebhookPlatform;
  id: string;
}

/**
 * Constant-time verification of Meta's `X-Hub-Signature-256` header against the raw request body.
 * Behaviour is intentionally unchanged from the original webhook implementation.
 */
export function verifyMetaSignature(
  rawBody: string | Buffer,
  signatureHeader: string | null,
  appSecret: string,
): boolean {
  if (!signatureHeader?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const received = signatureHeader.slice("sha256=".length);
  if (expected.length !== received.length) return false;
  try {
    return timingSafeEqual(Buffer.from(expected), Buffer.from(received));
  } catch {
    return false;
  }
}

/**
 * Extract inbound message ids and their platform from a Meta webhook payload.
 *
 * - WhatsApp Cloud API: `entry[].changes[].value.messages[].id`  → platform `whatsapp`.
 * - Messenger / Instagram messaging: `entry[].messaging[].message.mid`. The owning platform is
 *   derived from the top-level `object`: `instagram` → `instagram`, otherwise `facebook` (page).
 *
 * Status/read receipts and other events with no message id yield nothing (caller ignores them).
 */
export function extractMessages(payload: unknown): ExtractedMessage[] {
  const out: ExtractedMessage[] = [];
  if (!payload || typeof payload !== "object") return out;
  const root = payload as Record<string, unknown>;

  const object = typeof root.object === "string" ? root.object : "";
  const messagingPlatform: WebhookPlatform =
    object === "instagram" ? "instagram" : "facebook";

  const entries = Array.isArray(root.entry) ? root.entry : [];

  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;

    const changes = Array.isArray(e.changes) ? e.changes : [];
    for (const change of changes) {
      if (!change || typeof change !== "object") continue;
      const value = (change as Record<string, unknown>).value;
      if (!value || typeof value !== "object") continue;
      const v = value as Record<string, unknown>;
      const messages = Array.isArray(v.messages) ? v.messages : [];
      for (const msg of messages) {
        if (msg && typeof msg === "object" && (msg as Record<string, unknown>).id) {
          out.push({ platform: "whatsapp", id: String((msg as Record<string, unknown>).id) });
        }
      }
    }

    const messaging = Array.isArray(e.messaging) ? e.messaging : [];
    for (const evt of messaging) {
      if (!evt || typeof evt !== "object") continue;
      const m = evt as Record<string, unknown>;
      const message = m.message;
      if (message && typeof message === "object" && (message as Record<string, unknown>).mid) {
        out.push({
          platform: messagingPlatform,
          id: String((message as Record<string, unknown>).mid),
        });
      }
    }
  }

  return out;
}

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : {};
}

function items(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function providerId(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

export function splitMetaEvents(payload: unknown) {
  const root = asObject(payload);
  const platform = root.object === "instagram" ? "instagram" : "facebook";
  const result: Array<ExtractedMessage & { accountId: string; payload: JsonObject }> = [];
  for (const entry of items(root.entry)) {
    const e = asObject(entry);
    for (const change of items(e.changes)) {
      const c = asObject(change);
      const value = asObject(c.value);
      for (const raw of items(value.messages)) {
        const message = asObject(raw);
        const id = providerId(message.id);
        if (!id) continue;
        const accountId = providerId(asObject(value.metadata).phone_number_id);
        result.push({
          id, accountId, platform: "whatsapp",
          payload: { object: root.object, entry: [{
            id: e.id, changes: [{ field: c.field, value: {
              metadata: value.metadata, messages: [message],
              contacts: items(value.contacts).filter((contact) => asObject(contact).wa_id === message.from),
            } }],
          }] },
        });
      }
    }

    for (const item of items(e.messaging)) {
      const event = asObject(item);
      const message = asObject(event.message);
      const id = providerId(message.mid);
      if (!id || message.is_echo === true) continue;
      const recipient = providerId(asObject(event.recipient).id);
      const entryAccount = providerId(e.id);
      result.push({
        id, platform, accountId: platform === "instagram" ? recipient || entryAccount : entryAccount || recipient,
        payload: { object: root.object, entry: [{ id: e.id, messaging: [event] }] },
      });
    }
  }
  return result;
}

export class MetaBodyTooLarge extends Error {}

export async function readRawMetaBody(request: Request, limit: number): Promise<Buffer> {
  if (Number(request.headers.get("content-length")) > limit) throw new MetaBodyTooLarge();
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return Buffer.concat(parts, size);
      size += value.length;
      if (size > limit) {
        void reader.cancel().catch(() => undefined);
        throw new MetaBodyTooLarge();
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}
