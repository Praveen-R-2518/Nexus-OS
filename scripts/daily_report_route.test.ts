/**
 * POST /api/internal/n8n/daily-report — WF5 app-owned report builder.
 * Run: npx tsx scripts/daily_report_route.test.ts
 */

import assert from "node:assert/strict";
import Module from "node:module";

const TOKEN = "test-ingest-token";
process.env.N8N_INGEST_TOKEN = TOKEN;
const SCHEDULER_TOKEN = "daily-scheduler-test-token";
process.env.DAILY_REPORT_SCHEDULER_TOKEN = SCHEDULER_TOKEN;
process.env.PEOPLE_MATCH_SCHEDULER_TOKEN = "people-scheduler-test-token";
const TEAM = "11111111-1111-4111-8111-111111111111";
const OTHER_TEAM = "22222222-2222-4222-8222-222222222222";
let signedIn = false;
let failTeam: string | null = null;
let pauseSummary: (() => Promise<void>) | undefined;
let aiCalls = 0;
let claimSequence = 0;
const leases = new Map<string, string>();
let due: Array<{ team_id: string; report_date: string }> = [];

type Row = Record<string, unknown>;
const store: Record<string, Row[]> = {
  business_profiles: [{ team_id: TEAM, workspace_id: TEAM, name: "Acme" }],
  conversations: [{ id: "c1", team_id: TEAM, received_at: new Date().toISOString() }],
  leads: [
    { id: "l1", team_id: TEAM, urgency: "high", status: "new", risk_type: "none", estimated_value: 100, created_at: "2026-11-01T00:00:00Z" },
  ],
  reply_drafts: [],
  followups: [],
  daily_reports: [],
  workflow_logs: [],
};

function countApi(table: string) {
  const rows = store[table] ?? [];
  const filters: Array<(r: Row) => boolean> = [];
  const b: Record<string, unknown> = {};
  b.eq = (col: string, val: unknown) => {
    filters.push((r) => r[col] === val);
    return b;
  };
  b.in = (col: string, vals: unknown[]) => {
    filters.push((r) => vals.includes(r[col] as never));
    return b;
  };
  b.neq = (col: string, val: unknown) => {
    filters.push((r) => r[col] !== val);
    return b;
  };
  b.gte = (col: string, val: string) => {
    filters.push((r) => Date.parse(String(r[col])) >= Date.parse(val));
    return b;
  };
  b.lt = (col: string, val: string) => {
    filters.push((r) => Date.parse(String(r[col])) < Date.parse(val));
    return b;
  };
  b.order = () => b;
  b.not = (col: string, op: string) => {
    if (op === "is") filters.push((r) => r[col] != null);
    return b;
  };
  const run = () => rows.filter((r) => filters.every((f) => f(r)));
  b.then = (resolve: (v: unknown) => void) => {
    const data = run();
    resolve({ data, count: data.length, error: null });
  };
  return b;
}

const fakeClient = {
  async rpc(name: string, args: Row) {
    if (name === "rate_limit_hit") return { data: { allowed: true }, error: null };
    if (name === "pending_daily_reports") return { data: due, error: null };
    const key = `${args.p_team_id}:${args.p_date}`;
    const rowIndex = store.daily_reports.findIndex(
      (row) => row.team_id === args.p_team_id && row.report_date === args.p_date,
    );

    if (name === "claim_daily_report") {
      if (leases.has(key) || (!args.p_refresh && rowIndex >= 0)) return { data: null, error: null };
      const token = String(++claimSequence);
      leases.set(key, token);
      return { data: token, error: null };
    }
    if (name === "finish_daily_report") {
      if (leases.get(key) !== args.p_token) return { data: false, error: null };
      leases.delete(key);
      if (args.p_report) {
        const row = { team_id: args.p_team_id, report_date: args.p_date, ...args.p_report as Row };
        if (rowIndex < 0) store.daily_reports.push(row);
        else store.daily_reports[rowIndex] = row;
      }
      return { data: true, error: null };
    }
    throw new Error(`Unexpected RPC: ${name}`);
  },
  from(table: string) {
    return {
      select(_cols: string, opts?: { count?: string; head?: boolean }) {
        const api = countApi(table);
        if (opts?.head && table !== "business_profiles") return api;
        if (table === "business_profiles") {
          return api;
        }
        if (table === "leads" && _cols === "estimated_value") return api;
        return api;
      },
      insert(row: Row) {
        (store[table] ?? (store[table] = [])).push(row);
        return Promise.resolve({ error: null });
      },
    };
  },
};

