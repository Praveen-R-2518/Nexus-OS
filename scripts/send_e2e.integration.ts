/** Sandbox delivery rehearsal. See docs/sol-migration/TASK-21-REHEARSAL.md. */
import { randomUUID } from "node:crypto";
import Module from "node:module";
import { createServerClient } from "@/lib/supabase";
import { encryptSecret } from "@/lib/encryption/credential-secret";
import type { SupabaseClient } from "@supabase/supabase-js";

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`assertion failed: ${msg}`);
}

let passed = 0;
function ok(name: string): void {
  passed += 1;
  console.log(`  ok  ${name}`);
}

let supabase: SupabaseClient;
const TAG = "send-rehearsal-" + randomUUID();

async function rpc(name: string, values: Record<string, unknown> = {}) {
  const { data, error } = await supabase.rpc(name, values);
  if (error) throw new Error(name + " failed: " + error.message);
  return data;
}

// IDs we create, deleted in teardown (child → parent order).
const ids = {
  drafts: [] as string[],
  profiles: [] as string[],
  leads: [] as string[],
  conversations: [] as string[],
  gmailCreds: [] as string[],
  businessProfiles: [] as string[],
  workspaces: [] as string[],
  teams: [] as string[],
};

async function insert<T extends Record<string, unknown>>(
  table: string,
  row: T,
): Promise<Record<string, unknown>> {
  const { data, error } = await supabase.from(table).insert(row).select("*").single();
  // Throw (do NOT process.exit) so main().catch → finally teardown always runs.
  if (error || !data) throw new Error(`insert ${table} failed: ${error?.message}`);
  return data as Record<string, unknown>;
}

async function fetchDraft(id: string): Promise<Record<string, unknown>> {
  const { data } = await supabase.from("reply_drafts").select("*").eq("id", id).maybeSingle();
  return (data ?? {}) as Record<string, unknown>;
}
async function fetchConversation(id: string): Promise<Record<string, unknown>> {
  const { data } = await supabase.from("conversations").select("*").eq("id", id).maybeSingle();
  return (data ?? {}) as Record<string, unknown>;
}

/** Seed a conversation + lead + draft trio. lead/draft carry only conversation_id (triggers fill tenant). */
async function seedTrio(opts: {
  teamId: string;
  workspaceId: string;
  approvalStatus: "pending" | "approved";
  riskType?: string;
  riskScore?: number;
  estimatedValue?: number;
  confidence?: number;
}): Promise<{ conversationId: string; leadId: string; draftId: string }> {
  const conv = await insert("conversations", {
    team_id: opts.teamId,
    workspace_id: opts.workspaceId,
    source: "gmail",
    customer_name: "E2E Customer",
    customer_email: "e2e-customer@example.test",
    message: "Do you still have availability this week?",
    status: "classified",
    raw_payload: { seed: TAG, subject: "Availability question" },
  });
  ids.conversations.push(conv.id as string);

  // lead: only conversation_id for tenant → trigger fills team_id/workspace_id.
  const lead = await insert("leads", {
    conversation_id: conv.id,
    customer_name: "E2E Customer",
    customer_email: "e2e-customer@example.test",
    intent: "booking_request",
    urgency: "high",
    estimated_value: opts.estimatedValue ?? 50,
    risk_type: opts.riskType ?? "none",
    risk_score: opts.riskScore ?? 0.1,
    status: "new",
    next_action: "request_approval",
    confidence: opts.confidence ?? 0.95,
  });
  ids.leads.push(lead.id as string);
  assert(lead.team_id === opts.teamId, "trigger filled leads.team_id from conversation");

  // draft: only conversation_id for tenant → trigger fills team_id/workspace_id.
  const draft = await insert("reply_drafts", {
    lead_id: lead.id,
    conversation_id: conv.id,
    draft_text: "Yes — we have availability. Want me to hold a slot for you?",
    status: "pending_approval",
    approval_status: opts.approvalStatus,
    confidence: opts.confidence ?? 0.95,
  });
  ids.drafts.push(draft.id as string);
  assert(draft.team_id === opts.teamId, "trigger filled reply_drafts.team_id from conversation");
  assert(draft.workspace_id === opts.workspaceId, "trigger filled reply_drafts.workspace_id");

  return {
    conversationId: conv.id as string,
    leadId: lead.id as string,
    draftId: draft.id as string,
  };
}

