import { WORKFLOW_CATALOG } from "./catalog";
import type { NativeWorkflowKey, QueueSnapshot, ReviewItem } from "./types";

export type SqlClient = {
  query: (text: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>;
};

function parseJson<T>(value: unknown, fallback: T): T {
  if (value == null) return fallback;
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value as T;
}

export async function queryQueueSnapshots(
  sql: SqlClient,
  teamId: string | null,
): Promise<QueueSnapshot[]> {
  const { rows } = await sql.query(
    "select public.native_monitoring_queue_snapshots($1::uuid) as snapshots",
    [teamId],
  );
  return parseJson<QueueSnapshot[]>(rows[0]?.snapshots, []);
}

export async function queryReviewItems(
  sql: SqlClient,
  teamId: string | null,
  limit = 25,
): Promise<ReviewItem[]> {
  const { rows } = await sql.query(
    "select public.native_monitoring_review_items($1::uuid, $2::int) as items",
    [teamId, limit],
  );
  return parseJson<ReviewItem[]>(rows[0]?.items, []);
}

export function dueWork(snapshot: QueueSnapshot): boolean {
  return snapshot.pending > 0 || snapshot.processing > 0 || snapshot.expired_leases > 0;
}

export function missedHeartbeat(
  key: NativeWorkflowKey,
  lastAttemptAt: string | null,
  snapshot: QueueSnapshot,
  now: Date,
): boolean {
  const catalog = WORKFLOW_CATALOG[key];
  if (!catalog.scheduled) return false;
  // Cron intentionally skips idle queues. Give newly due work a full grace
  // period even when the last worker attempt was days ago.
  if (key !== "native-monitoring" && (snapshot.pending === 0 ||
    (snapshot.backlog_age_seconds ?? 0) < catalog.missedAfterSeconds)) return false;
  if (!lastAttemptAt) return true;
  return now.getTime() - Date.parse(lastAttemptAt) > catalog.missedAfterSeconds * 1000;
}
