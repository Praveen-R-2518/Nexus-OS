import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Durable inbound idempotency helper (channel-agnostic).
 *
 * Backed by the `inbound_events` table (migration 20260620120000). The webhook persists a raw
 * event here BEFORE acking the platform, and the UNIQUE (platform, external_message_id) index makes
 * re-delivery a no-op. Gmail intake can call the same helper later — pass `platform: "gmail"` and
 * the Gmail Message-ID.
 *
 * Requires a service-role Supabase client (e.g. `createServerClient()` from `@/lib/supabase`) — the
 * table is RLS-locked with no authenticated grants, so anon/authenticated clients cannot use it.
 */

export type InboundPlatform = "gmail" | "whatsapp" | "instagram" | "facebook";

export type InboundEventStatus =
  | "received"
  | "processing"
  | "processed"
  | "failed";

export interface RecordInboundEventInput {
  platform: InboundPlatform;
  externalMessageId: string;
  /** Full raw event payload, stored as jsonb for replay/audit. */
  rawPayload: unknown;
  /** Optional once tenant is resolved; left null at webhook time. */
  workspaceId?: string | null;
  teamId?: string | null;
}

export interface RecordInboundEventResult {
  externalMessageId: string;
  /** First time we have seen this (platform, message_id): the row was inserted. */
  inserted: boolean;
  /** The event already existed — safe to drop. */
  duplicate: boolean;
  /** Row id when freshly inserted; null on duplicate or error. */
  id: string | null;
  /** Non-null when the insert genuinely failed (DB down, misconfig) — caller must NOT ack. */
  error: string | null;
}

const INBOUND_EVENTS_TABLE = "inbound_events";
const CONFLICT_TARGET = "platform,external_message_id";

/**
 * Idempotently record a single inbound event.
 *
 * Uses upsert with `ignoreDuplicates` (ON CONFLICT DO NOTHING). On a fresh insert the row is
 * returned (`inserted: true`); on a collision no row comes back (`duplicate: true`); a real DB
 * error sets `error` and leaves both flags false so the caller can refuse to ack and let the
 * platform redeliver.
 */
export async function recordInboundEvent(
  supabase: SupabaseClient,
  input: RecordInboundEventInput,
): Promise<RecordInboundEventResult> {
  const externalMessageId = input.externalMessageId;

  const { data, error } = await supabase
    .from(INBOUND_EVENTS_TABLE)
    .upsert(
      {
        platform: input.platform,
        external_message_id: externalMessageId,
        raw_payload: (input.rawPayload ?? {}) as Record<string, unknown>,
        workspace_id: input.workspaceId ?? null,
        team_id: input.teamId ?? null,
        status: "received" satisfies InboundEventStatus,
      },
      { onConflict: CONFLICT_TARGET, ignoreDuplicates: true },
    )
    .select("id");

  if (error) {
    return {
      externalMessageId,
      inserted: false,
      duplicate: false,
      id: null,
      error: error.message,
    };
  }

  const inserted = Array.isArray(data) && data.length > 0;
  return {
    externalMessageId,
    inserted,
    duplicate: !inserted,
    id: inserted ? (data[0].id as string) : null,
    error: null,
  };
}

/**
 * Record many inbound events (one webhook delivery can carry several messages). Preserves order.
 */
export async function recordInboundEvents(
  supabase: SupabaseClient,
  inputs: RecordInboundEventInput[],
): Promise<RecordInboundEventResult[]> {
  const results: RecordInboundEventResult[] = [];
  for (const input of inputs) {
    results.push(await recordInboundEvent(supabase, input));
  }
  return results;
}

/**
 * Stamp the resolved tenant onto already-persisted events (the webhook resolves the tenant at the
 * edge AFTER the idempotent persist). Setting `workspace_id` lets the DB trigger derive `team_id`,
 * but we pass both so the ledger is correct even if the trigger is absent. Best-effort: never
 * throws — tenant bookkeeping must not break the ack path. Returns true on success.
 */
export async function setInboundEventsTenant(
  supabase: SupabaseClient,
  ids: string[],
  workspaceId: string | null,
  teamId: string | null,
): Promise<boolean> {
  if (ids.length === 0) return true;

  try {
    const { error } = await supabase
      .from(INBOUND_EVENTS_TABLE)
      .update({ workspace_id: workspaceId ?? null, team_id: teamId ?? null })
      .in("id", ids);
    return !error;
  } catch {
    return false;
  }
}

