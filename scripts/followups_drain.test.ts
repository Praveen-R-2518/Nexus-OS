/** Run with FOLLOWUP_TEST_DATABASE_URL pointing at disposable local Postgres. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import Module from "node:module";
import { setTimeout as sleep } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";
import { Pool, type QueryResultRow } from "pg";

const LEGACY_PATH = "/api/internal/n8n/followups/drain";
const SCHEDULER_PATH = "/api/internal/scheduler/followups/drain";
const BOOTSTRAP_TOKEN = "test-bootstrap";
const INGEST_TOKEN = "test-ingest";
const SCHEDULER_TOKEN = "test-scheduler";
const SUPABASE_TEST_URL = "https://supabase.test";
const AI_TEST_URL = "https://openai.test/v1";

const TEAM = randomUUID();
const OTHER_TEAM = randomUUID();
const WORKSPACE = randomUUID();
const OTHER_WORKSPACE = randomUUID();
const LEAD = randomUUID();
const CONVERSATION = randomUUID();
const OTHER_CONVERSATION = randomUUID();

type Route = (req: Request) => Promise<Response>;

function request(path: string, token?: string, body?: string) {
  const headers = new Headers();
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (body) {
    headers.set("content-type", "application/json");
    headers.set("content-length", String(Buffer.byteLength(body)));
  }
  return new Request(`https://app.test${path}`, { method: "POST", headers, body });
}

async function run(route: Route, req: Request) {
  const response = await route(req);
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  return body;
}

function migration(name: string) {
  return readFileSync(`supabase/migrations/${name}.sql`, "utf8");
}

async function verify(pool: Pool) {
  let loseFinalizeResponse = false;
  let failNextClaim = false;
  let aiCalls = 0;
  let providerStatus = 200;
  let beforeProvider: ((signal: AbortSignal) => Promise<void>) | undefined;
  const unexpectedRequests: string[] = [];

  async function sql<T extends QueryResultRow = QueryResultRow>(query: string, params?: unknown[]) {
    return (await pool.query<T>(query, params)).rows;
  }

  async function asRole(query: string, params: unknown[] = [], role = "service_role") {
    const connection = await pool.connect();
    try {
      await connection.query("begin");
      await connection.query(`set local role ${role}`);
      const { rows } = await connection.query(query, params);
      await connection.query("commit");
      return rows;
    } catch (error) {
      await connection.query("rollback");
      throw error;
    } finally {
      connection.release();
    }
  }

  const supabase = createClient(SUPABASE_TEST_URL, "test-service-role", {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      // Stand in for the REST layer only. Each call is an independent Postgres transaction.
      fetch: async (input, options) => {
        const req = new Request(input, options);
        req.signal.throwIfAborted();
        assert.equal(new URL(req.url).origin, SUPABASE_TEST_URL);
        const endpoint = new URL(req.url).pathname;
        try {
          switch (endpoint) {
            case "/rest/v1/rpc/rate_limit_hit":
              return Response.json({ allowed: true });
            case "/rest/v1/rpc/claim_due_followup": {
              if (failNextClaim) {
                failNextClaim = false;
                return new Response(null, { status: 502 });
              }
              const [row] = await asRole("select public.claim_due_followup() as result");
              return Response.json(row.result);
            }
            case "/rest/v1/rpc/finalize_followup_draft": {
              const args = await req.json();
              const [row] = await asRole("select public.finalize_followup_draft($1, $2, $3, $4) as result",
                [args.p_followup_id, args.p_claim_token, args.p_context_version, args.p_draft_text]);
              if (loseFinalizeResponse) {
                loseFinalizeResponse = false;
                return new Response(null, { status: 502 });
              }
              return Response.json(row.result);
            }
            case "/rest/v1/rpc/retry_followup_draft": {
              const args = await req.json();
              const [row] = await asRole("select public.retry_followup_draft($1, $2, $3) as result",
                [args.p_followup_id, args.p_claim_token, args.p_error]);
              return Response.json(row.result);
            }
            case "/rest/v1/ai_usage": {
              const args = await req.json();
              await asRole(
                "insert into public.ai_usage values ($1, $2, $3, $4, $5)",
                [args.team_id, args.workflow_name, args.model, args.input_tokens, args.output_tokens],
              );
              return new Response(null, { status: 201 });
            }
            case "/rest/v1/rpc/record_native_workflow_run":
              // Observation is best-effort and must not change drain results.
              return new Response(null, { status: 204 });
            default:
              unexpectedRequests.push(endpoint);
              throw new Error(`Unexpected Supabase request ${endpoint}`);
          }
        } catch (error) {
          return Response.json({ message: String(error) }, { status: 500 });
        }
      },
    },
  });

  const originalFetch = globalThis.fetch;
  const loader = Module as unknown as { _load: (...args: unknown[]) => unknown };
  const originalLoad = loader._load;
  loader._load = function (this: unknown, ...args: unknown[]) {
    if (args[0] === "server-only") return {};
    if (args[0] === "@/lib/supabase") return { createServerClient: () => supabase };
    return originalLoad.apply(this, args);
  };
  globalThis.fetch = async (input, options) => {
    const req = new Request(input, options);
    if (req.url !== `${AI_TEST_URL}/chat/completions`) {
      unexpectedRequests.push(req.url);
      throw new Error("Unexpected outbound request");
    }
    aiCalls += 1;
    await beforeProvider?.(req.signal);
    if (providerStatus !== 200) {
      return Response.json({ error: { message: "Provider unavailable" } }, { status: providerStatus });
    }
    const { messages } = await req.json();
    assert.ok(messages[0].content.length > 0, "the system drafting prompt is retained");
    assert.ok(messages[1].content.includes("Can I get a quote?"), "the valid conversation reaches AI");
    return Response.json({
      choices: [{ message: { content: JSON.stringify({ reply_text: " Hi Ada, following up. " }) } }],
      usage: { prompt_tokens: 12, completion_tokens: 5 },
    });
  };
  for (const name of ["AI_PROVIDER", "AZURE_OPENAI_API_KEY", "AZURE_API_KEY"]) delete process.env[name];
  process.env.OPENAI_API_KEY = "local-test-key";
  process.env.OPENAI_BASE_URL = AI_TEST_URL;
  process.env.N8N_BOOTSTRAP_TOKEN = BOOTSTRAP_TOKEN;
  process.env.N8N_INGEST_TOKEN = INGEST_TOKEN;
  process.env.FOLLOWUP_SCHEDULER_TOKEN = SCHEDULER_TOKEN;

  async function insertFollowup(
    { status = "pending", offset = "-1 hour", lead = LEAD, conversation = CONVERSATION,
      workspace = WORKSPACE }: {
        status?: string; offset?: string; lead?: string | null;
        conversation?: string | null; workspace?: string | null;
      } = {},
  ) {
    const id = randomUUID();
    await sql(
      `insert into public.followups (id, team_id, workspace_id, lead_id, conversation_id, status, scheduled_for, action)
       values ($1, $2, $3, $4, $5, $6, now() + $7::interval, 'check in')`,
      [id, TEAM, workspace, lead, conversation, status, offset],
    );
    return id;
  }

  async function queueRow(id: string) {
    const [row] = await sql(
      `select status, claim_token, claim_expires_at,
        extract(epoch from (scheduled_for - clock_timestamp())) as seconds_until_due
       from public.followups where id = $1`,
      [id],
    );
    return row;
  }

  async function expectDraft(id: string) {
    const rows = await sql(`select team_id, workspace_id, lead_id, conversation_id,
      draft_text, status, approval_status from public.reply_drafts where followup_id = $1`, [id]);
    assert.deepEqual(rows, [{
      team_id: TEAM, workspace_id: WORKSPACE, lead_id: LEAD, conversation_id: CONVERSATION,
      draft_text: "Hi Ada, following up.", status: "pending_approval", approval_status: "pending",
    }]);
    const row = await queueRow(id);
    assert.equal(row.status, "drafted");
    assert.equal(row.claim_token, null);
    assert.equal(row.claim_expires_at, null);
    const logs = await sql("select step from public.workflow_logs where payload->>'followup_id' = $1", [id]);
    assert.deepEqual(logs, [{ step: "followup_draft_created" }]);
  }

  async function expectDeferred(id: string, reason: string) {
    const row = await queueRow(id);
    assert.equal(row.status, "pending");
    assert.equal(row.claim_token, null);
    assert.ok(Number(row.seconds_until_due) > 890 && Number(row.seconds_until_due) <= 900);
    assert.deepEqual(await sql("select id from public.reply_drafts where followup_id = $1", [id]), []);
    assert.deepEqual(await sql("select step, error from public.workflow_logs where payload->>'followup_id' = $1", [id]),
      [{ step: "followup_draft_failed", error: reason }]);
  }

  try {
    const { POST: legacyRoute } = await import("@/app/api/internal/n8n/followups/drain/route");
    const { POST: schedulerRoute } = await import("@/app/api/internal/scheduler/followups/drain/route");
    const { drainDueFollowups } = await import("@/lib/followups/drain");
    const legacy = (token = BOOTSTRAP_TOKEN, body?: string) => run(legacyRoute, request(LEGACY_PATH, token, body));
    const scheduler = (body?: string) => run(schedulerRoute, request(SCHEDULER_PATH, SCHEDULER_TOKEN, body));
    const empty = { success: true, claimed: 0, processed: 0, failed: 0, skipped: 0 };
    const done = { ...empty, claimed: 1, processed: 1 };
    const failed = { ...empty, claimed: 1, failed: 1 };

    for (const [route, path, token] of [
      [legacyRoute, LEGACY_PATH, undefined],
      [legacyRoute, LEGACY_PATH, SCHEDULER_TOKEN],
      [schedulerRoute, SCHEDULER_PATH, undefined],
      [schedulerRoute, SCHEDULER_PATH, BOOTSTRAP_TOKEN],
      [schedulerRoute, SCHEDULER_PATH, INGEST_TOKEN],
    ] as const) {
      assert.equal((await route(request(path, token))).status, 401);
    }
    assert.deepEqual(await scheduler(), empty);
    assert.deepEqual(await legacy(INGEST_TOKEN), { ...empty, skipped: true });

    await sql("insert into public.teams (id, name) values ($1, 'Test'), ($2, 'Other')", [TEAM, OTHER_TEAM]);
    await sql("insert into public.workspaces values ($1, $2), ($3, $4)",
      [WORKSPACE, TEAM, OTHER_WORKSPACE, OTHER_TEAM]);
    await sql("insert into public.conversations (id, team_id, workspace_id, message) values ($1, $2, $3, $4), ($5, $6, $7, $8)",
      [CONVERSATION, TEAM, WORKSPACE, "Can I get a quote?", OTHER_CONVERSATION, OTHER_TEAM, OTHER_WORKSPACE, "Other tenant's private message"]);
    await sql("insert into public.leads (id, team_id, workspace_id, conversation_id, customer_name, intent) values ($1, $2, $3, $4, 'Ada', 'purchase_intent')",
      [LEAD, TEAM, WORKSPACE, CONVERSATION]);
    await sql("insert into public.reply_drafts (team_id, draft_text) values ($1, 'Historical'), ($1, 'Historical')", [TEAM]);

    const future = await insertFollowup({ offset: "+1 day" });
    const unknownLegacyLease = await insertFollowup({ status: "processing" });
    const due = await insertFollowup({ status: "scheduled" });
    assert.deepEqual(await drainDueFollowups(supabase, { deadline: Date.now() + 5_000 }),
      { counts: { claimed: 0, processed: 0, failed: 0, skipped: 0 }, queueUnavailable: false });
    let signalProviderStarted!: () => void;
    const providerStarted = new Promise<void>((resolve) => { signalProviderStarted = resolve; });
    let releaseProvider!: () => void;
    const providerRelease = new Promise<void>((resolve) => { releaseProvider = resolve; });
    beforeProvider = async () => {
      signalProviderStarted();
      await providerRelease;
    };
    const first = legacy(BOOTSTRAP_TOKEN, '{"limit":1}');
    try {
      await Promise.race([
        providerStarted,
        first.then(() => assert.fail("the first request did not reach AI")),
        sleep(5_000, undefined, { ref: false }).then(() => assert.fail("AI did not start")),
      ]);
      assert.deepEqual(await scheduler(), empty);
    } finally {
      releaseProvider();
    }
    assert.deepEqual(await first, { ...done, skipped: false });
    beforeProvider = undefined;
    assert.equal(aiCalls, 1);
    await expectDraft(due);
    assert.equal((await queueRow(future)).status, "pending");
    assert.equal((await queueRow(unknownLegacyLease)).status, "processing");
    assert.deepEqual(await sql("select input_tokens, output_tokens from public.ai_usage"),
      [{ input_tokens: 12, output_tokens: 5 }]);

    // A row lock held in another connection must leave the next-oldest row claimable.
    const oldest = await insertFollowup({ offset: "-2 hours" });
    const next = await insertFollowup({ offset: "-1 hour" });
    const locker = await pool.connect();
    let crashed: { id: string; claim_token: string };
    try {
      await locker.query("begin");
      await locker.query("select id from public.followups where id = $1 for update", [oldest]);
      const [claim] = await asRole("select public.claim_due_followup() as result");
      crashed = claim.result;
      assert.equal(crashed.id, next);
    } finally {
      await locker.query("rollback");
      locker.release();
    }
    const [oldestClaim] = await asRole("select public.claim_due_followup() as result");
    assert.equal(oldestClaim.result.id, oldest);
    assert.equal((await scheduler()).claimed, 0, "active leases are invisible to other requests");
    const liveLease = await queueRow(next);
    assert.ok(new Date(liveLease.claim_expires_at).getTime() - Date.now() > 290_000);
    assert.equal(await sql("select id from public.reply_drafts where followup_id = $1", [next]).then((rows) => rows.length), 0);

    await sql("update public.followups set claim_expires_at = now() - interval '1 second' where id = $1", [next]);
    const [expiredFinalize] = await asRole("select public.finalize_followup_draft($1, $2, 'stale-version', 'Late') as result",
      [next, crashed.claim_token]);
    assert.equal(expiredFinalize.result, false);
    const [replacement] = await asRole("select public.claim_due_followup() as result");
    assert.equal(replacement.result.id, next);
    assert.notEqual(replacement.result.claim_token, crashed.claim_token);
    const [staleFinalize] = await asRole("select public.finalize_followup_draft($1, $2, 'stale-version', 'Stale') as result",
      [next, crashed.claim_token]);
    const [staleRetry] = await asRole("select public.retry_followup_draft($1, $2, 'Stale') as result",
      [next, crashed.claim_token]);
    assert.equal(staleFinalize.result, false);
    assert.equal(staleRetry.result, false);

    // Simulate process exit after the new claim as well. The worker reruns once the lease expires.
    await sql("update public.followups set claim_expires_at = now() - interval '1 second' where id = $1", [next]);
    assert.deepEqual(await scheduler(), done);
    await expectDraft(next);

    const lostResponse = await insertFollowup();
    loseFinalizeResponse = true;
    assert.deepEqual(await scheduler(), { ...done, processed: 0, skipped: 1 });
    await expectDraft(lostResponse);
    assert.deepEqual(await scheduler(), empty);

    const missingCredentials = await insertFollowup();
    delete process.env.OPENAI_API_KEY;
    const callsBeforeFailures = aiCalls;
    assert.deepEqual(await scheduler(), failed);
    assert.equal(aiCalls, callsBeforeFailures);
    await expectDeferred(missingCredentials, "Reply provider is not configured");

    process.env.OPENAI_API_KEY = "local-test-key";
    providerStatus = 503;
    const providerFailure = await insertFollowup();
    const healthy = await insertFollowup({ offset: "-59 minutes" });
    beforeProvider = async () => {
      if (aiCalls > callsBeforeFailures + 1) providerStatus = 200;
    };
    assert.deepEqual(await scheduler(), { ...failed, claimed: 2, processed: 1 });
    assert.equal(aiCalls, callsBeforeFailures + 2, "a failed row is deferred without an AI retry");
    await expectDeferred(providerFailure, "Reply provider failed");
    await expectDraft(healthy);
    beforeProvider = undefined;

    const otherLead = randomUUID();
    await sql("insert into public.leads (id, team_id, workspace_id, conversation_id) values ($1, $2, $3, $4)",
      [otherLead, OTHER_TEAM, OTHER_WORKSPACE, OTHER_CONVERSATION]);
    const mismatches = await Promise.all([
      insertFollowup({ lead: otherLead }),
      insertFollowup({ lead: null, conversation: OTHER_CONVERSATION }),
      insertFollowup({ workspace: OTHER_WORKSPACE }),
    ]);
    assert.deepEqual(await scheduler(), { ...failed, claimed: 3, failed: 3 });
    assert.equal(aiCalls, callsBeforeFailures + 2);
    for (const id of mismatches) await expectDeferred(id, "Follow-up tenant references do not match");

    const changedContext = await insertFollowup();
    beforeProvider = async () => {
      await sql("update public.conversations set message = 'Changed in flight' where id = $1", [CONVERSATION]);
    };
    assert.deepEqual(await scheduler(), failed);
    await expectDeferred(changedContext, "Could not finalize the follow-up draft");
    beforeProvider = undefined;
    await sql("update public.conversations set message = 'Can I get a quote?' where id = $1", [CONVERSATION]);

    // A finalization error after the draft insert rolls the draft and follow-up state back together.
    const logFailure = await insertFollowup();
    await sql(`alter table public.workflow_logs add constraint reject_test_success
      check (step <> 'followup_draft_created' or payload->>'followup_id' <> '${logFailure}')`);
    assert.deepEqual(await scheduler(), failed);
    await expectDeferred(logFailure, "Could not finalize the follow-up draft");

    const timedOut = await insertFollowup();
    beforeProvider = async (signal) => {
      await sleep(30_000, undefined, { signal, ref: false });
      assert.fail("the AI call should have been aborted");
    };
    assert.deepEqual(await drainDueFollowups(supabase, { deadline: Date.now() + 10_500 }),
      { counts: { claimed: 1, processed: 0, failed: 1, skipped: 0 }, queueUnavailable: false });
    await expectDeferred(timedOut, "Reply draft deadline reached");

    const partialRun = await insertFollowup();
    beforeProvider = async () => { failNextClaim = true; };
    const interrupted = await schedulerRoute(request(SCHEDULER_PATH, SCHEDULER_TOKEN));
    assert.equal(interrupted.status, 502);
    assert.deepEqual(await interrupted.json(), {
      ...done, success: false, error: "Failed to drain follow-ups",
    });
    await expectDraft(partialRun);
    beforeProvider = undefined;

    const backlog = await Promise.all(Array.from({ length: 11 }, () => insertFollowup()));
    assert.deepEqual(await scheduler('{"limit":25}'), { ...done, claimed: 10, processed: 10 });
    assert.equal((await sql("select id from public.followups where id = any($1) and status = 'pending'", [backlog])).length, 1);

    const forbidden = { code: "42501" };
    for (const role of ["anon", "authenticated"]) {
      await assert.rejects(asRole("select public.claim_due_followup()", [], role), forbidden);
      await assert.rejects(asRole("select public.finalize_followup_draft($1, $2, 'stale-version', 'Other')", [due, randomUUID()], role), forbidden);
      await assert.rejects(asRole("select public.retry_followup_draft($1, $2, 'Other')", [due, randomUUID()], role), forbidden);
    }
    await assert.rejects(asRole("update public.followups set claim_token = gen_random_uuid() where id = $1", [future], "authenticated"), forbidden);
    await assert.rejects(asRole("insert into public.reply_drafts (team_id, draft_text, followup_id) values ($1, 'Other', $2)",
      [TEAM, future], "authenticated"), forbidden);
    await assert.rejects(asRole("update public.reply_drafts set followup_id = null where followup_id = $1", [due], "authenticated"), forbidden);
    await asRole("delete from public.followups where id = $1", [due], "authenticated");
    assert.equal((await sql("select id from public.reply_drafts where followup_id is null")).length, 3);
    assert.deepEqual(await sql("select * from public.outbound_jobs"), []);
    assert.deepEqual(unexpectedRequests, []);
  } finally {
    globalThis.fetch = originalFetch;
    loader._load = originalLoad;
  }
}

async function main() {
  const rawUrl = process.env.FOLLOWUP_TEST_DATABASE_URL;
  assert.ok(rawUrl, "Set FOLLOWUP_TEST_DATABASE_URL to disposable local Postgres");
  const url = new URL(rawUrl);
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && !url.search,
    "Use a local Postgres URL without connection overrides");
  const db = `followups_test_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: rawUrl, connectionTimeoutMillis: 5_000 });
  let pool: Pool | undefined;

  try {
    await admin.query(`create database ${db}`);
    url.pathname = `/${db}`;
    pool = new Pool({
      connectionString: url.toString(),
      connectionTimeoutMillis: 5_000,
      statement_timeout: 5_000,
    });
    await pool.query(`do $$
      begin
        if not exists (select from pg_roles where rolname = 'anon') then create role anon; end if;
        if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
        if not exists (select from pg_roles where rolname = 'service_role') then create role service_role; end if;
      end $$`);
    await pool.query(migration("0001_initial_schema"));
    await pool.query(readFileSync("scripts/sql/followups_test_schema.sql", "utf8"));
    await pool.query(migration("20261126053400_followup_worker_leases"));
    await verify(pool);
    console.log("followups_drain.test.ts: all checks passed");
  } finally {
    if (pool) {
      await pool.end();
      await admin.query(`drop database ${db}`);
    }
    await admin.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
