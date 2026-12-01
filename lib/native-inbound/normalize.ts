import { parseGmail, parseEmail, parseFacebook, parseInstagram, parseWhatsapp } from "../../n8n_logic/multi_channel_normalizer";
import { evaluateNoiseFilter } from "../../n8n_logic/noise_filter";
import type { ScopedInboundChannel } from "@/lib/inbound-events";

const parsers = {
  gmail: parseGmail,
  email: parseEmail,
  facebook: parseFacebook,
  instagram: parseInstagram,
  whatsapp: parseWhatsapp,
};

export function normalizeInbound(
  channel: ScopedInboundChannel,
  payload: Record<string, unknown>,
  receivedAt: string,
) {
  // The persisted channel selects the parser. Sender fields cannot override channel or tenant.
  const item = parsers[channel](payload);
  const senderValue = String(item.customer_email_or_phone ?? "").trim();
  const sender = channel === "gmail" || channel === "email" ? senderValue.toLowerCase() : senderValue;
  const message = String(item.message ?? "").trim().slice(0, 20_000);

  if (!sender || sender.length > 320 || !message || !evaluateNoiseFilter(item).json.keep) return null;
  return {
    sender,
    message,
    name: String(item.customer_name ?? "").slice(0, 250),
    thread_id: item.external_thread_id ?? null,
    permalink: "external_permalink" in item ? item.external_permalink ?? null : null,
    received_at: Number.isFinite(Date.parse(item.received_at)) ? item.received_at : receivedAt,
  };
}
