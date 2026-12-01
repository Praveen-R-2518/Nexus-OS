import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { decryptSecret } from "@/lib/encryption/credential-secret";
import { composeCaptionWithHashtags } from "@/lib/posts/caption-text";
import { signPostMediaUrl } from "@/lib/posts/publish-media";
import type { PublicationAdapter, PublicationJob, PublicationOutcome } from "@/lib/posts/publication-jobs";
import { POST_PLATFORMS, type Platform } from "@/lib/posts/types";
import {
  linkedInApi, metaGraph, providerRequest, publicationProviderEnabled, PublishingPreparationError,
  readProviderJson, resolvePublishingIdentity, xApi,
} from "./publication-provider";

type Credential = { token: string; accountId: string; pageId: string | null };
const providerId = (value: unknown, pattern: RegExp) =>
  typeof value === "string" && pattern.test(value) ? value : null;

async function loadCredential(supabase: SupabaseClient, job: PublicationJob, signal: AbortSignal): Promise<Credential> {
  const { data, error } = await supabase.from("social_credentials")
    .select("access_token_encrypted,token_expires_at,publishing_account_id,publishing_page_id")
    .eq("id", job.credential_id).eq("organization_id", job.organization_id)
    .eq("platform", job.platform).eq("publication_account_version", job.account_version)
    .abortSignal(signal).maybeSingle();
  if (error) throw new PublishingPreparationError("retry");
  if (!data?.access_token_encrypted || !data.publishing_account_id
    || (data.token_expires_at && !(Date.parse(data.token_expires_at) > Date.now() + 30_000))) {
    throw new PublishingPreparationError("inputs_changed");
  }
  try {
    return {
      token: decryptSecret(data.access_token_encrypted), accountId: data.publishing_account_id, pageId: data.publishing_page_id,
    };
  } catch {
    throw new PublishingPreparationError("inputs_changed");
  }
}

function ownedMedia(job: PublicationJob): string | null {
  const path = job.media_path;
  if (path === null) return null;
  if (!path.startsWith(`${job.organization_id}/`) || !/^[a-z0-9_./-]+$/i.test(path)
    || path.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new PublishingPreparationError("inputs_changed");
  }
  return path;
}

function verifiedSignedUrl(url: string | null | undefined) {
  if (!url) throw new PublishingPreparationError("inputs_changed");
  try {
    const value = new URL(url);
    if (value.protocol === "https:" && value.origin === new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin) return url;
  } catch {
    // A valid storage origin must be configured on the publishing host.
  }
  throw new PublishingPreparationError("inputs_changed");
}

async function signMedia(supabase: SupabaseClient, path: string) {
  return verifiedSignedUrl(await signPostMediaUrl(supabase, path));
}

const instagramPath = (job: PublicationJob) => `00000000-0000-0000-0000-000000000000/native-instagram/${job.id}.jpg`;

