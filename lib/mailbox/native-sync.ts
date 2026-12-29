import "server-only";

import { archiveHistoricalEmail, predatesConnection } from "@/lib/native-inbound/history";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getWorkspaceMailboxCredential } from "./credentials";
import { fetchNativeMailboxPage, mailboxMessageToIntakePayload } from "./imap";

const services = { credential: getWorkspaceMailboxCredential, page: fetchNativeMailboxPage, now: Date.now };

export async function runNativeMailboxSync(supabase: SupabaseClient, deps = services) {
  const ids: string[] = [];
  const result = { mailboxes: 0, recorded: 0, errors: 0 };
  const deadline = deps.now() + 45_000;

  while (ids.length < 5 && deps.now() + 5_000 < deadline) {
    const claim = await supabase.rpc("claim_native_mailbox_sync", { p_exclude: ids })
      .abortSignal(AbortSignal.timeout(3_000));
    if (claim.error) throw new Error("mailbox_claim_failed");
    if (!claim.data) break;
    const job = claim.data as {
      credential_id: string; claim_token: string; workspace_id: string; team_id: string; account_changed: boolean;
      uid_validity: string | null; last_uid: number; recovery_since: string | null;
    };
    ids.push(job.credential_id);
    result.mailboxes += 1;
    let validity: string | null = null;
    let lastUid = 0;
    let recoverySince: string | null = null;
    const events: Array<{ id: string; payload: ReturnType<typeof mailboxMessageToIntakePayload> }> = [];
    let failure: string | null = null;

    try {
      if (job.account_changed) throw new Error("account_changed");
      const { credential } = await deps.credential(supabase, job.workspace_id, job.credential_id);
      if (!credential?.imap || credential.teamId !== job.team_id || credential.id !== job.credential_id
        || credential.workspaceId !== job.workspace_id) throw new Error("credential_unavailable");
      const page = await deps.page(credential.imap, {
        validity: job.uid_validity, lastUid: job.last_uid, recoverySince: job.recovery_since,
        now: deps.now(), signal: AbortSignal.timeout(Math.max(1, Math.min(20_000, deadline - deps.now() - 3_000))),
      });
      validity = page.validity;
      lastUid = page.lastUid;
      recoverySince = page.recoverySince;
      for (const message of page.messages) {
        const payload = mailboxMessageToIntakePayload(message, credential.emailAddress);
        if (!payload) throw new Error("invalid_message");
        payload.textPlain = payload.textPlain.slice(0, 20_000);
        if (Buffer.byteLength(JSON.stringify(payload)) > 256 * 1024) throw new Error("message_too_large");
        const id = payload.headers["message-id"].length > 256
          ? `uid:${page.validity}:${message.uid}` : payload.headers["message-id"];
        if (predatesConnection(credential, message.deliveredAt)) {
          await archiveHistoricalEmail(supabase, credential, id, payload);
        } else {
          events.push({ id, payload });
        }
      }
    } catch (error) {
      failure = error instanceof Error && ["credential_unavailable", "account_changed", "destination_denied"].includes(error.message)
        ? error.message : "sync_failed";
    }

    const complete = await supabase.rpc("complete_native_mailbox_page", {
      p_id: job.credential_id, p_token: job.claim_token, p_validity: validity,
      p_last_uid: lastUid, p_recovery_since: recoverySince, p_events: events, p_error: failure,
    }).abortSignal(AbortSignal.timeout(3_000));
    if (complete.error || !complete.data || failure) result.errors += 1;
    else result.recorded += events.length;
  }
  return result;
}
