"use client";

import { AlertTriangle, CheckCircle2, Clock3, PauseCircle } from "lucide-react";
import { ExecutiveEmptyState } from "@/components/ui/ExecutiveEmptyState";
import { Spinner } from "@/components/ui/Spinner";
import { TableScrollHint } from "@/components/ui/TableScrollHint";
import type { HealthState, TenantHealthSnapshot } from "@/lib/monitoring/types";
import { cn } from "@/lib/utils";

const STATE_LABEL: Record<HealthState, string> = {
  healthy: "Healthy",
  idle: "Idle",
  pending: "In queue",
  disabled: "Disabled",
  missing_schedule: "Missing schedule",
  stalled: "Stalled",
  failed: "Failed",
  partial: "Partial",
  review: "Needs review",
  unknown: "Unknown",
};

function stateTone(state: HealthState): string {
  switch (state) {
    case "healthy":
    case "idle":
      return "border-status-positive-border bg-status-positive-surface text-status-positive";
    case "pending":
    case "disabled":
      return "border-border-strong bg-surface-muted text-muted";
    case "partial":
    case "review":
    case "missing_schedule":
      return "border-status-warning-border bg-status-warning-surface text-status-warning";
    default:
      return "border-status-critical-border bg-status-critical-surface text-status-critical";
  }
}

function formatWhen(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

function formatAge(seconds: number | null): string {
  if (seconds == null) return "—";
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  return `${Math.round(seconds / 3600)}h`;
}

export function WorkflowHealthPanel({
  data,
  isPending,
  error,
}: {
  data: TenantHealthSnapshot | undefined;
  isPending: boolean;
  error: string | null;
}) {
  if (isPending) {
    return (
      <div className="flex min-h-[12rem] flex-col items-center justify-center gap-3 app-glass-card rounded-xl">
        <Spinner className="h-6 w-6" label="Loading workflow health" />
        <p className="font-mono text-xs uppercase tracking-widest text-muted">Loading workflow health…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="border border-status-critical-border bg-status-critical-surface px-4 py-3 font-mono text-sm text-status-critical" role="alert">
        {error}
      </div>
    );
  }

  if (!data) {
    return (
      <ExecutiveEmptyState
        title="Workflow health is unavailable"
        description="Refresh this page after monitoring has recorded at least one native worker run."
        icon={<AlertTriangle className="shrink-0" aria-hidden />}
        className="app-glass-card"
      />
    );
  }

  const disabledCount = data.workflows.filter((workflow) => workflow.state === "disabled").length;

  return (
    <section className="space-y-4" aria-labelledby="workflow-health-heading">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="workflow-health-heading" className="text-lg font-semibold text-atmospheric-grey">
            Native workflow health
          </h2>
          <p className="mt-1 text-sm text-muted">
            Last successful completion, queue age, and jobs that need a person to review them.
            A dash means no completion time is available for this workspace.
          </p>
        </div>
        <p className="font-mono text-xs text-muted">Updated {formatWhen(data.generated_at)}</p>
      </div>

      {disabledCount === data.workflows.length ? (
        <ExecutiveEmptyState
          title="Native workflows are disabled"
          description="Scheduler tokens and cutover flags are off in this environment. Health stays visible so a missing schedule is not mistaken for a healthy idle worker."
          icon={<PauseCircle className="shrink-0" aria-hidden />}
          className="app-glass-card"
        />
      ) : null}

      <div className="app-glass-card min-w-0 overflow-hidden rounded-xl">
        <TableScrollHint>
          <table className="min-w-full text-sm">
            <thead className="bg-glass/60">
              <tr className="hairline-b">
                <th scope="col" className="px-4 py-3 text-left font-mono text-[10px] font-bold uppercase tracking-widest text-muted">Workflow</th>
                <th scope="col" className="px-4 py-3 text-left font-mono text-[10px] font-bold uppercase tracking-widest text-muted">Health</th>
                <th scope="col" className="px-4 py-3 text-left font-mono text-[10px] font-bold uppercase tracking-widest text-muted">Last success</th>
                <th scope="col" className="px-4 py-3 text-left font-mono text-[10px] font-bold uppercase tracking-widest text-muted">Queue</th>
                <th scope="col" className="px-4 py-3 text-left font-mono text-[10px] font-bold uppercase tracking-widest text-muted">Backlog age</th>
                <th scope="col" className="px-4 py-3 text-left font-mono text-[10px] font-bold uppercase tracking-widest text-muted">Failures / review</th>
              </tr>
            </thead>
            <tbody>
              {data.workflows.map((workflow) => (
                <tr key={workflow.workflow_key} className="hairline-b last:border-b-0">
                  <td className="whitespace-nowrap px-4 py-3 text-atmospheric-grey">{workflow.label}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <span className={cn("inline-flex min-h-[1.5rem] items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", stateTone(workflow.state))}>
                      {workflow.state === "healthy" || workflow.state === "idle" ? <CheckCircle2 className="h-3 w-3" aria-hidden /> : <Clock3 className="h-3 w-3" aria-hidden />}
                      {STATE_LABEL[workflow.state]}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-muted">{formatWhen(workflow.last_success_at)}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-muted">
                    {workflow.queue.pending} waiting · {workflow.queue.processing} running
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-muted">{formatAge(workflow.queue.backlog_age_seconds)}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-muted">
                    {workflow.queue.failed} failed · {workflow.queue.exhausted} exhausted · {workflow.queue.needs_review} review
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScrollHint>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="app-glass-card rounded-xl p-4">
          <h3 className="text-sm font-semibold text-atmospheric-grey">Jobs requiring review</h3>
          {data.review_items.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No unknown deliveries, failed inbound stages, or exhausted People jobs for this workspace.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {data.review_items.map((item) => (
                <li key={`${item.workflow_key}-${item.job_id}`} className="rounded-lg border border-border-strong bg-surface-muted px-3 py-2 text-sm">
                  <p className="font-medium text-atmospheric-grey">{item.workflow_key}</p>
                  <p className="font-mono text-xs text-muted">{item.job_id} · {item.reason} · {formatAge(item.age_seconds)}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="app-glass-card rounded-xl p-4">
          <h3 className="text-sm font-semibold text-atmospheric-grey">Open alerts and AI usage</h3>
          {data.firing_alerts.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No firing workflow alerts.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {data.firing_alerts.map((alert) => (
                <li key={alert.fingerprint} className="rounded-lg border border-status-warning-border bg-status-warning-surface px-3 py-2 text-sm text-status-warning">
                  {alert.summary}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 font-mono text-xs text-muted">
            Last 24h AI usage: {data.ai_usage.calls} calls · {data.ai_usage.input_tokens} in · {data.ai_usage.output_tokens} out
          </p>
        </div>
      </div>
    </section>
  );
}
