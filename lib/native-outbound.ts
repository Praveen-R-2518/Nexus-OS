import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { autopilotSend, executeSendReply, type OutboundSender } from "@/lib/channel-sender";
import { getWorkspaceGmailCredential } from "@/lib/gmail/credentials";
import { findGmailSentMessage } from "@/lib/gmail/send";

type Job = {
  id: string;
  draft_id: string;
  team_id: string;
  workspace_id: string;
  conversation_id: string;
  claim_token: string;
  approval_actor: string | null;
  sender: OutboundSender;
  recipient: string;
};

const services = { send: executeSendReply, credential: getWorkspaceGmailCredential, find: findGmailSentMessage };
const rfcMessageId = (job: Job) => `${job.id}@outbound.nexus.local`;

export async function processNativeOutboundJob(supabase: SupabaseClient, job: Job, deps = services) {
  const args = { p_job: job.id, p_token: job.claim_token };
  let dispatchStarted = false;
  let outcome = "retry";
  let providerId: string | null = null;
  try {
    const response = await deps.send(supabase, {
      draftId: job.draft_id, teamId: job.team_id, workspaceId: job.workspace_id, conversationId: job.conversation_id,
    }, undefined, {
      account: job.sender,
      autopilot: job.approval_actor === null,
      messageId: rfcMessageId(job),
      signal: AbortSignal.timeout(20_000),
      async beforeDispatch(sender, recipient) {
        const started = await supabase.rpc("begin_native_outbound", {
          ...args, p_sender: sender, p_recipient: recipient,
        }).abortSignal(AbortSignal.timeout(3_000));
        if (started.error) throw new Error("dispatch_checkpoint_failed");
        dispatchStarted = started.data === true;
        return dispatchStarted;
      },
    });
    if (dispatchStarted) {
      if (response.body.success === true) {
        outcome = "sent";
        providerId = typeof response.body.messageId === "string" ? response.body.messageId : null;
      } else {
        outcome = response.body.delivery === "provider_rejected" ? "provider_rejected" : "delivery_unknown";
      }
    } else if (response.body.delivery === "approval_changed" || response.body.alreadySent === true) {
      outcome = "approval_changed";
    } else if (response.status < 500 || response.status === 501) {
      outcome = "pre_dispatch_failure";
    }
  } catch {
    if (dispatchStarted) outcome = "delivery_unknown";
  }
  const finish = await supabase.rpc("finish_native_outbound", {
    ...args, p_outcome: outcome, p_provider_id: providerId,
  }).abortSignal(AbortSignal.timeout(3_000));
  if (finish.error || !finish.data) throw new Error("outbound_checkpoint_failed");
  return outcome;
}

async function reconcile(supabase: SupabaseClient, job: Job, deps: typeof services) {
  let providerId: string | null = null;
  if (process.env.CHANNEL_SENDER_TRANSPORT !== "sandbox") {
    try {
      const signal = AbortSignal.timeout(8_000);
      const { credential } = await deps.credential(supabase, job.workspace_id, { id: job.sender.id, signal });
      if (credential?.id === job.sender.id && credential.workspaceId === job.workspace_id
        && credential.teamId === job.team_id && credential.emailAddress === job.sender.identity) {
        providerId = await deps.find(credential.accessToken, rfcMessageId(job), signal);
      }
    } catch {
      // Keep the job in review whenever evidence is unavailable.
    }
  }
  const finish = await supabase.rpc("finish_native_outbound", {
    p_job: job.id, p_token: job.claim_token, p_outcome: providerId ? "sent" : "reconciliation_pending", p_provider_id: providerId,
  }).abortSignal(AbortSignal.timeout(3_000));
  if (finish.error || !finish.data) throw new Error("reconciliation_checkpoint_failed");
  return Boolean(providerId);
}

export async function runNativeOutbound(supabase: SupabaseClient, deps = services) {
  const result = { outcome: "empty", reconciled: false };
  const pending = await supabase.rpc("claim_native_outbound").abortSignal(AbortSignal.timeout(3_000));
  if (pending.error) throw new Error("outbound_claim_failed");
  if (pending.data) {
    result.outcome = await processNativeOutboundJob(supabase, pending.data as Job, deps);
  }
  const unknown = await supabase.rpc("claim_native_outbound_reconciliation").abortSignal(AbortSignal.timeout(3_000));
  if (unknown.error) throw new Error("reconciliation_claim_failed");
  if (unknown.data) result.reconciled = await reconcile(supabase, unknown.data as Job, deps);
  return result;
}

export async function queueHeldAutopilot(supabase: SupabaseClient) {
  const { data, error } = await supabase.rpc("next_held_outbound_intent").abortSignal(AbortSignal.timeout(3_000));
  if (error) throw new Error("held_intent_lookup_failed");
  if (!data) return null;
  const decision = await autopilotSend(supabase, { draftId: data.draft_id, teamId: data.team_id });
  if (decision.status >= 500) throw new Error("held_intent_queue_failed");
  const settled = await supabase.rpc("settle_held_outbound_intent", {
    p_event: data.event_id, p_team: data.team_id, p_draft: data.draft_id,
    p_status: decision.body.queued ? "queued" : "review",
  }).abortSignal(AbortSignal.timeout(3_000));
  if (settled.error) throw new Error("held_intent_checkpoint_failed");
  return decision.body.queued ? "queued" : "review";
}
