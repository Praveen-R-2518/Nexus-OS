import { NextResponse } from "next/server";
import { jsonError, rateLimit, requireApiTenantContext } from "@/lib/api-security";
import { isMonitoringOperator } from "@/lib/monitoring/operator";
import { createSupabaseMonitoringDb } from "@/lib/monitoring/supabase-db";
import { buildOperatorSnapshot } from "@/lib/monitoring/snapshot";
import { createServerClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const limited = rateLimit(request, "api:internal:monitoring:health", 20, 60_000);
  if (limited) return limited;

  const tenant = await requireApiTenantContext();
  if (!tenant.ok) return tenant.response;
  if (!isMonitoringOperator(tenant.user)) return jsonError("Forbidden", 403);

  try {
    const snapshot = await buildOperatorSnapshot(createSupabaseMonitoringDb(createServerClient()));
    return NextResponse.json(snapshot);
  } catch {
    return NextResponse.json({ error: "Operator health is unavailable" }, { status: 503 });
  }
}
