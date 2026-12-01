import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { summarizeReport } from "@/lib/ai/report-summary";

const REPORT_TZ = "Asia/Colombo";

export type DailyReportRunResult = {
  tenants: number;
  saved: number;
  failed: number;
  skipped: number;
};

export function reportDateInColombo(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: REPORT_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function startOfReportDayIso(reportDate: string): string {
  return `${reportDate}T00:00:00+05:30`;
}

function shiftReportDate(reportDate: string, days: number): string {
  const date = new Date(`${reportDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function latestScheduledReportDate(now = new Date()): string {
  const date = reportDateInColombo(now);
  const hour = Number(new Intl.DateTimeFormat("en-GB", {
    timeZone: REPORT_TZ,
    hour: "2-digit",
    hourCycle: "h23",
  }).format(now));
  return hour >= 8 ? date : shiftReportDate(date, -1);
}

type Tenant = { team_id: string; workspace_id: string | null; name: string | null };

/**
 * Build and persist today's Buy-Back report for every tenant (or one team when teamId is set).
 * n8n must not query conversations/leads/followups via Supabase REST.
 */
export async function runDailyBuyBackReports(
  supabase: SupabaseClient,
  opts?: { teamId?: string | null; reportDate?: string; refresh?: boolean },
): Promise<DailyReportRunResult> {
  const reportDate = opts?.reportDate ?? reportDateInColombo();
  const sinceIso = startOfReportDayIso(reportDate);
  const untilIso = startOfReportDayIso(shiftReportDate(reportDate, 1));

  let tenantQuery = supabase
    .from("business_profiles")
    .select("team_id, workspace_id, name")
    .not("team_id", "is", null)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (opts?.teamId) {
    tenantQuery = tenantQuery.eq("team_id", opts.teamId);
  }
  const { data: profiles, error: profileErr } = await tenantQuery;
  if (profileErr) throw new Error(profileErr.message);

  const seen = new Set<string>();
  const tenants: Tenant[] = [];
  for (const row of profiles ?? []) {
    const teamId = typeof row.team_id === "string" ? row.team_id : null;
    if (!teamId || seen.has(teamId)) continue;
    seen.add(teamId);
    tenants.push({
      team_id: teamId,
      workspace_id: typeof row.workspace_id === "string" ? row.workspace_id : null,
      name: typeof row.name === "string" ? row.name : null,
    });
  }

  let saved = 0;
  let failed = 0;
  let skipped = 0;

  for (const tenant of tenants) {
    let claimToken: string | null = null;
    try {
      const claim = await supabase.rpc("claim_daily_report", {
        p_team_id: tenant.team_id,
        p_date: reportDate,
        p_refresh: opts?.refresh ?? true,
      });
      if (claim.error) throw new Error(claim.error.message);
      if (typeof claim.data !== "string") {
        skipped += 1;
        continue;
      }
      claimToken = claim.data;

      const { count: totalConversations, error: convErr } = await supabase
        .from("conversations")
        .select("id", { count: "exact", head: true })
        .eq("team_id", tenant.team_id)
        .gte("received_at", sinceIso)
        .lt("received_at", untilIso);
      if (convErr) throw new Error(convErr.message);

      const { count: hotLeadsCount, error: hotErr } = await supabase
        .from("leads")
        .select("id", { count: "exact", head: true })
        .eq("team_id", tenant.team_id)
        .eq("urgency", "high")
        .in("status", ["new", "in_progress", "awaiting_reply"])
        .lt("created_at", untilIso);
      if (hotErr) throw new Error(hotErr.message);

      const { count: churnRisksCount, error: churnErr } = await supabase
        .from("leads")
        .select("id", { count: "exact", head: true })
        .eq("team_id", tenant.team_id)
        .eq("risk_type", "churn_risk")
        .lt("created_at", untilIso);
      if (churnErr) throw new Error(churnErr.message);

      const { count: repliesDrafted, error: draftErr } = await supabase
        .from("reply_drafts")
        .select("id", { count: "exact", head: true })
        .eq("team_id", tenant.team_id)
        .gte("created_at", sinceIso)
        .lt("created_at", untilIso);
      if (draftErr) throw new Error(draftErr.message);

      const { count: followupsScheduled, error: fuErr } = await supabase
        .from("followups")
        .select("id", { count: "exact", head: true })
        .eq("team_id", tenant.team_id)
        .eq("status", "pending")
        .lt("created_at", untilIso);
      if (fuErr) throw new Error(fuErr.message);

      const { data: revenueRows, error: revErr } = await supabase
        .from("leads")
        .select("estimated_value")
        .eq("team_id", tenant.team_id)
        .neq("status", "replied")
        .lt("created_at", untilIso);
      if (revErr) throw new Error(revErr.message);

      const revenueAtRisk = Math.round(
        (revenueRows ?? []).reduce((sum, item) => {
          const n = Number((item as { estimated_value?: unknown }).estimated_value);
          return sum + (Number.isFinite(n) ? n : 0);
        }, 0),
      );
      const drafted = repliesDrafted ?? 0;
      const followups = followupsScheduled ?? 0;
      const hoursSaved = Math.round((((drafted * 12) + (followups * 8)) / 60) * 10) / 10;
      const stats = {
        business_name: tenant.name ?? "the business",
        date: reportDate,
        total_conversations: totalConversations ?? 0,
        hot_leads_count: hotLeadsCount ?? 0,
        churn_risks_count: churnRisksCount ?? 0,
        replies_drafted: drafted,
        followups_scheduled: followups,
        revenue_at_risk: revenueAtRisk,
        hours_saved: hoursSaved,
      };

      const { summary } = await summarizeReport({
        stats,
        style: "brief",
        teamId: tenant.team_id,
        workspaceId: tenant.workspace_id,
        supabase,
        timeoutMs: 20_000,
      });

      const { error: saveError, data: finished } = await supabase.rpc("finish_daily_report", {
        p_team_id: tenant.team_id,
        p_date: reportDate,
        p_token: claimToken,
        p_report: {
          workspace_id: tenant.workspace_id,
          revenue_at_risk: revenueAtRisk,
          hot_leads_count: stats.hot_leads_count,
          churn_risks_count: stats.churn_risks_count,
          replies_drafted: drafted,
          followups_scheduled: followups,
          hours_saved: hoursSaved,
          messages_processed: stats.total_conversations,
          summary,
          summary_text: summary,
        },
      });
      if (saveError || !finished) throw new Error(saveError?.message ?? "Report lease lost");
      claimToken = null;
      saved += 1;

      await supabase.from("workflow_logs").insert({
        team_id: tenant.team_id,
        workspace_id: tenant.workspace_id,
        workflow_name: "daily_report",
        step: "report_saved",
        result: "success",
        payload: {
          date: reportDate,
          revenue_at_risk: revenueAtRisk,
          hours_saved: hoursSaved,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      if (claimToken) {
        await supabase.rpc("finish_daily_report", {
          p_team_id: tenant.team_id, p_date: reportDate, p_token: claimToken, p_report: null,
        });
      }
      failed += 1;
      await supabase.from("workflow_logs").insert({
        team_id: tenant.team_id,
        workspace_id: tenant.workspace_id,
        workflow_name: "daily_report",
        step: "report_failed",
        result: "error",
        payload: { date: reportDate },
        error: err instanceof Error ? err.message.slice(0, 2000) : "report failed",
        timestamp: new Date().toISOString(),
      });
    }
  }

  return { tenants: tenants.length, saved, failed, skipped };
}


export async function catchUpDailyReports(
  supabase: SupabaseClient,
  now = new Date(),
): Promise<DailyReportRunResult> {
  const { data, error } = await supabase.rpc("pending_daily_reports", {
    p_latest_date: latestScheduledReportDate(now),
  });
  if (error) throw new Error(error.message);

  const totals: DailyReportRunResult = { tenants: 0, saved: 0, failed: 0, skipped: 0 };
  const deadline = Date.now() + 80_000;
  for (const row of (data ?? []).slice(0, 3)) {
    if (Date.now() >= deadline) break;
    try {
      const result = await runDailyBuyBackReports(supabase, {
        teamId: row.team_id,
        reportDate: row.report_date,
        refresh: false,
      });
      totals.tenants += result.tenants;
      totals.saved += result.saved;
      totals.skipped += result.skipped;
      totals.failed += result.failed;
    } catch {
      totals.failed += 1;
      console.error("[daily-report scheduler] report failed", { teamId: row.team_id, date: row.report_date });
    }
  }
  return totals;
}
