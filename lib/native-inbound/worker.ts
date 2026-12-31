import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { classifyMessage } from "@/lib/ai/classify";
import { draftReply } from "@/lib/ai/draft";
import { AiNotConfiguredError } from "@/lib/ai/provider";
import { upsertConversationEmbedding } from "@/lib/embeddings/store";
import { decideAutoSend } from "@/lib/approval-policy";
import type { ScopedInboundChannel } from "@/lib/inbound-events";
import { classifyInboundDecision, manualInboundDecision } from "./classification";
import { normalizeInbound } from "./normalize";

type Claim = {
  id: string;
  token: string;
  stage: "intake" | "classify" | "draft";
  team_id: string;
  workspace_id: string | null;
  channel: ScopedInboundChannel;
  received_at: string;
  payload: Record<string, unknown> | null;
  conversation: { id: string; customer_name: string; message: string; channel: string } | null;
  profile_exists: boolean;
  classification: Record<string, unknown> | null;
  policy: {
    approval_mode: string | null;
    high_value_threshold: number | null;
    high_risk_score: number | null;
    estimated_value: number;
    risk_type: string;
    risk_score: number;
    confidence: number;
    latest_conversation: boolean;
  } | null;
};

const ai = { classify: classifyMessage, draft: draftReply };

async function processClaim(
  supabase: SupabaseClient,
  claim: Claim,
  signal: AbortSignal,
  providers: typeof ai,
) {
  const args = { p_id: claim.id, p_token: claim.token };
  if (claim.stage === "intake") {
    if (!claim.payload) throw new Error("payload_missing");
    const message = normalizeInbound(claim.channel, claim.payload, claim.received_at);
    const saved = await supabase.rpc("finish_native_intake", {
      ...args, p_message: message,
    }).abortSignal(signal);
    return { data: saved.data, error: saved.error, terminal: message === null };
  }
  if (!claim.conversation) throw new Error("conversation_missing");

  const context = {
    customerName: claim.conversation.customer_name,
    channel: claim.conversation.channel,
    teamId: claim.team_id,
    workspaceId: claim.workspace_id,
    supabase,
    strict: true,
    signal,
  };

  if (claim.stage === "classify") {
    let decision;
    if (!claim.profile_exists) {
      decision = manualInboundDecision("profile_missing");
    } else {
      try {
        const response = await providers.classify({ ...context, message: claim.conversation.message });
        decision = { ...classifyInboundDecision(response.classification), model: response.model };
      } catch (error) {
        if (!(error instanceof AiNotConfiguredError)) throw error;
        decision = manualInboundDecision("ai_not_configured");
      }
    }
    const saved = await supabase.rpc("finish_native_classification", {
      ...args, p_result: decision,
    }).abortSignal(signal);
    if (!saved.error && saved.data?.new_lead && !signal.aborted) {
      const { id, message, customer_name: customerName, channel } = claim.conversation;
      await upsertConversationEmbedding({
        supabase, teamId: claim.team_id, workspaceId: claim.workspace_id,
        sourceId: id, content: customerName ? `${customerName}: ${message}` : message,
        metadata: { source: claim.channel, channel }, signal,
      });
    }
    // finish_native_classification leaves a draft stage unless this is a terminal decision.
    const terminal = decision.action === "schedule_followup" || "manual_only" in decision;
    return { data: Boolean(saved.data), error: saved.error, terminal };
  }

  if (!claim.profile_exists) throw new Error("profile_missing");
  const { draft, model } = await providers.draft({
    ...context, originalMessage: claim.conversation.message, classification: claim.classification,
  });
  const text = draft.reply_text.trim();
  if (!text || text.length > 20_000) throw new Error("draft_invalid");
  const policy = claim.policy;
  const reason = draft.approval_required !== false || !policy?.latest_conversation
    ? "manual_review"
    : decideAutoSend({
      approvalMode: policy.approval_mode,
      estimatedValue: policy.estimated_value,
      riskType: policy.risk_type,
      riskScore: policy.risk_score,
      confidence: policy.confidence,
      highValueThreshold: policy.high_value_threshold,
      highRiskScore: policy.high_risk_score,
    }).reason;
  const saved = await supabase.rpc("finish_native_draft", {
    ...args, p_result: { text, model, decision: reason, approval_required: draft.approval_required },
    p_policy: policy,
  }).abortSignal(signal);
  return { data: saved.data, error: saved.error, terminal: true };
}

export async function runNativeInbound(
  supabase: SupabaseClient,
  channels: ScopedInboundChannel[],
  options: { eventId?: string; providers?: typeof ai } = {},
) {
  const result = { committed: 0, completed: 0, retried: 0, parked: 0, lost: 0 };
  const deadline = Date.now() + (options.eventId ? 1_500 : 45_000);
  const limit = options.eventId ? 1 : 12;
  for (let index = 0; index < limit && Date.now() < deadline; index += 1) {
    const remaining = Math.max(1, deadline - Date.now());
    const { data, error } = await supabase.rpc("claim_native_inbound", {
      p_channels: channels, p_event_id: options.eventId ?? null,
    }).abortSignal(AbortSignal.timeout(Math.min(3_000, remaining)));
    if (error) throw new Error("native_inbound_claim_failed");
    if (!data) break;
    if (data.parked) { result.parked += 1; continue; }

    const claim = data as Claim;
    try {
      const signal = AbortSignal.timeout(Math.max(1, Math.min(20_000, deadline - Date.now())));
      const finalized = await processClaim(supabase, claim, signal, options.providers ?? ai);
      if (finalized.error) throw new Error("native_stage_write_failed");
      if (finalized.data === true) {
        result.committed += 1;
        if (finalized.terminal) result.completed += 1;
      } else result.lost += 1;
    } catch (error) {
      const failure = error instanceof AiNotConfiguredError ? "ai_not_configured"
        : error instanceof Error && ["classification_invalid", "draft_invalid", "profile_missing"].includes(error.message)
          ? error.message : `${claim.stage}_failed`;
      const retry = await supabase.rpc("retry_native_inbound", {
        p_id: claim.id, p_token: claim.token, p_error: failure,
      }).abortSignal(AbortSignal.timeout(2_000));
      if (!retry.error && retry.data === true) result.retried += 1;
      else result.lost += 1;
    }
  }
  return result;
}

export async function wakeNativeIntake(supabase: SupabaseClient, channel: ScopedInboundChannel, id: string) {
  try {
    await runNativeInbound(supabase, [channel], { eventId: id });
  } catch {
    // The persisted event remains visible to the recovery schedule.
    console.warn("[native-inbound] immediate wake failed", { eventId: id });
  }
}
