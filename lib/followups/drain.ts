import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { draftReply } from "@/lib/ai/draft";
import { AiNotConfiguredError } from "@/lib/ai/provider";

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 25;
const MIN_CLAIM_BUDGET_MS = 10_000;
const FINALIZE_RESERVE_MS = 5_000;
const AI_TIMEOUT_MS = 20_000;

type Claim = {
  id: string;
  team_id: string;
  claim_token: string;
  context: {
    version: string;
    workspace_id: string | null;
    customer_name: string | null;
    intent: string | null;
    original_message: string | null;
  } | null;
};

type DrainCounts = {
  claimed: number;
  processed: number;
  failed: number;
  skipped: number;
};

function clampLimit(raw: unknown): number {
  const limit = Number(raw);
  if (!Number.isFinite(limit)) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.max(1, Math.floor(limit)));
}

function until(deadline: number): AbortSignal {
  return AbortSignal.timeout(Math.max(0, deadline - Date.now()));
}

async function processClaim(
  supabase: SupabaseClient,
  claim: Claim,
  deadline: number,
): Promise<"processed" | "failed" | "skipped"> {
  const args = { p_followup_id: claim.id, p_claim_token: claim.claim_token };
  const context = claim.context;
  let failure = "Follow-up tenant references do not match";

  if (context) {
    const aiDeadline = Math.min(Date.now() + AI_TIMEOUT_MS, deadline - FINALIZE_RESERVE_MS);
    const aiSignal = until(aiDeadline);

    try {
      failure = "Reply provider failed";
      if (Date.now() >= aiDeadline) throw new Error("Reply draft deadline reached");

      const { draft } = await draftReply({
        customerName: context.customer_name ?? undefined,
        originalMessage:
          context.original_message ||
          "This is a follow-up on an unanswered inquiry. Please draft a short, polite check-in.",
        classification: { intent_type: context.intent ?? "other", follow_up: true },
        teamId: claim.team_id,
        workspaceId: context.workspace_id,
        supabase,
        signal: aiSignal,
      });

      const draftText = draft.reply_text.trim();
      if (!draftText) throw new Error("Empty reply draft");

      failure = "Could not finalize the follow-up draft";
      const { data, error } = await supabase.rpc("finalize_followup_draft", {
        ...args,
        p_context_version: context.version,
        p_draft_text: draftText,
      }).abortSignal(until(deadline));
      if (error) throw error;
      return data === true ? "processed" : "skipped";
    } catch (error) {
      if (error instanceof AiNotConfiguredError) failure = "Reply provider is not configured";
      else if (failure === "Reply provider failed" && (aiSignal.aborted || Date.now() >= aiDeadline)) {
        failure = "Reply draft deadline reached";
      }
    }
  }

  // A timed-out finalize may already have committed. Retry is token-fenced,
  // so it can only release a row still owned by this request.
  try {
    const { data, error } = await supabase.rpc("retry_followup_draft", {
      ...args,
      p_error: failure,
    }).abortSignal(until(deadline));
    if (error) throw error;
    return data === true ? "failed" : "skipped";
  } catch {
    console.error("[followups drain] could not release claim", claim.id);
    return "failed";
  }
}

export async function drainDueFollowups(
  supabase: SupabaseClient,
  { limit, deadline }: { limit?: unknown; deadline: number },
): Promise<{ counts: DrainCounts; queueUnavailable: boolean }> {
  const cap = clampLimit(limit);
  const counts: DrainCounts = { claimed: 0, processed: 0, failed: 0, skipped: 0 };

  while (counts.claimed < cap && Date.now() < deadline - MIN_CLAIM_BUDGET_MS) {
    let claim: Claim | null;
    try {
      const { data, error } = await supabase.rpc("claim_due_followup")
        .abortSignal(until(deadline - FINALIZE_RESERVE_MS));
      if (error) throw error;
      claim = data as Claim | null;
    } catch {
      return { counts, queueUnavailable: true };
    }

    if (!claim) break;
    counts.claimed += 1;
    counts[await processClaim(supabase, claim, deadline)] += 1;
  }

  return { counts, queueUnavailable: false };
}
