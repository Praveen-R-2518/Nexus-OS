import "server-only";

import type { Platform } from "@/lib/posts/types";

const switches: Record<Platform, string> = {
  facebook: "NATIVE_FACEBOOK_PUBLISHING",
  instagram: "NATIVE_INSTAGRAM_PUBLISHING",
  x: "NATIVE_X_PUBLISHING",
  linkedin: "NATIVE_LINKEDIN_PUBLISHING",
};

export function publicationProviderEnabled(platform: Platform) {
  return process.env[switches[platform]] === "true";
}

export type PublishingIdentity = { accountId: string; pageId: string | null };
type ConnectedIdentity = PublishingIdentity & { token: string };

export const metaGraph = "https://graph.facebook.com/v27.0";
export const xApi = "https://api.x.com/2";
export const linkedInApi = "https://api.linkedin.com";

export async function providerRequest(
  fetcher: typeof fetch, url: string, token: string, signal: AbortSignal,
  body?: Record<string, unknown>, headers?: Record<string, string>,
) {
  return fetcher(url, {
    method: body === undefined ? "GET" : "POST",
    redirect: "manual",
    signal,
    headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
}

export class PublishingPreparationError extends Error {
  constructor(readonly reason: "inputs_changed" | "rejected" | "retry") {
    super(reason);
  }
}

export async function readProviderJson(response: Response) {
  if (!response.ok) {
    void response.body?.cancel().catch(() => {});
    throw new PublishingPreparationError(
      [401, 403, 404].includes(response.status) ? "inputs_changed"
      : response.status >= 400 && response.status < 500 && ![408, 409, 425, 429].includes(response.status)
        ? "rejected" : "retry",
    );
  }
  return response.json();
}

const numericId = (value: unknown): value is string => typeof value === "string" && /^\d{1,40}$/.test(value);
const memberId = (value: unknown): value is string => typeof value === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(value);

/** Recheck the stored target using the same user grant used to connect it. */
export async function resolvePublishingIdentity(
  platform: Platform, token: string, signal: AbortSignal, expected?: PublishingIdentity, fetcher = fetch,
): Promise<ConnectedIdentity> {
  if (platform === "facebook" || platform === "instagram") {
    const instagram = platform === "instagram";
    const fields = instagram ? "id,access_token,instagram_business_account" : "id,access_token,tasks";
    const body = await readProviderJson(await providerRequest(
      fetcher, `${metaGraph}/me/accounts?fields=${fields}&limit=100`, token, signal,
    ));
    const pages = Array.isArray(body.data) ? body.data : [];
    const candidates: ConnectedIdentity[] = [];
    for (const page of pages) {
      const accountId = instagram ? page?.instagram_business_account?.id : page?.id;
      if (!numericId(page?.id) || !numericId(accountId) || typeof page?.access_token !== "string" || !page.access_token) continue;
      if (!instagram && Array.isArray(page.tasks) && !page.tasks.some((task: unknown) =>
        task === "CREATE_CONTENT" || task === "MANAGE" || task === "PROFILE_PLUS_CREATE_CONTENT" || task === "PROFILE_PLUS_FULL_CONTROL")) continue;
      candidates.push({ accountId, pageId: page.id, token: page.access_token });
    }
    const identity = expected
      ? candidates.find((entry) => entry.accountId === expected.accountId && entry.pageId === expected.pageId)
      : candidates.length === 1 && !body.paging?.next ? candidates[0] : undefined;
    if (!identity) throw new PublishingPreparationError("inputs_changed");
    return identity;
  }

  const body = await readProviderJson(await providerRequest(
    fetcher, platform === "x" ? `${xApi}/users/me` : `${linkedInApi}/v2/userinfo`, token, signal,
  ));
  const accountId = platform === "x" ? body.data?.id : body.sub;
  if (!(platform === "x" ? numericId(accountId) : memberId(accountId))
    || (expected && (expected.accountId !== accountId || expected.pageId !== null))) {
    throw new PublishingPreparationError("inputs_changed");
  }
  return { accountId, pageId: null, token };
}
