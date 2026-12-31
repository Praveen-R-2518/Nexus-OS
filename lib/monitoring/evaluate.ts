import { REPEATED_FAILURE_THRESHOLD, WORKFLOW_CATALOG, workflowEnabled } from "./catalog";
import { dueWork, missedHeartbeat } from "./sql";
import type {
  AlertType,
  HeartbeatRow,
  NativeWorkflowKey,
  QueueSnapshot,
  WorkflowHealth,
} from "./types";
import { NATIVE_WORKFLOW_KEYS } from "./types";

export type AlertCondition = {
  fingerprint: string;
  workflow_key: NativeWorkflowKey;
  team_id: string | null;
  alert_type: AlertType;
  severity: "warning" | "critical";
  summary: string;
  details: Record<string, unknown>;
};

const EMPTY_QUEUE = (key: NativeWorkflowKey): QueueSnapshot => ({
  workflow_key: key,
  pending: 0,
  processing: 0,
  failed: 0,
  exhausted: 0,
  expired_leases: 0,
  needs_review: 0,
  oldest_waiting_at: null,
  backlog_age_seconds: null,
});

export function evaluateWorkflowHealth(
  key: NativeWorkflowKey,
  heartbeat: HeartbeatRow | undefined,
  queue: QueueSnapshot | undefined,
  now: Date,
  enabled = workflowEnabled(key),
  tenantView = false,
): WorkflowHealth {
  const catalog = WORKFLOW_CATALOG[key];
  const snapshot = queue ?? EMPTY_QUEUE(key);
  let state: WorkflowHealth["state"] = "unknown";

  if (!enabled) state = "disabled";
  else if (snapshot.needs_review > 0) state = "review";
  else if ((heartbeat?.consecutive_failures ?? 0) >= REPEATED_FAILURE_THRESHOLD || heartbeat?.last_outcome === "failed") state = "failed";
  else if (heartbeat?.last_outcome === "partial" || snapshot.failed > 0) state = "partial";
  else if (snapshot.expired_leases > 0 || (!tenantView && missedHeartbeat(key, heartbeat?.last_attempt_at ?? null, snapshot, now))) {
    state = snapshot.expired_leases > 0 ? "stalled" : (heartbeat?.last_attempt_at ? "stalled" : "missing_schedule");
  } else if ((snapshot.backlog_age_seconds ?? 0) > catalog.backlogAfterSeconds) {
    state = "stalled";
  } else if (dueWork(snapshot)) {
    state = "pending";
  } else if (tenantView && snapshot.last_completed_at) {
    state = "healthy";
  } else if (!dueWork(snapshot) && (heartbeat?.last_outcome === "empty" || heartbeat?.last_outcome === "progress" || heartbeat?.last_outcome === "paused" || !heartbeat?.last_attempt_at)) {
    state = "idle";
  } else if (heartbeat?.last_success_at || heartbeat?.last_outcome === "success" || heartbeat?.last_outcome === "empty") {
    state = "healthy";
  }

  return {
    workflow_key: key,
    label: catalog.label,
    enabled,
    state,
    last_attempt_at: heartbeat?.last_attempt_at ?? null,
    last_success_at: tenantView ? snapshot.last_completed_at ?? null : heartbeat?.last_success_at ?? null,
    last_outcome: heartbeat?.last_outcome ?? null,
    consecutive_failures: heartbeat?.consecutive_failures ?? 0,
    queue: snapshot,
  };
}

export function collectAlertConditions(
  health: WorkflowHealth[],
  now: Date,
  externalHeartbeatOk: boolean | null,
  tenantView = false,
): AlertCondition[] {
  const conditions: AlertCondition[] = [];
  for (const workflow of health) {
    if (!workflow.enabled) continue;
    const catalog = WORKFLOW_CATALOG[workflow.workflow_key];
    if (!tenantView && missedHeartbeat(workflow.workflow_key, workflow.last_attempt_at, workflow.queue, now)) {
      conditions.push(condition(workflow, "missed_heartbeat", "critical",
        `${workflow.label} missed its expected run`,
        { last_attempt_at: workflow.last_attempt_at, pending: workflow.queue.pending }));
    }
    if (workflow.consecutive_failures >= REPEATED_FAILURE_THRESHOLD) {
      conditions.push(condition(workflow, "repeated_failures", "critical",
        `${workflow.label} failed ${workflow.consecutive_failures} times in a row`,
        { consecutive_failures: workflow.consecutive_failures, last_outcome: workflow.last_outcome }));
    }
    if ((workflow.queue.backlog_age_seconds ?? 0) > catalog.backlogAfterSeconds) {
      conditions.push(condition(workflow, "backlog_age", "warning",
        `${workflow.label} backlog is older than ${catalog.backlogAfterSeconds} seconds`,
        { backlog_age_seconds: workflow.queue.backlog_age_seconds, pending: workflow.queue.pending }));
    }
    if (workflow.queue.exhausted > 0) {
      conditions.push(condition(workflow, "exhausted_retries", "critical",
        `${workflow.label} has ${workflow.queue.exhausted} jobs with exhausted retries`,
        { exhausted: workflow.queue.exhausted }));
    }
    if (workflow.queue.expired_leases > 0) {
      conditions.push(condition(workflow, "stuck_jobs", "critical",
        `${workflow.label} has ${workflow.queue.expired_leases} expired worker leases`,
        { expired_leases: workflow.queue.expired_leases }));
    }
    if (workflow.queue.needs_review > 0) {
      conditions.push(condition(workflow, "unknown_outcome", "critical",
        `${workflow.label} has ${workflow.queue.needs_review} outcomes that need manual review`,
        { needs_review: workflow.queue.needs_review }));
    }
  }
  if (externalHeartbeatOk === false) {
    conditions.push({
      fingerprint: "external_heartbeat:native-monitoring:platform",
      workflow_key: "native-monitoring",
      team_id: null,
      alert_type: "external_heartbeat",
      severity: "critical",
      summary: "External heartbeat ping failed",
      details: {},
    });
  }
  return conditions;
}

function condition(
  workflow: WorkflowHealth,
  alertType: AlertType,
  severity: "warning" | "critical",
  summary: string,
  details: Record<string, unknown>,
): AlertCondition {
  return {
    fingerprint: `${alertType}:${workflow.workflow_key}:platform`,
    workflow_key: workflow.workflow_key,
    team_id: null,
    alert_type: alertType,
    severity,
    summary,
    details,
  };
}

export function evaluateAll(
  heartbeats: HeartbeatRow[],
  queues: QueueSnapshot[],
  now: Date,
  tenantView = false,
): WorkflowHealth[] {
  const heartbeatMap = new Map(heartbeats.map((row) => [row.workflow_key, row]));
  const queueMap = new Map(queues.map((row) => [row.workflow_key, row]));
  return NATIVE_WORKFLOW_KEYS.filter(key => !tenantView || key !== "native-monitoring").map(key =>
    evaluateWorkflowHealth(key, tenantView ? undefined : heartbeatMap.get(key), queueMap.get(key), now,
      workflowEnabled(key), tenantView));
}
