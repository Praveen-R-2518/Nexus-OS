import type {
  AlertRecord,
  HeartbeatRow,
  NativeWorkflowKey,
  QueueSnapshot,
  ReviewItem,
  WorkflowCounts,
  WorkflowOutcome,
} from "./types";

export type MonitoringState = {
  last_evaluated_at: string | null;
  last_external_heartbeat_at: string | null;
  last_external_heartbeat_ok: boolean | null;
  last_alert_dispatch_at: string | null;
  notifications_hour_window_start: string | null;
  notifications_hour_count: number;
};

export type RecordedRun = {
  workflow_key: NativeWorkflowKey;
  outcome: WorkflowOutcome;
  useful: boolean;
  http_status: number | null;
  duration_ms: number;
  error_code: string | null;
  counts: WorkflowCounts;
  enabled: boolean;
  cadence_seconds: number;
};

export interface MonitoringDb {
  ping(): Promise<boolean>;
  recordRun(run: RecordedRun): Promise<void>;
  listHeartbeats(): Promise<HeartbeatRow[]>;
  queueSnapshots(teamId?: string | null): Promise<QueueSnapshot[]>;
  reviewItems(teamId?: string | null, limit?: number): Promise<ReviewItem[]>;
  listAlerts(): Promise<AlertRecord[]>;
  upsertAlert(alert: AlertRecord): Promise<void>;
  getState(): Promise<MonitoringState>;
  updateState(patch: Partial<MonitoringState>): Promise<void>;
  cleanup(): Promise<{ runs_deleted: number; alerts_deleted: number }>;
  aiUsage(teamId?: string | null): Promise<{ calls: number; input_tokens: number; output_tokens: number }>;
  tenantsWithReview(): Promise<number>;
}
