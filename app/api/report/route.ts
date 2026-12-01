import { NextResponse } from "next/server";
import { rateLimitDurable, requireApiTenantContext } from "@/lib/api-security";
import { runDailyBuyBackReports } from "@/lib/reports/daily-buyback";
import { createServerClient } from "@/lib/supabase";
import type { DailyReport } from "@/types";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

type DailyReportRow = {
  id: string;
  team_id?: string | null;
  workspace_id?: string | null;
  report_date: string;
  summary?: string | null;
  revenue_at_risk?: number | null;
  hot_leads_count?: number | null;
  churn_risks_count?: number | null;
  replies_drafted?: number | null;
  followups_scheduled?: number | null;
  hours_saved?: number | null;
  created_at: string;
};

function mapDailyReport(row: DailyReportRow): DailyReport {
  const hotLeads = Number(row.hot_leads_count ?? 0);
  const churnRisks = Number(row.churn_risks_count ?? 0);
  const repliesDrafted = Number(row.replies_drafted ?? 0);

  return {
    id: row.id,
    team_id: row.team_id,
    workspace_id: row.workspace_id,
    report_date: row.report_date,
    summary_text: (row.summary ?? "").trim(),
    total_revenue_at_risk: Number(row.revenue_at_risk ?? 0),
    messages_processed: hotLeads + churnRisks + repliesDrafted,
    drafts_approved: repliesDrafted,
    created_at: row.created_at,
  };
}

export async function GET() {
  const tenant = await requireApiTenantContext();
  if (!tenant.ok) return tenant.response;

  const { supabase, teamId } = tenant;

  const { data, error } = await supabase
    .from("daily_reports")
    .select("*")
    .eq("team_id", teamId)
    .order("report_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!data) {
    return NextResponse.json({ report: null });
  }

  const report = mapDailyReport(data as DailyReportRow);

  return NextResponse.json({
    report,
    generated_at: report.created_at,
  });
}


export async function POST(request: Request) {
  const tenant = await requireApiTenantContext();
  if (!tenant.ok) return tenant.response;

  const limited = await rateLimitDurable(request, "api:report:generate", 3, 60 * 60_000, {
    key: tenant.teamId,
  });
  if (limited) return limited;

  try {
    const result = await runDailyBuyBackReports(createServerClient(), { teamId: tenant.teamId });
    return NextResponse.json(result, { status: result.failed ? 502 : 200 });
  } catch {
    return NextResponse.json({ error: "Failed to build daily report" }, { status: 502 });
  }
}
