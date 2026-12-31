import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import Module from "node:module";
import type { SupabaseClient } from "@supabase/supabase-js";
import { splitMetaEvents } from "../app/api/meta/webhook/parse";
import { normalizeInbound } from "../lib/native-inbound/normalize";
import { classifyInboundDecision } from "../lib/native-inbound/classification";

const fixture = (name: string) => JSON.parse(readFileSync(`n8n_logic/fixtures/${name}.json`, "utf8"));
const gmail = fixture("gmail_imap_sample");
const meta = (["facebook", "instagram", "whatsapp"] as const).map((channel) => {
  const payload = fixture(`meta_${channel}_inbound`);
  const [event] = splitMetaEvents(payload);
  assert.equal(event.platform, channel);
  assert.ok(event.accountId);
  assert.equal(splitMetaEvents(event.payload)[0].id, event.id);
  assert.ok(normalizeInbound(channel, event.payload, "2026-12-01T00:00:00Z")?.message);
  return payload;
});
assert.equal(normalizeInbound("gmail", gmail, "")?.sender, "kasun@hotelceylon.lk");
assert.equal(normalizeInbound("gmail", { ...gmail, textPlain: "Thanks!" }, ""), null);
assert.equal(normalizeInbound("gmail", {
  ...gmail, headers: { ...gmail.headers, "list-unsubscribe": "https://example.test/unsubscribe" },
}, ""), null);

const combined = structuredClone(meta[0]);
combined.entry.push(structuredClone(combined.entry[0]));
combined.entry[1].id = "second-page";
combined.entry[1].messaging[0].recipient.id = "second-page";
combined.entry[1].messaging[0].message.text = "Do you have stock available?";
assert.deepEqual(splitMetaEvents(combined).map((event) => event.accountId), [
  "102000000000555", "second-page",
]);
const inboundModel = {
  intent_type: "pricing_question", urgency: "medium", revenue_risk: "low", confidence: 0.94,
  needs_human_approval: false, recommended_action: "Acknowledge the request", summary: "Asked about pricing.",
  sentiment: "neutral", customer_stage: "prospect", lead_score: 75, suggested_reply_angle: "", tags: [],
};
assert.equal(classifyInboundDecision(inboundModel).action, "draft_reply");
for (const action of ["draft_reply", "request_approval", "schedule_followup", "escalate_to_founder"]) {
  assert.equal(classifyInboundDecision({ ...inboundModel, recommended_action: action }).action, action);
}
assert.equal(classifyInboundDecision({ ...inboundModel, needs_human_approval: true }).action, "request_approval");
assert.throws(() => classifyInboundDecision({ ...inboundModel, urgency: "whenever" }), /classification_invalid/);

type Args = Record<string, unknown>;
let calls: Array<{ name: string; params: Args }> = [];
let claims: unknown[] = [];
let accountUnavailable = false;
let wakeLost = false;
const embeddings: unknown[] = [];
const client = {
  rpc(name: string, params: Args) {
    calls.push({ name, params });
    if (name === "claim_native_inbound") {
      return { abortSignal: async () => ({
        data: claims.shift() ?? null, error: wakeLost ? new Error("simulated missed wake") : null,
      }) };
    }
    const data = name === "record_scoped_inbound_event" ? "7b0fd860-f784-4c64-a885-d820cc657545"
      : name === "finish_native_classification" ? { new_lead: !(params.p_result as Args).manual_only } : true;
    const error = accountUnavailable && name === "record_scoped_inbound_event" ? { message: "unknown account" } : null;
    return { abortSignal: async () => ({ data, error }), then: (callback: (value: unknown) => void) => callback({ data, error }) };
  },
};
const loader = Module as unknown as { _load: (...args: unknown[]) => unknown };
const load = loader._load;
loader._load = function (...args: unknown[]) {
  if (args[0] === "server-only") return {};
  if (args[0] === "@/lib/embeddings/store") return { upsertConversationEmbedding: async (value: unknown) => embeddings.push(value) };
  if (args[0] === "@/lib/supabase") return { createServerClient: () => client };
  return load.apply(this, args);
};

