import { NextResponse } from "next/server";
import { rateLimit, requireApiTenantContext } from "@/lib/api-security";
import { createSupabaseMonitoringDb } from "@/lib/monitoring/supabase-db";
import { buildTenantSnapshot } from "@/lib/monitoring/snapshot";
import { createServerClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const limited = rateLimit(request, "api:workflow-health:get", 30, 60_000);
  if (limited) return limited;

  const tenant = await requireApiTenantContext();
  if (!tenant.ok) return tenant.response;

  try {
    const snapshot = await buildTenantSnapshot(
      createSupabaseMonitoringDb(createServerClient()),
      tenant.teamId,
    );
    return NextResponse.json(snapshot);
  } catch {
    return NextResponse.json({ error: "Workflow health is unavailable" }, { status: 503 });
  }
}
