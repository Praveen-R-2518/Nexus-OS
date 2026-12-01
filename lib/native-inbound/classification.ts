import type { ClassificationResult } from "@/lib/ai/classify";

const intents: Record<string, string> = {
  pricing_question: "pricing_request",
  booking_request: "booking_request",
  complaint: "complaint",
  churn_risk: "complaint",
  support_issue: "support",
  follow_up: "proposal_followup",
  new_lead: "other",
  general: "other",
};

const riskScores: Record<string, number> = { low: 0.2, medium: 0.5, high: 0.8, critical: 0.95 };

export function classifyInboundDecision(result: ClassificationResult) {
  const { intent_type, urgency, revenue_risk, confidence, needs_human_approval, recommended_action } = result;
  if (!Object.hasOwn(intents, intent_type) || !Object.hasOwn(riskScores, revenue_risk)
    || !["low", "medium", "high", "critical"].includes(urgency)
    || typeof confidence !== "number" || !Number.isFinite(confidence) || confidence < 0 || confidence > 1
    || typeof needs_human_approval !== "boolean" || typeof result.summary !== "string"
    || typeof recommended_action !== "string" || !recommended_action.trim()) {
    throw new Error("classification_invalid");
  }

  // The current shared model returns prose. Retain the exported codes when supplied explicitly.
  const instruction = recommended_action.trim();
  let action = needs_human_approval ? "request_approval" : "draft_reply";
  if (instruction === "escalate_to_founder" || instruction === "request_approval") {
    action = instruction;
  } else if (instruction === "schedule_followup" && !needs_human_approval) {
    action = instruction;
  }

  return {
    action,
    intent: intents[intent_type],
    urgency: urgency === "critical" ? "high" : urgency,
    risk_score: riskScores[revenue_risk],
    risk_type: intent_type === "churn_risk" || riskScores[revenue_risk] >= 0.8
      ? "churn_risk"
      : revenue_risk === "medium" ? "lead_may_go_cold" : "none",
    summary: result.summary.trim().slice(0, 500),
    confidence,
  };
}

export function manualInboundDecision(reason: "profile_missing" | "ai_not_configured") {
  return {
    action: "request_approval",
    intent: "other",
    urgency: "medium",
    risk_score: 0.5,
    risk_type: "none",
    summary: "",
    confidence: 0,
    manual_only: true,
    reason,
  };
}