const moduleWithLoad = Module as unknown as { _load: (...args: unknown[]) => unknown };
const origLoad = moduleWithLoad._load;
moduleWithLoad._load = function (this: unknown, ...args: unknown[]) {
  const request = args[0] as string;
  if (request === "server-only") return {};
  if (request === "@/lib/supabase") {
    return { createServerClient: () => fakeClient, createBrowserClient: () => ({}) };
  }
  if (request === "@/lib/api-security") {
    const security = origLoad.apply(this, args) as Record<string, unknown>;
    return {
      ...security,
      requireApiTenantContext: async () => signedIn
        ? { ok: true, teamId: TEAM }
        : { ok: false, response: new Response(null, { status: 401 }) },
    };
  }
  if (request === "@/lib/ai/report-summary") {
    return {
      summarizeReport: async ({ teamId, stats }: { teamId: string; stats: Row }) => {
        aiCalls += 1;
        await pauseSummary?.();
        if (teamId === failTeam) throw new Error("fixture failure");
        return { summary: `Conversations: ${stats.total_conversations}.`, source: "fallback" };
      },
    };
  }
  return origLoad.apply(this, args);
};

async function main() {
  const { POST } = await import("@/app/api/internal/n8n/daily-report/route");

  const unauthorized = await POST(
    new Request("https://app.test/api/internal/n8n/daily-report", { method: "POST" }),
  );
  assert(unauthorized.status === 401, "missing token -> 401");

  const ok = await POST(
    new Request("https://app.test/api/internal/n8n/daily-report", {
      method: "POST",
      headers: { authorization: `Bearer ${TOKEN}` },
    }),
  );
  assert(ok.status === 200, `report -> 200, got ${ok.status} ${await ok.clone().text()}`);
  const body = (await ok.json()) as { success: boolean; saved: number };
  assert(body.success && body.saved === 1, "one tenant report saved");
  assert(store.daily_reports.length === 1, "daily_reports upserted");

  const { POST: scheduler } = await import("@/app/api/internal/scheduler/daily-report/route");
  const { POST: manual } = await import("@/app/api/report/route");
  const {
    catchUpDailyReports, reportDateInColombo, latestScheduledReportDate,
  } = await import("@/lib/reports/daily-buyback");
  const asClient = fakeClient as unknown as Parameters<typeof catchUpDailyReports>[0];

  assert.equal(reportDateInColombo(new Date("2026-12-01T18:29:59Z")), "2026-12-01");
  assert.equal(reportDateInColombo(new Date("2026-12-01T18:30:00Z")), "2026-12-02");
  assert.equal(latestScheduledReportDate(new Date("2026-12-02T02:29:59Z")), "2026-12-01");
  assert.equal(latestScheduledReportDate(new Date("2026-12-02T02:30:00Z")), "2026-12-02");

  const run = (token: string) => scheduler(new Request("https://app.test/api/internal/scheduler/daily-report", {
    method: "POST", headers: { authorization: `Bearer ${token}` },
  }));
  const manuallyRun = () => manual(new Request("https://app.test/api/report", { method: "POST" }));
  assert.equal((await run(TOKEN)).status, 401);
  assert.equal((await run(process.env.PEOPLE_MATCH_SCHEDULER_TOKEN!)).status, 401);
  assert.equal((await manuallyRun()).status, 401);

  store.business_profiles.push({ team_id: OTHER_TEAM, workspace_id: OTHER_TEAM, name: "Second" });
  store.conversations.push(
    { id: "prior", team_id: TEAM, received_at: "2026-11-29T18:30:00Z" },
    { id: "later", team_id: TEAM, received_at: "2026-11-30T18:30:00Z" },
  );
  due = [
    { team_id: OTHER_TEAM, report_date: "2026-11-30" },
    { team_id: TEAM, report_date: "2026-11-30" },
  ];
  failTeam = OTHER_TEAM;
  const backfill = await run(SCHEDULER_TOKEN);
  assert.equal(backfill.status, 502);
  const result = await backfill.json();
  assert.equal(result.saved, 1);
  assert.equal(result.failed, 1);
  const restored = store.daily_reports.find((row) => row.report_date === "2026-11-30");
  assert.equal(restored?.summary, "Conversations: 1.");
  assert.equal(restored?.messages_processed, 1);

  due = [{ team_id: TEAM, report_date: "2026-11-30" }];
  const beforeRepeatedTick = aiCalls;
  assert.equal((await run(SCHEDULER_TOKEN)).status, 200);
  assert.equal(aiCalls, beforeRepeatedTick);

  const today = reportDateInColombo();
  store.daily_reports.splice(0);
  due = [{ team_id: TEAM, report_date: today }];
  let entered!: () => void;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  let release!: () => void;
  const released = new Promise<void>((resolve) => { release = resolve; });
  pauseSummary = async () => { entered(); await released; };
  signedIn = true;
  const pendingManual = manuallyRun();
  await started;
  try {
    const duplicate = await catchUpDailyReports(asClient);
    assert.equal(duplicate.skipped, 1);
  } finally {
    release();
  }
  assert.equal((await pendingManual).status, 200);
  assert.deepEqual(store.daily_reports.map((row) => row.team_id), [TEAM]);

  console.log("daily_report_route.test.ts: all checks passed");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
