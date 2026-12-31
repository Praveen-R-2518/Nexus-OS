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

const snapshots: Record<string, unknown> = {
  [TEAM_A]: {
    generated_at: new Date().toISOString(),
    workflows: [],
    review_items: [{ workflow_key: "native-outbound", job_id: "job-a", status: "needs_review", reason: "unknown_delivery", age_seconds: 12 }],
    firing_alerts: [],
    ai_usage: { calls: 1, input_tokens: 10, output_tokens: 4 },
  },
  [TEAM_B]: {
    generated_at: new Date().toISOString(),
    workflows: [],
    review_items: [{ workflow_key: "native-outbound", job_id: "job-b", status: "needs_review", reason: "unknown_delivery", age_seconds: 9 }],
    firing_alerts: [],
    ai_usage: { calls: 0, input_tokens: 0, output_tokens: 0 },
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
    return { createServerClient: () => ({}) };
  }
  if (args[0] === "@/lib/monitoring/supabase-db") {
    return { createSupabaseMonitoringDb: () => ({}) };
  }
  if (args[0] === "@/lib/monitoring/snapshot") {
    return {
      buildTenantSnapshot: async (_db: unknown, teamId: string) => snapshots[teamId],
      buildOperatorSnapshot: async () => ({
        ...snapshots[TEAM_A] as object,
        tenants_with_review: 2,
        external_heartbeat_ok: true,
        last_evaluated_at: new Date().toISOString(),
        review_items: [
          ...(snapshots[TEAM_A] as { review_items: unknown[] }).review_items,
          ...(snapshots[TEAM_B] as { review_items: unknown[] }).review_items,
        ],
      }),
    };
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
  assert(operatorBody.tenants_with_review === 2, "operator sees cross-tenant review count");
  assert(operatorBody.review_items.length === 2, "operator sees both tenants");

  console.log("workflow_health_route.test.ts: all checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