/** A ledger row selected for replay by the drain worker. */
export interface StuckInboundEvent {
  id: string;
  platform: InboundPlatform;
  rawPayload: unknown;
  workspaceId: string | null;
  teamId: string | null;
  attempts: number;
}

export interface FetchStuckInboundEventsOptions {
  /** Only events whose `received_at` is older than this many minutes are eligible. */
  olderThanMinutes: number;
  /** Skip events that have already been attempted this many times (they are parked). */
  maxAttempts: number;
  /** Batch size cap. */
  limit: number;
  nativeChannels?: ScopedInboundChannel[];
}

/**
 * Find inbound events that were persisted but never successfully handed to n8n — rows still at
 * `received` or `failed`, older than the given age, and under the attempt cap. Ordered oldest-first
 * so the backlog drains in arrival order. Uses the partial index
 * `inbound_events_status_received_at_idx` on (status, received_at).
 */
export async function fetchStuckInboundEvents(
  supabase: SupabaseClient,
  options: FetchStuckInboundEventsOptions,
): Promise<StuckInboundEvent[]> {
  const cutoff = new Date(Date.now() - options.olderThanMinutes * 60_000).toISOString();

  let query = supabase
    .from(INBOUND_EVENTS_TABLE)
    .select("id, platform, raw_payload, workspace_id, team_id, attempts")
    .in("status", ["received", "failed"])
    .lt("received_at", cutoff)
    .lt("attempts", options.maxAttempts);
  const nativeMeta = options.nativeChannels?.filter((channel) =>
    channel === "facebook" || channel === "instagram" || channel === "whatsapp") ?? [];
  if (nativeMeta.length) query = query.not("platform", "in", `(${nativeMeta.join(",")})`);
  const nativeGmail = options.nativeChannels?.includes("gmail");
  const nativeImap = options.nativeChannels?.includes("email");
  if (nativeGmail && nativeImap) query = query.neq("platform", "gmail");
  else if (nativeGmail) query = query.or("platform.neq.gmail,raw_payload->>__source.eq.email");
  else if (nativeImap) {
    query = query.or("platform.neq.gmail,raw_payload->>__source.is.null,raw_payload->>__source.neq.email");
  }
  const { data, error } = await query.order("received_at", { ascending: true }).limit(options.limit);

  if (error || !Array.isArray(data)) return [];

  return data.map((row) => {
    const r = row as Record<string, unknown>;
    return {
      id: r.id as string,
      platform: r.platform as InboundPlatform,
      rawPayload: r.raw_payload ?? {},
      workspaceId: (r.workspace_id as string | null) ?? null,
      teamId: (r.team_id as string | null) ?? null,
      attempts: typeof r.attempts === "number" ? r.attempts : 0,
    };
  });
}

export interface ReplayOutcomeInput {
  status: InboundEventStatus;
  attempts: number;
  error?: string | null;
}

/**
 * Record the result of a single replay attempt: advance status, bump the attempt counter, stamp
 * `last_attempt_at`, and set/clear `error`. Best-effort: never throws. Returns true on success.
 */
export async function applyReplayOutcome(
  supabase: SupabaseClient,
  id: string,
  outcome: ReplayOutcomeInput,
): Promise<boolean> {
  const patch: Record<string, unknown> = {
    status: outcome.status,
    attempts: outcome.attempts,
    last_attempt_at: new Date().toISOString(),
  };
  if (outcome.status === "processed") patch.processed_at = new Date().toISOString();
  if (outcome.error !== undefined) patch.error = outcome.error;

  try {
    const { error } = await supabase
      .from(INBOUND_EVENTS_TABLE)
      .update(patch)
      .eq("id", id);
    return !error;
  } catch {
    return false;
  }
}

/**
 * Advance the status of already-persisted events (e.g. to `processing` once handed to n8n, or
 * `failed` if the hand-off fails). Best-effort: never throws — status bookkeeping must not break
 * the ack path. Returns true on success. Stamps `processing_started_at` whenever the new status
 * is `processing`, so `claim_stuck_inbound_events` (migration 20260717130000) can reclaim rows
 * whose forward never completed (crash, timeout) instead of leaving them stuck forever.
 */
