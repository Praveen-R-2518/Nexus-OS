import "server-only";

import { archiveHistoricalEmail, predatesConnection } from "@/lib/native-inbound/history";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchGmailMessage, gmailMessageToIntakePayload, listGmailMessageIds } from "./backfill";
import { getWorkspaceGmailCredential } from "./credentials";
import { wakeNativeIntake } from "@/lib/native-inbound/worker";

type MailboxClaim = {
  credential_id: string;
  account_email: string;
  workspace_id: string;
  team_id: string;
  account_changed: boolean;
  claim_token: string;
  completed_through: string;
  scan_through: string;
  page_token: string | null;
  remaining: string[] | null;
};

const gmail = {
  credential: getWorkspaceGmailCredential,
  list: listGmailMessageIds,
  fetch: fetchGmailMessage,
  wake: wakeNativeIntake,
  now: Date.now,
};

const PAGE_SIZE = 15;
const MAX_PAYLOAD_BYTES = 256 * 1024;

export async function runNativeGmailSync(supabase: SupabaseClient, deps: typeof gmail = gmail) {
  const seen: string[] = [];
  const result = { mailboxes: 0, recorded: 0, errors: 0 };
  const deadline = deps.now() + 45_000;
  while (seen.length < 10 && deps.now() < deadline) {
    const claim = await supabase.rpc("claim_native_gmail_sync", { p_exclude: seen })
      .abortSignal(AbortSignal.timeout(3_000));
    if (claim.error) throw new Error("gmail_sync_claim_failed");
    if (!claim.data) break;
    const row = claim.data as MailboxClaim;
    seen.push(row.credential_id);
    result.mailboxes += 1;
    const args = { p_id: row.credential_id, p_token: row.claim_token };
    const signal = () => AbortSignal.timeout(Math.max(1, Math.min(8_000, deadline - deps.now())));
    let outcome = "yielded";

    try {
      if (row.account_changed) throw new Error("account_changed");
      const credential = await deps.credential(supabase, row.workspace_id, {
        id: row.credential_id, signal: signal(),
      });
      if (!credential.ok || !credential.credential) throw new Error("credential_unavailable");
      const account = credential.credential;
      if (account.id !== row.credential_id || account.teamId !== row.team_id
        || account.workspaceId !== row.workspace_id || account.emailAddress !== row.account_email) {
        throw new Error("account_changed");
      }

      let remaining = row.remaining;
      if (remaining === null) {
        const page = await deps.list(account.accessToken, {
          afterDate: row.completed_through, beforeDate: row.scan_through,
          pageToken: row.page_token, maxResults: PAGE_SIZE, signal: signal(),
        });
        if (page.nextPageToken && page.nextPageToken === row.page_token) throw new Error("gmail_invalid_page");
        const checkpoint = await supabase.rpc("checkpoint_native_gmail_page", {
          ...args, p_ids: page.messageIds, p_next: page.nextPageToken,
        }).abortSignal(signal());
        if (checkpoint.error || checkpoint.data !== true) throw new Error("checkpoint_failed");
        remaining = page.messageIds;
      }

      let firstEvent: string | undefined;
      for (const id of remaining) {
        if (deadline - deps.now() < 1_000) break;
        const message = await deps.fetch(account.accessToken, id, fetch, { signal: signal(), strict: true });
        if (message && message.id !== id) throw new Error("message_id_mismatch");
        const payload = message ? gmailMessageToIntakePayload(message, account.emailAddress) : null;
        if (message && !payload) throw new Error("message_invalid");
        if (payload) {
          payload.textPlain = payload.textPlain.slice(0, 20_000);
          if (Buffer.byteLength(JSON.stringify(payload), "utf8") > MAX_PAYLOAD_BYTES) throw new Error("message_too_large");
        }
        const historical = payload && predatesConnection(account, message?.internalDate ? payload.date : undefined);
        if (historical) await archiveHistoricalEmail(supabase, account, id, payload);
        // A retry after an interrupted checkpoint reuses the terminal archive row.
        const written = await supabase.rpc("record_native_gmail_message", {
          ...args, p_message_id: id, p_payload: historical ? null : payload,
        }).abortSignal(signal());
        if (written.error || !written.data) throw new Error("message_record_failed");
        if (written.data.event_id) {
          result.recorded += 1;
          firstEvent ??= written.data.event_id;
        }
        remaining = remaining.slice(1);
      }
      if (remaining.length === 0) outcome = "page_done";
      if (firstEvent && deadline - deps.now() > 2_000) await deps.wake(supabase, "gmail", firstEvent);
    } catch (error) {
      result.errors += 1;
      const reason = error instanceof Error ? error.message : "";
      outcome = reason === "gmail_invalid_page" ? "invalid_page"
        : reason === "gmail_rate_limited" ? "rate_limited"
        : reason === "account_changed" ? "account_changed"
        : reason === "credential_unavailable" ? "credential_unavailable" : "sync_failed";
    }

    const release = await supabase.rpc("release_native_gmail_sync", {
      ...args, p_outcome: outcome,
    }).abortSignal(AbortSignal.timeout(3_000));
    if (release.error || release.data !== true) result.errors += 1;
  }
  return result;
}
