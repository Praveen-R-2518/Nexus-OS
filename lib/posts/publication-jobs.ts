import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Platform, PlatformCaption } from "./types";

export function nativeSocialQueueEnabled() {
  return process.env.NATIVE_SOCIAL_PUBLICATION_QUEUE === "true";
}

export interface PublicationJob {
  id: string;
  post_id: string;
  post_version: string;
  organization_id: string;
  platform: Platform;
  credential_id: string;
  account_version: string;
  media_path: string | null;
  media_object_id: string | null;
  media_version: string | null;
  instagram_container_id?: string | null;
  instagram_container_at?: string | null;
  caption: PlatformCaption | null;
  description: string | null;
  claim_token: string;
}

export type PublicationOutcome =
  | { kind: "published"; providerPostId: string }
  | { kind: "rejected" }
  | { kind: "throttled" }
  | { kind: "unknown" };

/** Prepare content from the given account and media versions before the one provider dispatch. */
export type PublicationDispatch = (signal: AbortSignal) => Promise<PublicationOutcome>;
type Preparation = PublicationDispatch | { kind: "waiting" | "inputs_changed" | "rejected" | "retry" | "unknown" };
export interface PublicationPreparationContext {
  inputsMatch(): Promise<boolean>;
  saveInstagramContainer(id: string): Promise<boolean>;
}
export interface PublicationAdapter {
  prepare(job: PublicationJob, signal: AbortSignal, context: PublicationPreparationContext): Promise<Preparation>;
}

export async function runSocialPublications(
  supabase: SupabaseClient,
  adapters: Partial<Record<Platform, PublicationAdapter>> = {},
) {
  const admit = await supabase.rpc("enqueue_due_social_publications", { p_limit: 5 }).abortSignal(AbortSignal.timeout(5_000));
  if (admit.error) throw new Error("social_enqueue_failed");
  const result = { postsQueued: Number(admit.data), outcome: "empty" };
  const claimed = await supabase.rpc("claim_social_publication", { p_platforms: Object.keys(adapters) })
    .abortSignal(AbortSignal.timeout(5_000));
  if (claimed.error) throw new Error("social_claim_failed");
  if (!claimed.data) return result;

  const job = claimed.data as PublicationJob;
  const args = { p_job: job.id, p_token: job.claim_token };
  let outcome = "retry";
  let providerId: string | null = null;
  let provisional = false;
  try {
    const adapter = adapters[job.platform];
    if (!adapter) throw new Error("social_adapter_unavailable");
    const prepared = await adapter.prepare(job, AbortSignal.timeout(12_000), {
      async inputsMatch() {
        const check = await supabase.rpc("check_social_publication", args).abortSignal(AbortSignal.timeout(3_000));
        if (check.error) throw new Error("publication_input_check_failed");
        return check.data === true;
      },
      async saveInstagramContainer(id) {
        const saved = await supabase.rpc("checkpoint_social_instagram_container", {
          ...args, p_container: id,
        }).abortSignal(AbortSignal.timeout(3_000));
        if (saved.error) throw new Error("instagram_checkpoint_failed");
        return saved.data === true;
      },
    });
    if (typeof prepared !== "function") {
      outcome = prepared.kind;
    } else {
      const begun = await supabase.rpc("begin_social_publication", args).abortSignal(AbortSignal.timeout(3_000));
      if (begun.error) throw new Error("publication_begin_failed");
      provisional = begun.data === true;
      outcome = "inputs_changed";
      if (provisional) {
        const response = await prepared(AbortSignal.timeout(20_000));
        outcome = response.kind;
        if (response.kind === "published") {
          providerId = response.providerPostId.trim() || null;
          if (!providerId) outcome = "unknown";
        }
      }
    }
  } catch {
    if (provisional) outcome = "unknown";
  }
  const finish = await supabase.rpc("finish_social_publication", {
    ...args, p_outcome: outcome, p_provider_id: providerId,
  }).abortSignal(AbortSignal.timeout(5_000));
  if (finish.error || !finish.data) throw new Error("social_checkpoint_failed");
  return { ...result, outcome };
}