async function main() {
  process.env.NATIVE_META_INTAKE = "true";
  process.env.META_APP_SECRET = "fixture-secret";
  process.env.NATIVE_INBOUND_SCHEDULER_TOKEN = "inbound-token";
  process.env.NATIVE_GMAIL_SCHEDULER_TOKEN = "gmail-token";
  const { POST: receive } = await import("../app/api/meta/webhook/route");
  const { POST: tick } = await import("../app/api/internal/scheduler/native-inbound/route");
  const { runNativeInbound } = await import("../lib/native-inbound/worker");
  const { AiNotConfiguredError } = await import("../lib/ai/provider");
  const raw = JSON.stringify(combined);
  const signature = "sha256=" + createHmac("sha256", "fixture-secret").update(raw).digest("hex");
  const request = (body: string, signed: string) => new Request("https://test/api/meta/webhook", {
    method: "POST", body, headers: { "x-hub-signature-256": signed },
  });

  assert.equal((await receive(request(raw, "sha256=bad"))).status, 403);
  assert.equal((await receive(request(" ".repeat(260_000 + 4096), signature))).status, 413);
  assert.equal(calls.length, 0);
  accountUnavailable = true;
  assert.equal((await receive(request(raw, signature))).status, 503);
  assert.deepEqual(calls.map((call) => call.name), ["record_scoped_inbound_event"]);
  accountUnavailable = false;
  wakeLost = true;
  calls = [];
  assert.equal((await receive(request(raw, signature))).status, 200);
  assert.deepEqual(calls.slice(0, 2).map((call) => call.params.p_account), ["102000000000555", "second-page"]);
  assert.equal(calls.length, 3);
  wakeLost = false;

  const base = {
    id: "event", token: "lease", stage: "intake", channel: "gmail", team_id: "team", workspace_id: "workspace",
    received_at: "2026-12-01T00:00:00Z", payload: gmail, profile_exists: true,
    conversation: { id: "conversation", customer_name: "Fixture", message: "Please send prices.", channel: "email" },
  };
  const policy = {
    approval_mode: "autopilot", latest_conversation: true, estimated_value: 0, risk_type: "none",
    risk_score: 0.2, confidence: 0.95, high_value_threshold: 500, high_risk_score: 0.8,
  };
  let classifyCalls = 0;
  let draftCalls = 0;
  const providers = {
    classify: async () => {
      classifyCalls += 1;
      if (classifyCalls === 2) throw new AiNotConfiguredError();
      if (classifyCalls === 3) return { classification: { ...inboundModel, urgency: "bad" }, model: "fixture", source: "mock" as const };
      return { classification: inboundModel, model: "fixture", source: "mock" as const };
    },
    draft: async () => {
      draftCalls += 1;
      if (draftCalls === 3) throw new Error("fixture provider failure");
      return { model: "fixture", source: "mock" as const, draft: {
        reply_text: "Thanks for your inquiry.", approval_required: false, tone: "warm",
        approval_reason: "", next_step: "", follow_up_needed: false, follow_up_delay_minutes: 0,
      } };
    },
  };
  calls = [];
  claims = [
    base, { ...base, stage: "classify" }, { ...base, stage: "classify", profile_exists: false },
    { ...base, stage: "classify" }, { ...base, stage: "classify" },
    { ...base, stage: "draft", policy },
    { ...base, stage: "draft", policy: { ...policy, approval_mode: "approval_queue" } },
    { ...base, stage: "draft", policy },
  ];
  const outcome = await runNativeInbound(client as unknown as SupabaseClient, ["gmail"], { providers });
  assert.deepEqual(outcome, { committed: 6, completed: 4, retried: 2, parked: 0, lost: 0 });
  assert.equal(classifyCalls, 3);
  assert.equal(embeddings.length, 1);
  assert.equal(draftCalls, 3);
  const classification = calls.filter(({ name }) => name === "finish_native_classification");
  assert.deepEqual(classification.map(({ params }) => (params.p_result as Args).reason), [
    undefined, "profile_missing", "ai_not_configured",
  ]);
  const drafts = calls.filter(({ name }) => name === "finish_native_draft");
  assert.deepEqual(drafts.map(({ params }) => (params.p_result as Args).decision), [
    "auto_send_low_risk_low_value", "gated_not_autopilot",
  ]);
  assert.ok(!calls.some(({ name }) => name.includes("send")));

  const workerRequest = (token: string) => new Request("https://test/api/internal/scheduler/native-inbound", {
    method: "POST", headers: { authorization: `Bearer ${token}` },
  });
  assert.equal((await tick(workerRequest("gmail-token"))).status, 401);
  assert.equal((await tick(workerRequest("inbound-token"))).status, 200);
  console.log("native_inbound.test.ts: all checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
