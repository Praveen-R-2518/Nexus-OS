import "server-only";

import { importCutoff, normalizeHistory } from "@/lib/native-inbound/history";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchGmailMessage, gmailMessageToIntakePayload, listGmailMessageIds } from "./backfill";
import { getWorkspaceGmailCredential } from "./credentials";

const services = {
  credential: getWorkspaceGmailCredential,
  list: listGmailMessageIds,
  fetch: fetchGmailMessage,
  now: Date.now,
};

export async function runNativeGmailBackfill(supabase: SupabaseClient, deps = services) {
  const claim = await supabase.rpc("claim_native_gmail_import").abortSignal(AbortSignal.timeout(3_000));
  if (claim.error) throw new Error("import_claim_failed");
  if (!claim.data) return { claimed: false };
  const job = claim.data as {
    id: string; claim_token: string; workspace_id: string; team_id: string;
    credential_id: string | null; account_email: string | null;
    after_date: string; created_at: string; page_token: string | null;
    remaining: string[] | null; next_page_token: string | null;
  };
  const args = { p_job: job.id, p_token: job.claim_token };
  const deadline = deps.now() + 45_000;
  const signal = () => AbortSignal.timeout(Math.max(1, Math.min(8_000, deadline - deps.now())));
  let outcome = "credential_unavailable";
  let next = job.next_page_token;
  let fetched = 0;
  let recorded = 0;

  try {
    const resolved = job.credential_id && await deps.credential(supabase, job.workspace_id, {
      id: job.credential_id, signal: signal(),
    });
    if (resolved && !resolved.ok && resolved.error === "refresh_failed") throw new Error("import_retry");
    const account = resolved && resolved.credential;
    if (account && account.id === job.credential_id && account.teamId === job.team_id
      && account.emailAddress.toLowerCase() === job.account_email && account.workspaceId === job.workspace_id) {
      let remaining = job.remaining;
      if (remaining === null) {
        const page = await deps.list(account.accessToken, {
          afterDate: job.after_date, beforeDate: importCutoff(account, job.created_at), pageToken: job.page_token,
          maxResults: 10, signal: signal(),
        });
        if (page.nextPageToken && page.nextPageToken === job.page_token) throw new Error("gmail_invalid_page");
        const checkpoint = await supabase.rpc("checkpoint_native_gmail_import", {
          ...args, p_ids: page.messageIds, p_next: page.nextPageToken,
        }).abortSignal(signal());
        if (checkpoint.error || !checkpoint.data) throw new Error("import_retry");
        remaining = page.messageIds;
        next = page.nextPageToken;
      }

      outcome = "page_done";
      for (const id of remaining) {
        if (deps.now() >= deadline - 8_000) {
          outcome = "yielded";
          break;
        }
        const message = await deps.fetch(account.accessToken, id, fetch, { strict: true, signal: signal() });
        if (message && message.id !== id) throw new Error("import_retry");
        const payload = message ? gmailMessageToIntakePayload(message, account.emailAddress) : null;
        if (message && !payload) throw new Error("import_retry");
        if (payload) {
          payload.textPlain = payload.textPlain.slice(0, 20_000);
          if (Buffer.byteLength(JSON.stringify(payload)) > 256 * 1024) throw new Error("import_retry");
        }
        const saved = await supabase.rpc("record_native_gmail_import", {
          ...args, p_message: id, p_payload: payload, p_normalized: payload ? normalizeHistory(payload) : null,
        }).abortSignal(signal());
        if (saved.error) throw new Error("import_retry");
        if (!saved.data) throw new Error("credential_unavailable");
        fetched += 1;
        if (payload) recorded += 1;
      }
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    outcome = reason === "gmail_invalid_page" ? "invalid_page"
      : reason === "credential_unavailable" ? reason : "retry";
  }

  const done = await supabase.rpc("finish_native_gmail_import", {
    ...args, p_outcome: outcome,
  }).abortSignal(AbortSignal.timeout(3_000));
  if (done.error || !done.data) throw new Error("import_checkpoint_failed");
  return { claimed: true, fetched, recorded, outcome, completed: outcome === "page_done" && !next };
}