async function teardown(): Promise<void> {
  const errors: string[] = [];
  const del = async (table: string, idList: string[], column = "id") => {
    if (!idList.length) return;
    const { error } = await supabase.from(table).delete().in(column, idList);
    if (error) errors.push(table + " " + error.code);
  };
  await del("outbound_jobs", ids.drafts, "draft_id");
  // Follow-ups may have been created by nothing here, but clear any tagged just in case.
  await del("reply_drafts", ids.drafts);
  await del("leads", ids.leads);
  await del("gmail_credentials", ids.gmailCreds);
  await del("conversations", ids.conversations);
  await del("business_profiles", ids.businessProfiles);
  await del("workspaces", ids.workspaces);
  await del("profiles", ids.profiles);
  await del("teams", ids.teams);
  if (errors.length) throw new Error("Fixture cleanup failed: " + errors.join(", "));
}

async function main() {
  const url = new URL(process.env.SEND_E2E_SUPABASE_URL ?? "invalid:");
  const key = process.env.SEND_E2E_SERVICE_ROLE_KEY?.trim();
  const marker = process.env.SEND_E2E_DATABASE_MARKER?.trim();
  assert(url.protocol === "http:" && url.hostname === "127.0.0.1" && url.port && !url.username &&
    !url.password && url.pathname === "/" && !url.search && !url.hash && key && marker,
  "provide the explicit local Supabase URL, test key and database marker");

  const originalFetch = globalThis.fetch;
  let blocked = 0;
  globalThis.fetch = async (input, init) => {
    const target = new URL(input instanceof Request ? input.url : String(input));
    if (target.origin !== url.origin) {
      blocked++;
      throw new Error("Rehearsal blocked an external HTTP request");
    }
    return originalFetch(input, { ...init, redirect: "error" });
  };
  await fetch("https://blocked-rehearsal.invalid").then(
    () => { throw new Error("External request guard did not block"); },
    () => assert(blocked === 1, "request was stopped by the guard"),
  );

  for (const name of Object.keys(process.env).filter(name => name.startsWith("N8N_"))) delete process.env[name];
  Object.assign(process.env, {
    NEXT_PUBLIC_SUPABASE_URL: url.origin,
    SUPABASE_SERVICE_ROLE_KEY: key,
    ENCRYPTION_KEY: randomUUID(),
    CHANNEL_SENDER_TRANSPORT: "sandbox",
    NATIVE_OUTBOUND_QUEUE: "false",
    NATIVE_OUTBOUND_DELIVERY: "false",
    NATIVE_OUTBOUND_SCHEDULER_TOKEN: randomUUID(),
  });
  supabase = createServerClient();
  assert(await rpc("send_e2e_database_marker") === marker, "disposable database identity mismatch");
  const { count, error } = await supabase.from("teams").select("id", { head: true, count: "exact" });
  assert(!error && count === 0, "use a fresh test database with no existing teams");
  ok("verified test database and outbound HTTP guard");

  const loader = Module as unknown as { _load: (...args: unknown[]) => unknown };
  const originalLoad = loader._load;
  loader._load = function (...args) {
    return args[0] === "server-only" ? {} : originalLoad.apply(this, args);
  };
  const { executeSendReply, autopilotSend } = await import("@/lib/channel-sender");
  const { POST: tick } = await import("../app/api/internal/scheduler/native-outbound/route");
  const { POST: legacyClaim } = await import("../app/api/internal/n8n/outbound-jobs/claim/route");
  const teamId = randomUUID();
  const workspaceId = randomUUID();

  // --- Isolated tenant --------------------------------------------------------------------------
  await insert("teams", { id: teamId, name: `${TAG} team` });
  ids.teams.push(teamId);
  const secondTeamId = randomUUID();
  await insert("teams", { id: secondTeamId, name: TAG + " second team" });
  ids.teams.push(secondTeamId);
  const approver = randomUUID();
  const otherApprover = randomUUID();
  await insert("profiles", { id: approver, team_id: teamId });
  ids.profiles.push(approver);
  await insert("profiles", { id: otherApprover, team_id: secondTeamId });
  ids.profiles.push(otherApprover);

  await insert("workspaces", {
    id: workspaceId,
    team_id: teamId,
    name: `${TAG} ws`,
    slug: `e2e-${teamId.slice(0, 8)}`,
    workspace_type: "solo",
  });
  ids.workspaces.push(workspaceId);

  const bp = await insert("business_profiles", {
    team_id: teamId,
    workspace_id: workspaceId,
    name: `${TAG} biz`,
    industry: "software",
    approval_mode: "autopilot",
  });
  ids.businessProfiles.push(bp.id as string);

  // Gmail credential: dummy tokens (encrypted), future expiry so NO Google refresh fires.
  const cred = await insert("gmail_credentials", {
    workspace_id: workspaceId,
    team_id: teamId,
    email_address: "e2e-sender@example.test",
    imap_username: "e2e-sender@example.test",
    imap_password_encrypted: encryptSecret("unused-imap"),
    credential_type: "oauth",
    status: "connected",
    access_token_encrypted: encryptSecret("dummy-access-token"),
    refresh_token_encrypted: encryptSecret("dummy-refresh-token"),
    token_expiry: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    scope: "https://www.googleapis.com/auth/gmail.send",
    sync_enabled: true,
  });
  ids.gmailCreds.push(cred.id as string);
  ok("seeded isolated tenant (team/workspace/business_profile/gmail_credential)");

  // --- 1 + 2: executeSendReply send + idempotency -----------------------------------------------
  const t1 = await seedTrio({ teamId, workspaceId, approvalStatus: "approved" });

  const r1 = await executeSendReply(supabase, { draftId: t1.draftId, teamId });
  assert(r1.status === 200, `send status ${r1.status}`);
  assert((r1.body as { alreadySent?: boolean }).alreadySent === false, "first send not alreadySent");
  let d = await fetchDraft(t1.draftId);
  assert(d.approval_status === "sent", "draft marked sent");
  const firstSentAt = d.sent_at as string;
  assert(typeof firstSentAt === "string" && firstSentAt, "sent_at set");
  let c = await fetchConversation(t1.conversationId);
  assert(c.status === "replied", "conversation marked replied");
  ok("executeSendReply sends approved draft and transitions statuses");

  const r2 = await executeSendReply(supabase, { draftId: t1.draftId, teamId });
  assert((r2.body as { alreadySent?: boolean }).alreadySent === true, "second send is alreadySent");
  d = await fetchDraft(t1.draftId);
  assert(d.sent_at === firstSentAt, "sent_at unchanged on second call (no double send)");
  ok("idempotency: approving/sending twice does not send twice");

  // --- 3: autopilot auto-send (safe) ------------------------------------------------------------
  const t2 = await seedTrio({ teamId, workspaceId, approvalStatus: "pending" });
  const a1 = await autopilotSend(supabase, { draftId: t2.draftId, teamId, leadId: t2.leadId });
  assert((a1.body as { autoSend?: boolean }).autoSend === true, "autopilot auto-sent");
  d = await fetchDraft(t2.draftId);
  assert(d.approval_status === "sent", "autopilot draft marked sent");
  ok("autopilotSend auto-sends a safe autopilot draft");

  // --- 4: autopilot gated (churn risk) ----------------------------------------------------------
  const t3 = await seedTrio({
    teamId,
    workspaceId,
    approvalStatus: "pending",
    riskType: "churn_risk",
    riskScore: 0.9,
  });
  const a2 = await autopilotSend(supabase, { draftId: t3.draftId, teamId, leadId: t3.leadId });
  assert((a2.body as { gated?: boolean }).gated === true, "churn-risk draft gated");
  assert((a2.body as { reason?: string }).reason === "gated_churn_risk", "gate reason is churn");
  d = await fetchDraft(t3.draftId);
  assert(d.approval_status === "pending", "gated draft stays pending (queued for approval)");
  ok("autopilotSend gates a churn-risk draft (stays pending, not sent)");

  const observeTick = async (token = process.env.NATIVE_OUTBOUND_SCHEDULER_TOKEN) => {
    const result = await tick(new Request("http://rehearsal.test/api/internal/scheduler/native-outbound", {
      method: "POST", headers: { authorization: "Bearer " + token },
    }));
    return { status: result.status, body: await result.json() };
  };
  const jobFor = async (draftId: string) => {
    const { data, error } = await supabase.from("outbound_jobs").select("*").eq("draft_id", draftId).single();
    if (error) throw new Error("Expected exactly one outbound job: " + error.message);
    return data;
  };
  const expire = async (id: string, token: string) => {
    const { data, error } = await supabase.from("outbound_jobs")
      .update({ lease_until: new Date(0).toISOString() }).eq("id", id).eq("claim_token", token).select("id");
    assert(!error && data?.length === 1, "expired only the fixture's current lease");
  };

  process.env.NATIVE_OUTBOUND_QUEUE = "true";
  assert((await observeTick()).body.status === "paused", "dispatch stays paused during ownership change");
  const target = await seedTrio({ teamId, workspaceId, approvalStatus: "pending" });
  assert((await autopilotSend(supabase, { draftId: target.draftId, teamId: secondTeamId })).status === 404,
    "another team cannot queue the draft");
  const decision = {
    p_action: "approve", p_draft: target.draftId, p_team: teamId, p_actor: approver,
    p_version: (await fetchDraft(target.draftId)).updated_at, p_text: null, p_reason: null,
  };
  assert((await rpc("save_native_reply_decision", { ...decision, p_actor: otherApprover })).error === "forbidden",
    "another team's approver cannot act on the draft");
  const approval = await rpc("save_native_reply_decision", decision);
  assert(approval.job?.status === "queued", "native approval queued");
  assert((await rpc("save_native_reply_decision", decision)).job?.id === approval.job.id,
    "repeat approval reused one job");
  const queued = await jobFor(target.draftId);
  assert(queued.status === "queued" && !(await fetchDraft(target.draftId)).sent_at, "queued draft stays unsent");
  const claim = await rpc("claim_native_outbound");
  assert(claim?.id === queued.id, "worker claimed its job");
  await expire(claim.id, claim.claim_token);

  process.env.NATIVE_OUTBOUND_DELIVERY = "true";
  const legacyToken = randomUUID();
  process.env.N8N_BOOTSTRAP_TOKEN = legacyToken;
  assert((await observeTick(legacyToken)).status === 401, "legacy secret cannot call native scheduler");
  assert((await legacyClaim(new Request("http://rehearsal.test/api/internal/n8n/outbound-jobs/claim", {
    method: "POST", headers: { authorization: "Bearer " + legacyToken },
  }))).status === 409, "previous worker stands down under native ownership");
  delete process.env.N8N_BOOTSTRAP_TOKEN;
  const resume = await observeTick();
  assert(resume.body.outcome === "sent", "restart sent the queued draft: " + JSON.stringify(resume.body));
  const sent = await jobFor(target.draftId);
  assert(sent.status === "sent" && sent.provider_message_id?.startsWith("sandbox-") && sent.attempts === 2,
    "one successful simulated dispatch after recovering the expired claim");
  assert((await fetchDraft(target.draftId)).approval_status === "sent" &&
    (await fetchConversation(target.conversationId)).status === "replied", "saved draft and conversation outcomes");
  assert((await observeTick()).body.outcome === "empty", "settled queue is empty");
  assert((await jobFor(target.draftId)).provider_message_id === sent.provider_message_id, "idle tick did not resend");
  ok("native queue isolated teams, deduplicated approval and recovered a pending claim");

  const uncertain = await seedTrio({ teamId, workspaceId, approvalStatus: "pending" });
  const pending = await autopilotSend(supabase, { draftId: uncertain.draftId, teamId });
  assert(pending.body.queued === true && !(await fetchDraft(uncertain.draftId)).sent_at,
    "native autopilot queues before delivery");
  const dispatch = await rpc("claim_native_outbound");
  assert(dispatch?.id === pending.body.jobId, "claimed ambiguous-delivery fixture");
  const token = { p_job: dispatch.id, p_token: dispatch.claim_token };
  assert(await rpc("begin_native_outbound", { ...token, p_sender: dispatch.sender, p_recipient: dispatch.recipient }),
    "saved the dispatch boundary before simulated provider acceptance");
  await expire(dispatch.id, dispatch.claim_token);
  assert((await observeTick()).body.outcome === "empty", "expired dispatch was excluded from send claims");
  assert((await jobFor(uncertain.draftId)).status === "needs_review", "ambiguous delivery held for review");
  assert(await rpc("finish_native_outbound", { ...token, p_outcome: "sent", p_provider_id: "fixture-ack" }) === false,
    "old worker cannot use an expired token");

  const held = await seedTrio({ teamId, workspaceId, approvalStatus: "pending" });
  assert((await autopilotSend(supabase, { draftId: held.draftId, teamId })).body.queued === true,
    "queued one more native job before rollback");
  const rollback = await seedTrio({ teamId, workspaceId, approvalStatus: "approved" });
  process.env.NATIVE_OUTBOUND_DELIVERY = "false";
  process.env.NATIVE_OUTBOUND_QUEUE = "false";
  assert((await observeTick()).body.status === "paused", "dispatch stopped before rollback");
  assert((await executeSendReply(supabase, { draftId: rollback.draftId, teamId })).body.success === true,
    "previous sender handles new work");
  assert((await executeSendReply(supabase, { draftId: uncertain.draftId, teamId })).status === 409,
    "previous sender cannot take an unresolved native job");
  assert((await jobFor(uncertain.draftId)).status === "needs_review", "rollback preserved uncertain delivery");
  assert((await rpc("claim_next_outbound_job")).length === 0, "legacy claims exclude native jobs");
  assert((await jobFor(held.draftId)).status === "queued", "rollback preserved queued native work");

  // Record a positive response from the simulated provider through reconciliation only.
  const ready = await supabase.from("outbound_jobs").update({ available_at: new Date(0).toISOString() })
    .eq("id", dispatch.id).eq("status", "needs_review").select("id");
  assert(!ready.error && ready.data?.length === 1, "made the fixture eligible for reconciliation");
  const reconciliation = await rpc("claim_native_outbound_reconciliation");
  assert(reconciliation?.id === dispatch.id, "review was claimed separately from sends");
  assert(await rpc("finish_native_outbound", {
    p_job: dispatch.id, p_token: reconciliation.claim_token,
    p_outcome: "sent", p_provider_id: "fixture-provider-receipt",
  }), "confirmed the delivery with fixture provider evidence");
  const reconciled = await jobFor(uncertain.draftId);
  assert(reconciled.status === "sent" && reconciled.attempts === 1 &&
    reconciled.provider_message_id === "fixture-provider-receipt", "reconciliation settled the original attempt");
  process.env.NATIVE_OUTBOUND_QUEUE = "true";
  process.env.NATIVE_OUTBOUND_DELIVERY = "true";
  assert((await observeTick()).body.outcome === "sent", "resumed the native backlog after rollback");
  const drained = await jobFor(held.draftId);
  assert(drained.status === "sent" && drained.attempts === 1, "resumed job dispatched once");
  assert((await observeTick()).body.outcome === "empty", "no pending work remained");
  assert(blocked === 1, "no workflow attempted to contact an external HTTP service");
  ok("rollback handled new work while preserving uncertain native delivery");
  console.log("send-e2e: " + passed + " checks passed");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await teardown();
      console.log("✓ teardown complete");
    } catch (e) {
      process.exitCode = 1;
      console.error("teardown error:", e instanceof Error ? e.message : e);
    }
  });
