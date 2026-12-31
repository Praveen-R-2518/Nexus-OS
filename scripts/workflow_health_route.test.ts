/**
 * Tenant and operator workflow health route tests.
 * Run: npx tsx scripts/workflow_health_route.test.ts
 */
import Module from "node:module";

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`assertion failed: ${msg}`);
}

const TEAM_A = "11111111-1111-4111-8111-111111111111";
const TEAM_B = "22222222-2222-4222-8222-222222222222";

let currentTeamId: string | null = TEAM_A;
let currentEmail = "founder@example.test";
let tenantOk = true;

// Exercise the real snapshot builders and Supabase adapter at the HTTP boundary.
const review = [TEAM_A, TEAM_B].map((team, i) => ({
  workflow_key: "native-outbound", job_id: i ? "job-b" : "job-a",
  status: "needs_review", reason: "unknown_delivery", age_seconds: 12, team,
}));
const service = {
  rpc(name: string, args: { p_team_id: string | null }) {
    const scoped = review.filter(item => !args.p_team_id || item.team === args.p_team_id);
    if (name === "native_monitoring_review_items") return { data: scoped };
    if (name === "native_monitoring_queue_snapshots") return { data: [] };
    if (name === "native_monitoring_ai_usage") return { data: { calls: scoped.length, input_tokens: 0, output_tokens: 0 } };
    throw new Error("Unexpected RPC");
  },
  from(table: string) {
    return {
      select() {
        if (table === "native_workflow_alerts") return { data: [{
          fingerprint: "private-platform-alert", summary: "Operator only", status: "firing", team_id: null,
        }] };
        if (table === "native_workflow_heartbeats") return { data: [{
          workflow_key: "followups", last_outcome: "failed", consecutive_failures: 42,
        }] };
        const query = {
          data: table === "outbound_jobs" ? review.map(({team}) => ({team_id: team})) : [],
          eq: () => query,
          maybeSingle: () => ({ data: {} }),
        };
        return query;
      },
    };
  },
};

const loader = Module as unknown as { _load: (...args: unknown[]) => unknown };
const load = loader._load;
loader._load = function (...args: unknown[]) {
  if (args[0] === "server-only") return {};
  if (args[0] === "@/lib/api-security") {
    return {
      rateLimit: () => null,
      jsonError: (error: string, status: number) => Response.json({ error }, { status }),
      requireApiTenantContext: async () => {
        if (!tenantOk || !currentTeamId) {
          return { ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) };
        }
        return {
          ok: true,
          teamId: currentTeamId,
          user: { email: currentEmail },
          supabase: {},
          workspaceId: null,
        };
      },
    };
  }
  if (args[0] === "@/lib/supabase") {
    return { createServerClient: () => service };
  }
  return load.apply(this, args);
};

async function main() {
  process.env.NATIVE_MONITORING_OPERATOR_EMAILS = "ops@example.test";
  const { GET: tenantHealth } = await import("../app/api/workflow-health/route");
  const { GET: operatorHealth } = await import("../app/api/internal/monitoring/health/route");

  tenantOk = false;
  assert((await tenantHealth(new Request("https://app.test/api/workflow-health"))).status === 401, "unauthenticated health is 401");
  tenantOk = true;

  currentTeamId = TEAM_A;
  const teamA = await tenantHealth(new Request("https://app.test/api/workflow-health?team_id=" + TEAM_B));
  const bodyA = await teamA.json() as { review_items: Array<{ job_id: string }> };
  assert(teamA.status === 200, "tenant health succeeds");
  assert(bodyA.review_items[0]?.job_id === "job-a", "client-supplied team_id is ignored");

  assert(!JSON.stringify(bodyA).includes("Operator only"), "platform alerts stay private");
  assert(!JSON.stringify(bodyA).includes('"consecutive_failures":42'), "platform failures stay private");
  assert(!JSON.stringify(bodyA).includes(TEAM_B), "no cross-team data");

  currentTeamId = TEAM_B;
  const teamB = await tenantHealth(new Request("https://app.test/api/workflow-health"));
  const bodyB = await teamB.json() as { review_items: Array<{ job_id: string }> };
  assert(bodyB.review_items[0]?.job_id === "job-b", "second tenant sees only its review items");

  currentEmail = "founder@example.test";
  assert((await operatorHealth(new Request("https://app.test/api/internal/monitoring/health"))).status === 403, "non-operator is forbidden");

  currentEmail = "ops@example.test";
  const operator = await operatorHealth(new Request("https://app.test/api/internal/monitoring/health"));
  const operatorBody = await operator.json() as { tenants_with_review: number; review_items: unknown[] };
  assert(operator.status === 200, "operator health succeeds");
  assert(JSON.stringify(operatorBody).includes("Operator only"), "operator receives platform alerts");
  assert(JSON.stringify(operatorBody).includes('"consecutive_failures":42'), "operator receives platform failures");
  assert(operatorBody.tenants_with_review === 2, "operator sees cross-tenant review count");
  assert(operatorBody.review_items.length === 2, "operator sees both tenants");

  console.log("workflow_health_route.test.ts: all checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
