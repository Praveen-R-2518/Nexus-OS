import "server-only";

import type { ScopedInboundChannel } from "@/lib/inbound-events";

export function nativeInboundChannels(): ScopedInboundChannel[] {
  const channels: ScopedInboundChannel[] = [];
  if (process.env.NATIVE_META_INTAKE === "true") {
    channels.push("facebook", "instagram", "whatsapp");
  }
  if (process.env.NATIVE_GMAIL_INTAKE === "true") channels.push("gmail");
  if (process.env.NATIVE_IMAP_INTAKE === "true") channels.push("email");
  return channels;
}
