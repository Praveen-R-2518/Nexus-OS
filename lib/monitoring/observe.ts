import "server-only";

import { NextResponse } from "next/server";
import { createServerClient } from "@/lib/supabase";
import { WORKFLOW_CATALOG, workflowEnabled } from "./catalog";
import { interpretSchedulerResult } from "./outcome";
import { safeErrorCode } from "./redact";
import { createSupabaseMonitoringDb } from "./supabase-db";
import type { NativeWorkflowKey } from "./types";

export async function recordObservedRun(
  workflow: NativeWorkflowKey,
  httpStatus: number,
  body: Record<string, unknown> | null,
  durationMs: number,
): Promise<void> {
  try {
    const interpreted = interpretSchedulerResult(workflow, httpStatus, body);
    const db = createSupabaseMonitoringDb(createServerClient());
    await db.recordRun({
      workflow_key: workflow,
      outcome: interpreted.outcome,
      useful: interpreted.useful,
      http_status: httpStatus,
      duration_ms: durationMs,
      error_code: safeErrorCode(interpreted.errorCode),
      counts: interpreted.counts,
      enabled: workflowEnabled(workflow),
      cadence_seconds: WORKFLOW_CATALOG[workflow].cadenceSeconds,
    });
  } catch {
    // Monitoring must never change the business result of a worker.
  }
}

export async function observeSchedulerResponse(
  workflow: NativeWorkflowKey,
  startedAt: number,
  response: NextResponse,
): Promise<NextResponse> {
  try {
    const clone = response.clone();
    const body = await clone.json().catch(() => null);
    await recordObservedRun(
      workflow,
      response.status,
      body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : null,
      Date.now() - startedAt,
    );
  } catch {
    // Keep the original worker response even if observation fails.
  }
  return response;
}

export async function withObservedScheduler(
  workflow: NativeWorkflowKey,
  run: () => Promise<NextResponse>,
): Promise<NextResponse> {
  const startedAt = Date.now();
  try {
    return await observeSchedulerResponse(workflow, startedAt, await run());
  } catch (error) {
    await recordObservedRun(workflow, 500, { error: "worker_failed" }, Date.now() - startedAt);
    throw error;
  }
}
