export const NATIVE_WORKFLOW_KEYS = [
  "followups",
  "people-matching",
  "daily-report",
  "native-gmail",
  "gmail-import",
  "native-mailbox",
  "native-inbound",
  "native-outbound",
  "social-publication",
  "creative",
  "native-monitoring",
] as const;

export type NativeWorkflowKey = (typeof NATIVE_WORKFLOW_KEYS)[number];

export type WorkflowOutcome = "success" | "progress" | "empty" | "partial" | "failed" | "paused" | "disabled";

export type HealthState =
  | "healthy"
  | "idle"
  | "pending"
  | "disabled"
  | "missing_schedule"
  | "stalled"
  | "failed"
  | "partial"
  | "review"
  | "unknown";

export type AlertType =
  | "missed_heartbeat"
  | "repeated_failures"
  | "backlog_age"
  | "exhausted_retries"
  | "stuck_jobs"
  | "unknown_outcome"
  | "external_heartbeat";

export type WorkflowCounts = {
  claimed?: number;
  processed?: number;
  completed?: number;
  failed?: number;
  skipped?: number;
  retried?: number;
  parked?: number;
  lost?: number;
  recorded?: number;
  errors?: number;
  mailboxes?: number;
  saved?: number;
  committed?: number;
};

export type HeartbeatRow = {
  workflow_key: NativeWorkflowKey;
  enabled: boolean;
  cadence_seconds: number;
  last_attempt_at: string | null;
  last_success_at: string | null;
  last_empty_at: string | null;
  last_outcome: WorkflowOutcome | null;
  last_http_status: number | null;
  consecutive_failures: number;
  last_error_code: string | null;
  last_counts: WorkflowCounts;
  updated_at: string;
};

export type QueueSnapshot = {
  workflow_key: NativeWorkflowKey;
  pending: number;
  processing: number;
  failed: number;
  exhausted: number;
  expired_leases: number;
  needs_review: number;
  last_completed_at?: string | null;
  oldest_waiting_at: string | null;
  backlog_age_seconds: number | null;
};

export type ReviewItem = {
  workflow_key: NativeWorkflowKey;
  job_id: string;
  status: string;
  reason: string;
  age_seconds: number | null;
};

export type AlertRecord = {
  fingerprint: string;
  workflow_key: NativeWorkflowKey;
  team_id: string | null;
  alert_type: AlertType;
  status: "firing" | "resolved";
  severity: "warning" | "critical";
  summary: string;
  details: Record<string, unknown>;
  first_fired_at: string;
  last_fired_at: string;
  last_notified_at: string | null;
  notify_count: number;
  resolved_at: string | null;
  cooldown_until: string | null;
};

export type AlertNotification = {
  kind: "alert" | "recovery";
  fingerprint: string;
  workflow_key: NativeWorkflowKey;
  alert_type: AlertType;
  severity: "warning" | "critical";
  summary: string;
  details: Record<string, unknown>;
  fired_at: string;
};

export type WorkflowHealth = {
  workflow_key: NativeWorkflowKey;
  label: string;
  enabled: boolean;
  state: HealthState;
  last_attempt_at: string | null;
  last_success_at: string | null;
  last_outcome: WorkflowOutcome | null;
  consecutive_failures: number;
  queue: QueueSnapshot;
};

export type AiUsageSnapshot = {
  calls: number;
  input_tokens: number;
  output_tokens: number;
};

export type TenantHealthSnapshot = {
  generated_at: string;
  workflows: WorkflowHealth[];
  review_items: ReviewItem[];
  firing_alerts: Array<Pick<AlertRecord, "fingerprint" | "workflow_key" | "alert_type" | "severity" | "summary" | "last_fired_at">>;
  ai_usage: AiUsageSnapshot;
};

export type OperatorHealthSnapshot = TenantHealthSnapshot & {
  tenants_with_review: number;
  external_heartbeat_ok: boolean | null;
  last_evaluated_at: string | null;
};