async function prepareInstagramMedia(supabase: SupabaseClient, job: PublicationJob, path: string, signal: AbortSignal) {
  const bucket = supabase.storage.from("post-media");
  const { data: info, error: infoError } = await bucket.info(path);
  const maxSize = 8 * 1024 * 1024;
  if (infoError || typeof info?.size !== "number" || info.size < 1 || info.size > maxSize) {
    throw new PublishingPreparationError("inputs_changed");
  }
  const { data, error } = await bucket.download(path, undefined, { signal });
  if (error || !data || data.size < 1 || data.size > maxSize) throw new PublishingPreparationError("inputs_changed");

  let media: Buffer;
  try {
    const source = sharp(Buffer.from(await data.arrayBuffer()), { limitInputPixels: 32_000_000 });
    const { format } = await source.metadata();
    if (!format || !["jpeg", "png", "webp", "gif"].includes(format)) throw new Error("unsupported_media");
    media = await source.rotate().resize(1440, 1800, { fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" }).jpeg({ quality: 88 }).toBuffer();
  } catch {
    throw new PublishingPreparationError("rejected");
  }
  signal.throwIfAborted();
  const stagePath = instagramPath(job);
  const uploaded = await bucket.upload(stagePath, media, { contentType: "image/jpeg", upsert: false });
  if (uploaded.error && !["409", "Duplicate"].includes(
    String((uploaded.error as { statusCode?: string; error?: string }).statusCode
      ?? (uploaded.error as { error?: string }).error),
  )) throw new PublishingPreparationError("retry");
  return signMedia(supabase, stagePath);
}

type Dependencies = {
  fetch: typeof fetch;
  credential: typeof loadCredential;
  sign: typeof signMedia;
  instagramMedia: typeof prepareInstagramMedia;
  now: () => number;
};
const defaults: Dependencies = { fetch, credential: loadCredential, sign: signMedia, instagramMedia: prepareInstagramMedia, now: Date.now };

async function publish(
  fetcher: typeof fetch, url: string, token: string, signal: AbortSignal, body: Record<string, unknown>,
  readId: (response: Response) => Promise<unknown>, headers?: Record<string, string>,
): Promise<PublicationOutcome> {
  // After the durable dispatch checkpoint, any lost acknowledgement is ambiguous.
  const res = await providerRequest(fetcher, url, token, signal, body, headers);
  if (!res.ok) {
    void res.body?.cancel().catch(() => {});
    if (res.status === 429) return { kind: "throttled" };
    return { kind: res.status >= 400 && res.status < 500 && ![408,409,425].includes(res.status) ? "rejected" : "unknown" };
  }
  const id = await readId(res);
  return typeof id === "string" && /^[a-zA-Z0-9:_-]{1,250}$/.test(id) && !id.startsWith("Bearer")
    ? { kind: "published", providerPostId: id } : { kind: "unknown" };
}

async function prepareAdapter(
  supabase: SupabaseClient, job: PublicationJob, signal: AbortSignal,
  context: Parameters<PublicationAdapter["prepare"]>[2], deps: Dependencies,
): ReturnType<PublicationAdapter["prepare"]> {
  try {
    const credential = await deps.credential(supabase, job, signal);
    const { accountId, token } = await resolvePublishingIdentity(job.platform, credential.token, signal, credential, deps.fetch);
    const caption = composeCaptionWithHashtags(
      typeof job.caption?.caption === "string" ? job.caption.caption : job.description ?? "",
      Array.isArray(job.caption?.hashtags) ? job.caption.hashtags : [],
    );
    const path = ownedMedia(job);

    if (job.platform === "instagram") {
      if (!path) return { kind: "rejected" };
      if (!job.instagram_container_id) {
        if (!await context.inputsMatch()) return { kind: "inputs_changed" };
        const image = await deps.instagramMedia(supabase, job, path, signal);
        if (!await context.inputsMatch()) return { kind: "inputs_changed" };
        const container = await readProviderJson(await providerRequest(
          deps.fetch, `${metaGraph}/${accountId}/media`, token, signal, { image_url: image, caption },
        ));
        if (typeof container.id !== "string" || !/^\d{1,40}$/.test(container.id)) return { kind: "retry" };
        return { kind: await context.saveInstagramContainer(container.id) ? "waiting" : "inputs_changed" };
      }
      const container = job.instagram_container_id;
      if (!/^\d{1,40}$/.test(container)) return { kind: "inputs_changed" };
      const status = await readProviderJson(await providerRequest(
        deps.fetch, `${metaGraph}/${container}?fields=status_code`, token, signal,
      ));
      if (status.status_code === "PUBLISHED") return { kind: "unknown" };
      if (status.status_code === "FINISHED") {
        // The provider already ingested the image. Its staging file is now disposable.
        await supabase.storage.from("post-media").remove([instagramPath(job)]).catch(() => {});
        return (dispatchSignal) => publish(deps.fetch, `${metaGraph}/${accountId}/media_publish`, token,
          dispatchSignal, { creation_id: container }, async (res) => providerId((await res.json()).id, /^\d{1,40}$/));
      }
      const created = Date.parse(job.instagram_container_at ?? "");
      if (status.status_code === "ERROR" || status.status_code === "EXPIRED"
        || !Number.isFinite(created) || deps.now() - created > 30 * 60_000) {
        if (status.status_code === "ERROR" || status.status_code === "EXPIRED") {
          await supabase.storage.from("post-media").remove([instagramPath(job)]).catch(() => {});
        }
        return { kind: "rejected" };
      }
      return { kind: status.status_code === "IN_PROGRESS" ? "waiting" : "retry" };
    }

    const mediaUrl = path ? await deps.sign(supabase, path) : null;
    if (!caption && !mediaUrl) return { kind: "rejected" };
    if (job.platform === "facebook") {
      const body = mediaUrl ? { url: mediaUrl, caption } : { message: caption };
      return (dispatchSignal) => publish(deps.fetch, `${metaGraph}/${accountId}/${mediaUrl ? "photos" : "feed"}`, token,
        dispatchSignal, body, async (res) => { const post = await res.json(); return providerId(post.post_id ?? post.id, /^\d{1,40}(?:_\d{1,40})?$/); });
    }
    if (job.platform === "x") {
      const withLink = [caption, mediaUrl].filter(Boolean).join(" ");
      const text = mediaUrl && withLink.length <= 280 ? withLink : caption;
      if (!text) return { kind: "rejected" };
      return (dispatchSignal) => publish(deps.fetch, `${xApi}/tweets`, token, dispatchSignal, { text },
        async (res) => providerId((await res.json()).data?.id, /^\d{1,40}$/));
    }

    const author = `urn:li:person:${accountId}`;
    const body = {
      author, commentary: caption, visibility: "PUBLIC", lifecycleState: "PUBLISHED",
      distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
      isReshareDisabledByAuthor: false,
      ...(mediaUrl ? { content: { article: {
        source: mediaUrl, title: (caption.split("\n")[0] || "Shared image").slice(0, 200),
      } } } : {}),
    };
    // Use the versioned member Posts API and its authoritative response header.
    const version = process.env.LINKEDIN_POSTS_API_VERSION?.trim() || "202611";
    if (!/^20\d{2}(0[1-9]|1[0-2])$/.test(version)) return { kind: "inputs_changed" };
    return (dispatchSignal) => publish(deps.fetch, `${linkedInApi}/rest/posts`, token, dispatchSignal, body,
      async (res) => {
        const id = res.headers.get("x-restli-id");
        try { return id ? providerId(decodeURIComponent(id), /^urn:li:(share|ugcPost):\d{1,40}$/) : null; } finally { void res.body?.cancel().catch(() => {}); }
      }, { "X-Restli-Protocol-Version": "2.0.0", "LinkedIn-Version": version });
  } catch (error) {
    return { kind: error instanceof PublishingPreparationError ? error.reason : "retry" };
  }
}

export function createPublicationAdapters(
  supabase: SupabaseClient,
  dependencies: Partial<Dependencies> = {},
  platforms: readonly Platform[] = POST_PLATFORMS.filter(publicationProviderEnabled),
): Partial<Record<Platform, PublicationAdapter>> {
  const deps = { ...defaults, ...dependencies };
  return Object.fromEntries(platforms.map((platform) => [platform, {
    prepare: (job: PublicationJob, signal: AbortSignal, context: Parameters<PublicationAdapter["prepare"]>[2]) =>
      job.platform === platform ? prepareAdapter(supabase, job, signal, context, deps) : Promise.resolve({ kind: "inputs_changed" }),
  }]));
}
