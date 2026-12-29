import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { GmailIntakePayload } from "@/lib/gmail/backfill";
import type { EmailIntakePayload } from "@/lib/mailbox/imap";
import { normalizeInbound } from "./normalize";

type Mail = GmailIntakePayload | EmailIntakePayload;
type Account = { id: string; teamId: string | null; workspaceId: string; connectedAt?: string | null };

// Mailbox scans deliberately overlap the connection boundary. Use the provider's
// delivery time, never a sender-controlled header or the time a retry ran.
export function predatesConnection(account: Account, deliveredAt: string | undefined) {
  if (!account.connectedAt || !deliveredAt) return true;
  const connected = Date.parse(account.connectedAt);
  const delivered = Date.parse(deliveredAt);
  return !Number.isFinite(connected) || !Number.isFinite(delivered) || delivered < connected;
}

// OAuth verification can precede job creation. Do not let a backfill win
// the race for mail that arrived between those two timestamps.
export function importCutoff(account: Account, createdAt: string) {
  return account.connectedAt && Date.parse(account.connectedAt) < Date.parse(createdAt)
    ? account.connectedAt : createdAt;
}

export function normalizeHistory(payload: Mail) {
  return normalizeInbound(payload.__source, { ...payload }, payload.date);
}

export async function archiveHistoricalEmail(
  db: SupabaseClient, account: Account, providerId: string, payload: Mail,
) {
  const { data, error } = await db.rpc("archive_historical_email", {
    p_account: account.id, p_team: account.teamId, p_workspace: account.workspaceId,
    p_channel: payload.__source, p_provider_id: providerId, p_payload: payload,
    p_normalized: normalizeHistory(payload),
  }).abortSignal(AbortSignal.timeout(5_000));
  if (error || typeof data !== "boolean") throw new Error("historical_email_archive_failed");
  return data;
}
