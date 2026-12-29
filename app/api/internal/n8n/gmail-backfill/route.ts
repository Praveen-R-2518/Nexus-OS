import { NextResponse } from "next/server";
import {
  JSON_LIMITS,
  rateLimit,
  readJsonObjectWithLimit,
  requireN8nBootstrapToken,
} from "@/lib/api-security";
import { createServerClient } from "@/lib/supabase";
import { parseWorkspaceId } from "@/lib/workspace-id";
import {
  claimGmailBackfillJob,
  updateGmailBackfillJobProgress,
} from "@/lib/gmail/backfill-jobs";
import {
  DEFAULT_BATCH_SIZE,
  fetchGmailMessage,
  gmailMessageToIntakePayload,
  listGmailMessageIds,
} from "@/lib/gmail/backfill";
import { getWorkspaceGmailCredential } from "@/lib/gmail/credentials";
import { archiveHistoricalEmail, importCutoff } from "@/lib/native-inbound/history";

import { nativeInboundChannels } from "@/lib/native-inbound/routing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_RUNTIME_MS = 55_000;

/** Legacy timer only. Historical messages must never enter WF0a or its replay ledger. */
export async function POST(request: Request) {
  const limited = rateLimit(request, "api:internal:n8n:gmail-backfill", 30, 60_000);
  if (limited) return limited;

  const unauthorized = requireN8nBootstrapToken(request);
  if (unauthorized) return unauthorized;
  if (nativeInboundChannels().includes("gmail")) {
    return NextResponse.json({ status: "native_gmail_owner" });
  }

  let workspaceId: string | null = null;
  let jobId: string | null = null;

  const contentLength = request.headers.get("content-length");
  const hasBody = contentLength ? Number.parseInt(contentLength, 10) > 0 : false;
  if (hasBody) {
    const parsed = await readJsonObjectWithLimit(request, JSON_LIMITS.small);
    if (!parsed.ok) return parsed.response;
    workspaceId = parseWorkspaceId(parsed.body.workspace_id);
    jobId = parseWorkspaceId(parsed.body.job_id);
  }

  let supabase;
  try {
    supabase = createServerClient();
  } catch {
    return NextResponse.json(
      { success: false, error: "Server configuration error" },
      { status: 500 },
    );
  }

  const job = await claimGmailBackfillJob(supabase, { workspaceId: workspaceId ?? undefined, jobId: jobId ?? undefined });
  if (!job) {
    return NextResponse.json({ success: true, claimed: false }, { status: 200 });
  }

  if (!job.credentialId) {
    await updateGmailBackfillJobProgress(supabase, job.id, {
      status: "failed", lastError: "legacy_cursor_requires_review",
    });
    return NextResponse.json({ success: false, error: "legacy_cursor_requires_review" }, { status: 409 });
  }
  const credResult = await getWorkspaceGmailCredential(supabase, job.workspaceId, { id: job.credentialId });
  if (!credResult.ok || !credResult.credential) {
    await updateGmailBackfillJobProgress(supabase, job.id, {
      status: "failed",
      lastError: credResult.error ?? "no_connected_credential",
    });
    return NextResponse.json(
      { success: false, error: credResult.error ?? "no_connected_credential" },
      { status: 502 },
    );
  }

  const started = Date.now();
  const pageToken = job.pageToken;
  let fetched = 0;
  let archived = 0;
  let nextPageToken: string | null = null;

  try {
    const list = await listGmailMessageIds(credResult.credential.accessToken, {
      afterDate: job.afterDate,
      beforeDate: importCutoff(credResult.credential, job.createdAt),
      pageToken,
      maxResults: DEFAULT_BATCH_SIZE,
    });
    nextPageToken = list.nextPageToken;

    for (const messageId of list.messageIds) {
      if (Date.now() - started > MAX_RUNTIME_MS) throw new Error("backfill_yield");

      fetched += 1;
      const message = await fetchGmailMessage(credResult.credential.accessToken, messageId, fetch, { strict: true });
      if (!message) continue;

      const payload = gmailMessageToIntakePayload(message, credResult.credential.emailAddress);
      if (!payload || message.id !== messageId) throw new Error("invalid_backfill_message");
      payload.textPlain = payload.textPlain.slice(0, 20_000);
      if (Buffer.byteLength(JSON.stringify(payload)) > 256 * 1024) throw new Error("message_too_large");

      if (await archiveHistoricalEmail(supabase, credResult.credential, messageId, payload)) archived++;
    }

    const done = !nextPageToken;
    await updateGmailBackfillJobProgress(supabase, job.id, {
      pageToken: nextPageToken,
      messagesFetchedDelta: fetched,
      status: done ? "completed" : "running",
      lastError: null,
    });

    return NextResponse.json(
      {
        success: true,
        claimed: true,
        job_id: job.id,
        fetched,
        forwarded: 0,
        archived,
        completed: done,
        next_page_token: nextPageToken,
      },
      { status: 200 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "backfill_failed";
    await updateGmailBackfillJobProgress(supabase, job.id, {
      messagesFetchedDelta: fetched,
      pageToken,
      lastError: message,
      status: ["gmail_rate_limited", "backfill_yield", "historical_email_archive_failed"].includes(message) ? "running" : "failed",
    });
    return NextResponse.json(
      { success: false, error: message, job_id: job.id, fetched, forwarded: 0, archived },
      { status: message === "gmail_rate_limited" ? 429 : 502 },
    );
  }
}
