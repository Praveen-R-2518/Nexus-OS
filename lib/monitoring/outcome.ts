import type { NativeWorkflowKey, WorkflowCounts, WorkflowOutcome } from "./types";

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function interpretSchedulerResult(
  workflow: NativeWorkflowKey,
  httpStatus: number,
  body: Record<string, unknown> | null,
): { outcome: WorkflowOutcome; useful: boolean; counts: WorkflowCounts; errorCode: string | null } {
  if (body?.status === "paused") {
    return { outcome: "paused", useful: false, counts: {}, errorCode: null };
  }
  // Daily reports and People return 502 even for a mixed batch.
  if ((workflow === "daily-report" || workflow === "people-matching")
    && num(body?.failed) > 0 && num(workflow === "daily-report" ? body?.saved : body?.completed) > 0) {
    return { outcome: "partial", useful: true, counts: extractCounts(body), errorCode: "partial_failure" };
  }
  if (httpStatus >= 500 || body?.success === false || typeof body?.error === "string") {
    return {
      outcome: "failed",
      useful: false,
      counts: extractCounts(body),
      errorCode: typeof body?.error === "string" ? "worker_failed" : `http_${httpStatus}`,
    };
  }
  if (httpStatus !== 200 || !body) {
    return { outcome: "failed", useful: false, counts: {}, errorCode: `http_${httpStatus}` };
  }

  const counts = extractCounts(body);
  if (workflow === "native-inbound") {
    const committed = num(body.committed);
    const retried = num(body.retried);
    const parked = num(body.parked);
    const lost = num(body.lost);
    if (parked > 0) {
      return { outcome: committed ? "partial" : "failed", useful: committed > 0, counts, errorCode: "parked" };
    }
    if (lost > 0 || retried > 0) {
      return { outcome: "partial", useful: committed > 0, counts, errorCode: lost > 0 ? "lost" : "retried" };
    }
    if (committed === 0) return { outcome: "empty", useful: false, counts, errorCode: null };
    if (!num(body.completed)) return { outcome: "progress", useful: true, counts, errorCode: null };
    return { outcome: "success", useful: true, counts, errorCode: null };
  }

  if (workflow === "daily-report") {
    if (num(body.failed) > 0) return { outcome: "failed", useful: false, counts, errorCode: "partial_failure" };
    if (num(body.saved) === 0) return { outcome: "empty", useful: false, counts, errorCode: null };
    return { outcome: "success", useful: true, counts, errorCode: null };
  }

  if (workflow === "creative") {
    if (httpStatus >= 400) return { outcome: "failed", useful: false, counts, errorCode: `http_${httpStatus}` };
    return { outcome: "success", useful: true, counts, errorCode: null };
  }

  const failed = num(counts.failed) + num(counts.errors) + num(counts.lost) + num(counts.retried);
  const usefulWork = num(counts.processed) + num(counts.completed) + num(counts.recorded)
    + num(counts.saved) + num(counts.claimed) + num(counts.mailboxes) + num(counts.committed)
    + (body.claimed === true ? 1 : 0)
    + (typeof body.outcome === "string" && !["empty", "retry"].includes(body.outcome) ? 1 : 0);

  if (workflow === "native-outbound") {
    const outcome = typeof body.outcome === "string" ? body.outcome : "empty";
    if (body.autopilot === "review") return { outcome: "partial", useful: outcome === "sent", counts, errorCode: "review" };
    if (outcome === "empty" && body.reconciled === true) return { outcome: "success", useful: true, counts, errorCode: null };
    if (outcome === "empty" && body.autopilot === "queued") return { outcome: "progress", useful: true, counts, errorCode: null };
    if (outcome === "empty") return { outcome: "empty", useful: false, counts, errorCode: null };
    if (outcome === "sent") return { outcome: "success", useful: true, counts, errorCode: null };
    return { outcome: "partial", useful: false, counts, errorCode: outcome };
  }

  if (workflow === "social-publication") {
    const outcome = typeof body.outcome === "string" ? body.outcome : "empty";
    if (outcome === "empty" && num(body.postsQueued) === 0) {
      return { outcome: "empty", useful: false, counts, errorCode: null };
    }
    if (outcome === "published") return { outcome: "success", useful: true, counts, errorCode: null };
    if (outcome === "unknown") return { outcome: "partial", useful: false, counts, errorCode: "unknown" };
    if (outcome === "empty" || outcome === "waiting") {
      return { outcome: "progress", useful: true, counts, errorCode: null };
    }
    return { outcome: "partial", useful: false, counts, errorCode: outcome };
  }

  if (workflow === "gmail-import") {
    if (body.claimed === false) return { outcome: "empty", useful: false, counts, errorCode: null };
    if (body.completed === true) return { outcome: "success", useful: true, counts, errorCode: null };
    if (body.outcome === "page_done" || body.outcome === "yielded") {
      return { outcome: "progress", useful: true, counts, errorCode: null };
    }
    return { outcome: "partial", useful: num(body.recorded) > 0, counts, errorCode: "import_incomplete" };
  }

  if (failed > 0 && usefulWork > 0) {
    return { outcome: "partial", useful: true, counts, errorCode: "partial_failure" };
  }
  if (failed > 0) {
    return { outcome: "partial", useful: false, counts, errorCode: "partial_failure" };
  }
  if (workflow === "people-matching" && num(counts.claimed) && !num(counts.completed)) {
    return { outcome: "progress", useful: true, counts, errorCode: null };
  }
  if (workflow === "followups" && !num(counts.processed)) {
    return { outcome: "empty", useful: false, counts, errorCode: null };
  }
  if (usefulWork === 0) {
    return { outcome: "empty", useful: false, counts, errorCode: null };
  }
  return { outcome: "success", useful: true, counts, errorCode: null };
}

function extractCounts(body: Record<string, unknown> | null): WorkflowCounts {
  if (!body) return {};
  return {
    claimed: num(body.claimed),
    processed: num(body.processed),
    completed: num(body.completed),
    failed: num(body.failed),
    skipped: num(body.skipped),
    retried: num(body.retried),
    parked: num(body.parked),
    lost: num(body.lost),
    recorded: num(body.recorded),
    errors: num(body.errors),
    mailboxes: num(body.mailboxes),
    saved: num(body.saved),
    committed: num(body.committed),
  };
}