export async function markInboundEventsStatus(
  supabase: SupabaseClient,
  ids: string[],
  status: InboundEventStatus,
  errorText?: string | null,
): Promise<boolean> {
  if (ids.length === 0) return true;

  const patch: Record<string, unknown> = { status };
  if (status === "processed") patch.processed_at = new Date().toISOString();
  if (status === "processing") patch.processing_started_at = new Date().toISOString();
  if (errorText !== undefined) patch.error = errorText;

  try {
    const { error } = await supabase
      .from(INBOUND_EVENTS_TABLE)
      .update(patch)
      .in("id", ids);
    return !error;
  } catch {
    return false;
  }
}

/**
 * Reclaim `inbound_events` rows stuck at `processing` for longer than `staleAfterMinutes` back to
 * `received` via the service-role-only `claim_stuck_inbound_events` RPC (migration
 * 20260717130000_launch_durability_and_tokens). A row can get stuck here when the forward to n8n
 * "succeeds" (2xx) but the workflow itself crashes/times out downstream, or when a worker process
 * is killed between marking `processing` and actually finishing. Best-effort: never throws, and a
 * failure here must never block the caller's regular received/failed drain sweep. Returns the
 * number of rows reclaimed (0 on any error).
 */
export async function reclaimStuckProcessingEvents(
  supabase: SupabaseClient,
  options: { staleAfterMinutes: number; limit: number },
): Promise<number> {
  try {
    const { data, error } = await supabase.rpc("claim_stuck_inbound_events", {
      p_stale_after_minutes: options.staleAfterMinutes,
      p_limit: options.limit,
    });
    if (error) {
      console.error("[inbound-events] reclaim stuck processing error:", error.message);
      return 0;
    }
    return Array.isArray(data) ? data.length : 0;
  } catch (e) {
    console.error(
      "[inbound-events] reclaim stuck processing threw:",
      e instanceof Error ? e.message : e,
    );
    return 0;
  }
}

export type ScopedInboundChannel = InboundPlatform | "email";

export type VerifiedInboundAccount = {
  // Obtain this from the mailbox worker or a verified Meta webhook's receiving account.
  channel: ScopedInboundChannel;
  receivingAccountId: string;
};

export type ScopedInboundEvent = {
  id: string;
  team_id: string;
  workspace_id: string | null;
  channel: ScopedInboundChannel;
  receiving_account_id: string;
  provider_event_id: string;
  raw_payload: Record<string, unknown>;
  claim_token: string;
  claim_expires_at: string;
};

export async function recordScopedInboundEvent(
  supabase: SupabaseClient,
  account: VerifiedInboundAccount,
  event: { providerEventId: string; payload: Record<string, unknown> },
): Promise<string> {
  const { data, error } = await supabase.rpc("record_scoped_inbound_event", {
    p_channel: account.channel,
    p_account: account.receivingAccountId,
    p_provider_event_id: event.providerEventId,
    p_payload: event.payload,
  });
  if (error || typeof data !== "string") throw new Error("Could not record scoped inbound event");
  return data;
}

export async function claimScopedInboundEvents(
  supabase: SupabaseClient,
  account: VerifiedInboundAccount,
  teamId: string,
  limit: number,
): Promise<ScopedInboundEvent[]> {
  const { data, error } = await supabase.rpc("claim_scoped_inbound_events", {
    p_team_id: teamId,
    p_channel: account.channel,
    p_account: account.receivingAccountId,
    p_limit: limit,
  });
  if (error) throw new Error("Could not claim scoped inbound events");
  return data ?? [];
}

export async function finishScopedInboundEvent(
  supabase: SupabaseClient,
  event: ScopedInboundEvent,
  succeeded: boolean,
): Promise<boolean> {
  const { data, error } = await supabase.rpc("finish_scoped_inbound_event", {
    p_team_id: event.team_id,
    p_channel: event.channel,
    p_account: event.receiving_account_id,
    p_id: event.id,
    p_token: event.claim_token,
    p_succeeded: succeeded,
  });
  if (error) throw new Error("Could not finish scoped inbound event");
  return data === true;
}
