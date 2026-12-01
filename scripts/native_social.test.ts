import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import Module from "node:module";
import { Client } from "pg";
import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Platform } from "../lib/posts/types";

const nodeModule = Module as unknown as { _load(id: string, ...args: unknown[]): unknown };
const originalLoad = nodeModule._load;
const overrides = new Map<string, unknown>([["server-only", {}]]);
nodeModule._load = function (id, ...args) {
  return overrides.has(id) ? overrides.get(id) : originalLoad.call(this, id, ...args);
};

const url = process.env.NATIVE_SOCIAL_TEST_DATABASE_URL;
if (!url || !["127.0.0.1", "localhost"].includes(new URL(url).hostname)) {
  throw new Error("Set NATIVE_SOCIAL_TEST_DATABASE_URL to a disposable local PostgreSQL admin connection.");
}

function rpcClient(db: Client, extra: Record<string, unknown> = {}) {
  return {
    rpc(name: string, args: Record<string, unknown> = {}) {
      return {
        async abortSignal() {
          try {
            const entries = Object.entries(args);
            const placeholders = entries.map(([key], index) => `${key}=>$${index + 1}`).join(",");
            const query = await db.query(`select public.${name}(${placeholders}) as response`,
              entries.map(([, value]) => value));
            return { data: query.rows[0]?.response ?? null, error: null };
          } catch (error) {
            return { data: null, error };
          }
        },
      };
    },
    ...extra,
  } as unknown as SupabaseClient;
}

const pause = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
};
const asJson = (data: unknown, status = 200) => Response.json(data, { status });

async function main() {
  const database = `native_social_${randomUUID().replaceAll("-", "")}`;
  const admin = new Client({ connectionString: url });
  const local = new URL(url!);
  local.pathname = `/${database}`;
  const db = new Client({ connectionString: local.href });
  const first = new Client({ connectionString: local.href });
  const second = new Client({ connectionString: local.href });
  await admin.connect();
  await admin.query(`create database ${database}`);
  try {
    await db.connect();
    await db.query(await readFile("scripts/sql/native_delivery_test_schema.sql", "utf8"));
    for (const file of [
      "20261201040900_social_publication_jobs.sql",
      "20261201041100_social_provider_publication.sql",
      "20261201041200_post_creative_requests.sql",
    ]) await db.query(await readFile(`supabase/migrations/${file}`, "utf8"));
    for (const client of [first, second]) {
      await client.connect();
      await client.query("set role service_role");
    }
    const a = { org: randomUUID(), actor: randomUUID() };
    const b = { org: randomUUID(), actor: randomUUID() };
    for (const tenant of [a,b]) {
      await db.query("insert into organizations values ($1)", [tenant.org]);
      await db.query("insert into user_profiles values ($1,$2)", [tenant.actor,tenant.org]);
    }
    await verifyPublishing();
    await verifyCreative();
    console.log("Steps 15–19 passed against disposable PostgreSQL and fixture providers.");

    async function verifyPublishing() {
      const { createPublicationAdapters } = await import("../lib/social/publication-adapters");
      const { PublishingPreparationError } = await import("../lib/social/publication-provider");
      const { runSocialPublications } = await import("../lib/posts/publication-jobs");
      const providers: Array<[Platform, string, string | null]> = [
        ["facebook","101","101"],["instagram","222","102"],["x","303",null],["linkedin","member-A",null],
      ];
      const credentialIds = new Map<Platform,string>();
      for (const [platform, account, page] of providers) {
        credentialIds.set(platform, randomUUID());
        await db.query(`insert into social_credentials
          (id,organization_id,platform,access_token_encrypted,publishing_account_id,publishing_page_id)
          values ($1,$2,$3,'fixture',$4,$5)`, [credentialIds.get(platform),a.org,platform,account,page]);
      }
      await db.query(`insert into social_credentials
        (id,organization_id,platform,access_token_encrypted,publishing_account_id,publishing_page_id)
        values ($1,$2,'facebook','other','999','999')`, [randomUUID(),b.org]);
      // A tenant's direct credential writes cannot replace the server-verified account binding.
      await db.query("grant select,update on public.social_credentials to authenticated");
      await second.query("reset role");
      await second.query("set role authenticated");
      await second.query("update social_credentials set publishing_account_id='999' where id=$1", [credentialIds.get("facebook")]);
      assert.equal((await db.query("select publishing_account_id from social_credentials where id=$1",
        [credentialIds.get("facebook")])).rows[0].publishing_account_id, "101");
      await assert.rejects(second.query("select public.check_social_publication($1,$2)", [randomUUID(),randomUUID()]), /permission denied/);
      await second.query("reset role");
      await second.query("set role service_role");

      const { encryptSecret } = await import("../lib/encryption/credential-secret");
      process.env.ENCRYPTION_KEY = "local-social-fixture-encryption";
      for (const [platform] of providers) {
        await db.query("update social_credentials set access_token_encrypted=$1 where id=$2",
          [encryptSecret(`fixture-${platform}`),credentialIds.get(platform)]);
      }
      const storageBase = "https://fixture.test";
      process.env.NEXT_PUBLIC_SUPABASE_URL = storageBase;
      const png = await sharp({ create: { width: 24, height: 24, channels: 3, background: "red" } }).png().toBuffer();
      let jpegStages = 0;
      const supabase = rpcClient(first, {
        storage: { from: () => ({
          info: async () => ({ data: { size: png.length } }),
          download: async () => ({ data: new Blob([new Uint8Array(png)]) }),
          upload: async (path: string, bytes: Buffer) => {
            assert.match(path, /^00000000-0000-0000-0000-000000000000\/native-instagram\/.*\.jpg$/);
            assert.equal((await sharp(bytes).metadata()).format, "jpeg");
            jpegStages++;
            return { error: null };
          },
          createSignedUrl: async () => ({ data: { signedUrl: `${storageBase}/image.jpg` } }),
          remove: async () => ({ error: null }),
        }) },
        from(table: string) {
          assert.equal(table, "social_credentials");
          const values: unknown[] = [];
          const cols: string[] = [];
          const query = {
            select: () => query,
            eq(column: string, value: unknown) { cols.push(column); values.push(value); return query; },
            abortSignal: () => query,
            async maybeSingle() {
              assert.deepEqual(cols, ["id","organization_id","platform","publication_account_version"]);
              const row = await first.query(`select * from social_credentials
                where id=$1 and organization_id=$2 and platform=$3 and publication_account_version=$4`, values);
              return { data: row.rows[0] ?? null, error: null };
            },
          };
          return query;
        },
      });

      const calls: Array<{ url: URL; method: string; token: string | null; data: Record<string, unknown>; headers: Headers }> = [];
      let failure = "";
      let containerStatus = "IN_PROGRESS";
      let instagramCreates = 0;
      let instagramPublishes = 0;
      const transport: typeof fetch = async (input, init) => {
        const url = new URL(String(input));
        const method = init?.method ?? "GET";
        const headers = new Headers(init?.headers);
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        assert.equal(init?.redirect, "manual");
        assert.equal(url.searchParams.has("access_token"), false);
        calls.push({ url, method, token: headers.get("authorization"), data: body, headers });
        if (url.pathname.endsWith("/me/accounts")) {
          assert.match(headers.get("authorization") ?? "", /^Bearer fixture-/);
          if (failure === "revoked-page") return asJson({ data: [] });
          const instagram = headers.get("authorization") === "Bearer fixture-instagram";
          return asJson({ data: instagram ? [{ id: "102", access_token: "page-102", instagram_business_account: { id: "222" } }]
            : [{ id: "999", access_token: "other" }, { id: "101", access_token: "page-101", tasks: ["CREATE_CONTENT"] }] });
        }
        if (url.pathname === "/2/users/me") return failure === "revoked-x" ? asJson({},401) : asJson({ data: { id: "303" } });
        if (url.pathname === "/v2/userinfo") return asJson({ sub: failure === "wrong-author" ? "member-B" : "member-A" });
        if (url.pathname.endsWith("/222/media")) {
          instagramCreates++;
          assert.equal(headers.get("authorization"), "Bearer page-102");
          assert.equal(body.image_url, "https://fixture.test/image.jpg");
          return asJson({ id: "12345" });
        }
        if (url.pathname.endsWith("/12345")) return asJson({ status_code: containerStatus });
        if (url.pathname.endsWith("/222/media_publish")) {
          instagramPublishes++;
          assert.equal(body.creation_id, "12345");
        }
        assert.equal(method, "POST");
        if (failure === "lost-response") throw new Error("sensitive fixture: provider accepted before connection timeout");
        if (failure === "throttle") return asJson({ error: "private fixture message" }, 429);
        if (url.pathname.endsWith("/222/media_publish")) return asJson({ id: "2233" });
        if (url.pathname === "/2/tweets") return asJson({ data: { id: "333" } },201);
        if (url.pathname === "/rest/posts") {
          assert.equal(body.author, "urn:li:person:member-A");
          return new Response(null, { status: 201, headers: { "x-restli-id": "urn%3Ali%3Ashare%3A4321" } });
        }
        if (url.pathname.endsWith("/photos")) return asJson({ id: "photo", post_id: "101_399" });
        return asJson({ id: "101_300" });
      };

      const tick = (platform: Platform, deps: Parameters<typeof createPublicationAdapters>[1] = {}) =>
        runSocialPublications(supabase, createPublicationAdapters(supabase, {
          fetch: transport,
          sign: async () => "https://fixture.test/picture.png",
          ...deps,
        }, [platform]));
      async function enqueue(platforms: Platform[], { media = true, caption = "Fixture #existing" } = {}) {
        const post = randomUUID();
        const mediaPath = media ? `${a.org}/${post}.png` : "";
        if (media) await db.query("insert into storage.objects(id,bucket_id,name,version) values ($1,'post-media',$2,'v1')", [randomUUID(),mediaPath]);
        await db.query(`insert into social_posts(id,organization_id,platforms,status,media_url,captions,user_description)
          values ($1,$2,$3,'draft',$4,$5,$6)`, [post,a.org,platforms,mediaPath,
          Object.fromEntries(platforms.map((platform) => [platform,{ caption, hashtags: ["existing","extra"] }])),caption]);
        const scheduled = await supabase.rpc("enqueue_social_publication", {
          p_post: post,p_org: a.org,p_actor: a.actor,
        }).abortSignal(AbortSignal.timeout(3_000));
        assert.equal(scheduled.error, null);
        assert.equal(scheduled.data.status, "publishing");
        return post;
      }
      const data = async (post: string, platform: Platform) =>
        (await db.query("select * from social_publication_jobs where post_id=$1 and platform=$2", [post,platform])).rows[0];
      const makeDue = async (post: string, platform: Platform) => {
        await db.query("update social_publication_jobs set available_at=now() where post_id=$1 and platform=$2", [post,platform]);
      };

      const fbText = await enqueue(["facebook"], { media: false });
      assert.equal((await tick("facebook")).outcome, "published");
      assert.match(calls.at(-1)!.url.pathname,/\/101\/feed$/);
      assert.equal(calls.at(-1)!.token, "Bearer page-101");
      assert.equal(calls.at(-1)!.data.message, "Fixture #existing\n\n#extra");
      assert.equal((await data(fbText,"facebook")).provider_post_id, "101_300");
      const fbImage = await enqueue(["facebook"]);
      await second.query("reset role");
      await second.query("set role authenticated");
      const stagedImage = `${a.org}/${fbImage}.png`;
      assert.equal((await second.query("update storage.objects set version='changed' where name=$1", [stagedImage])).rowCount,0);
      assert.equal((await second.query("delete from storage.objects where name=$1", [stagedImage])).rowCount,0);
      await second.query("reset role");
      await second.query("set role service_role");
      assert.equal((await tick("facebook")).outcome, "published");
      assert.match(calls.at(-1)!.url.pathname,/\/101\/photos$/);
      assert.equal((await data(fbImage,"facebook")).provider_post_id, "101_399");
      const fbRevoked = await enqueue(["facebook"]);
      failure = "revoked-page";
      assert.equal((await tick("facebook")).outcome, "inputs_changed");
      assert.equal((await data(fbRevoked,"facebook")).status, "failed");
      const expiredMedia = await enqueue(["facebook"]);
      failure = "";
      assert.equal((await tick("facebook",{ sign: async () => { throw new PublishingPreparationError("inputs_changed"); } })).outcome, "inputs_changed");
      assert.equal((await data(expiredMedia,"facebook")).status, "failed");

      const mixed = await enqueue(["facebook","x"]);
      failure = "lost-response";
      assert.equal((await tick("facebook")).outcome, "unknown");
      assert.equal((await data(mixed,"facebook")).status, "needs_review");
      assert.equal((await data(mixed,"facebook")).last_error, "unknown");
      assert.equal((await data(mixed,"x")).status, "queued");
      assert.equal((await tick("facebook")).outcome, "empty");
      failure = "throttle";
      assert.equal((await tick("x")).outcome, "throttled");
      assert.equal((await data(mixed,"x")).status, "queued");
      assert.ok((await data(mixed,"x")).available_at > new Date());
      assert.equal((await tick("x")).outcome, "empty");
      failure = "";
      await makeDue(mixed,"x");
      await tick("x");
      assert.equal(calls.at(-1)!.data.text, "Fixture #existing\n\n#extra https://fixture.test/picture.png");
      assert.equal((await data(mixed,"x")).provider_post_id, "333");
      await enqueue(["x"], { caption: "x".repeat(260) });
      await tick("x");
      assert.equal(calls.at(-1)!.data.text, `${"x".repeat(260)}\n\n#existing #extra`);
      await enqueue(["x"], { media: false });
      failure = "revoked-x";
      assert.equal((await tick("x")).outcome, "inputs_changed");
      await enqueue(["x"], { media: false });
      failure = "lost-response";
      assert.equal((await tick("x")).outcome, "unknown");
      failure = "";

      const ig = await enqueue(["instagram"]);
      assert.equal((await tick("instagram")).outcome, "waiting");
      assert.equal((await data(ig,"instagram")).instagram_container_id, "12345");
      assert.equal((await data(ig,"instagram")).attempts, 0);
      assert.equal((await tick("instagram")).outcome, "empty");
      await makeDue(ig,"instagram");
      assert.equal((await tick("instagram")).outcome, "waiting");
      // A restart after claiming again reloads the saved container.
      await db.query(`update social_publication_jobs set status='claimed',claim_token=gen_random_uuid(),
        lease_until=now()-interval '1 second',available_at=now() where post_id=$1`, [ig]);
      containerStatus = "FINISHED";
      failure = "lost-response";
      assert.equal((await tick("instagram")).outcome, "unknown");
      assert.equal((await data(ig,"instagram")).status, "needs_review");
      assert.equal((await tick("instagram")).outcome, "empty");
      assert.equal(instagramCreates,1);
      assert.equal(jpegStages,1);
      assert.equal(instagramPublishes,1);
      failure = "";
      const failedIg = await enqueue(["instagram"]);
      await tick("instagram");
      await makeDue(failedIg,"instagram");
      containerStatus = "ERROR";
      assert.equal((await tick("instagram")).outcome, "rejected");
      assert.equal(instagramPublishes,1);

      const igPublished = await enqueue(["instagram"]);
      assert.equal((await tick("instagram")).outcome, "waiting");
      await makeDue(igPublished,"instagram");
      containerStatus = "FINISHED";
      assert.equal((await tick("instagram")).outcome, "published");
      assert.equal((await data(igPublished,"instagram")).provider_post_id, "2233");

      const li = await enqueue(["linkedin"]);
      failure = "throttle";
      assert.equal((await tick("linkedin")).outcome, "throttled");
      failure = "wrong-author";
      await makeDue(li,"linkedin");
      const beforeMismatch = calls.filter((call) => call.url.pathname === "/rest/posts").length;
      assert.equal((await tick("linkedin")).outcome, "inputs_changed");
      assert.equal(calls.filter((call) => call.url.pathname === "/rest/posts").length, beforeMismatch);

      failure = "";
      const liArticle = await enqueue(["linkedin"]);
      assert.equal((await tick("linkedin")).outcome, "published");
      assert.deepEqual(calls.at(-1)!.data.content, { article: { source: "https://fixture.test/picture.png", title: "Fixture #existing" } });
      assert.equal(calls.at(-1)!.headers.get("linkedin-version"), process.env.LINKEDIN_POSTS_API_VERSION || "202611");
      assert.equal((await data(liArticle,"linkedin")).provider_post_id, "urn:li:share:4321");
      const liLost = await enqueue(["linkedin"], { media: false });
      failure = "lost-response";
      assert.equal((await tick("linkedin")).outcome, "unknown");
      assert.equal((await data(liLost,"linkedin")).status, "needs_review");
      await db.query("update social_credentials set token_expires_at=now()-interval '1 hour' where id=$1", [credentialIds.get("linkedin")]);
      await enqueue(["linkedin"]);
      const beforeExpiry = calls.length;
      assert.equal((await tick("linkedin")).outcome, "inputs_changed");
      assert.equal(calls.length,beforeExpiry);
      assert.equal((await tick("linkedin")).outcome, "empty");
    }

    async function verifyCreative() {
      delete process.env.N8N_WEBHOOK_BASE_URL;
      delete process.env.N8N_SOCIAL_PUBLISH_WEBHOOK_URL;
      const { NextResponse } = await import("next/server");
      const image = await sharp({ create: { width: 12, height: 12, channels: 3, background: "blue" } }).png().toBuffer();
      const objects = new Map<string,Buffer>([
        [`${a.org}/input.png`,image],[`${b.org}/other.png`,image],[`${a.org}/invalid.png`,Buffer.from("invalid")],
      ]);
      const generations = new Map<string,Record<string, unknown>>();
      let providerCalls = 0;
      let spends = 0;
      let mode = "";
      const holding = pause();
      const reached = pause();
      let org = a;
      const tenantClient = {
        storage: { from: () => ({
          info: async (path: string) => ({ data: { size: objects.get(path)?.length } }),
          download: async (path: string) => ({ data: objects.get(path) ? new Blob([new Uint8Array(objects.get(path)!)]) : null }),
          upload: async (path: string, bytes: Buffer) => {
            if (mode === "upload-failed") return { error: new Error("fixture upload failed") };
            objects.set(path,bytes);
            return { error: null };
          },
          createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://fixture.test/${path}?token=blinded` } }),
          remove: async (paths: string[]) => { paths.forEach((path) => objects.delete(path)); return { error: null }; },
        }) },
        from(table: string) {
          assert.equal(table,"post_generations");
          const filters: Array<[string,unknown]> = [];
          const q = {
            select: () => q,
            eq(column: string, value: unknown) { filters.push([column,value]); return q; },
            async maybeSingle() {
              return { data: [...generations.values()].find((row) =>
                filters.every(([field,value]) => row[field] === value)) ?? null, error: null };
            },
            async insert(row: Record<string,unknown>) {
              if (mode === "insert-failed") return { error: new Error("fixture insert failed") };
              generations.set(String(row.id),row);
              return { error: null };
            },
          };
          return q;
        },
      };
      const service = rpcClient(first);
      overrides.set("@/lib/api-security", {
        JSON_LIMITS: { small: 16_000, medium: 64_000 },
        rateLimit: () => null,
        rateLimitDurable: () => { spends++; return null; },
        requireApiOrgContext: () => ({ ok: true, organizationId: org.org, user: { id: org.actor }, supabase: tenantClient }),
        readJsonObjectWithLimit: async (request: Request) => ({ ok: true, body: await request.json() }),
        jsonError: (error: string, status: number) => NextResponse.json({ error }, { status }),
      });
      overrides.set("@/lib/supabase", { createServerClient: () => service });
      const fakeAi = {
        generateImage: async ({ reference, prompt }: { reference?: { bytes: Buffer }; prompt: string }) => {
          providerCalls++;
          if (mode === "holding") { reached.resolve(); await holding.promise; }
          if (reference) assert.match(reference.bytes.toString("hex",0,8),/^89504e470d0a1a0a$/);
          return { buffer: image, model: "fixture-model", prompt };
        },
        generatePlatformCaptions: async (input: { imageDataUrl: string }) => {
          providerCalls++;
          assert.match(input.imageDataUrl,/^data:image\/png;base64,/);
          return { facebook: { caption: "Fixture caption", hashtags: [] } };
        },
        captionFromImage: async (input: { imageDataUrl: string }) => {
          providerCalls++;
          assert.match(input.imageDataUrl,/^data:image\/png;base64,/);
          return "Fixture vision caption";
        },
        enhanceCaption: async () => { providerCalls++; return "Fixture enhancement"; },
        OpenAINotConfiguredError: class extends Error {},
      };
      overrides.set("@/lib/posts/ai",fakeAi);
      overrides.set("./ai",fakeAi);
      const routes = {
        generate: (await import("../app/api/posts/generate-image/route")).POST,
        edit: (await import("../app/api/posts/edit-image/route")).POST,
        captions: (await import("../app/api/posts/generate-captions/route")).POST,
        vision: (await import("../app/api/posts/vision-caption/route")).POST,
        enhance: (await import("../app/api/posts/enhance-caption/route")).POST,
      };
      const req = (name: keyof typeof routes, body: Record<string,unknown>, key = randomUUID()) => routes[name](new Request(
        `http://localhost/api/posts/${name}`, { method: "POST", headers: { "idempotency-key": key }, body: JSON.stringify(body) },
      ));

      const imageKey = randomUUID();
      mode = "holding";
      const generating = req("generate",{ prompt: "create" },imageKey);
      await reached.promise;
      assert.equal((await req("generate",{ prompt: "create" },imageKey)).status,409);
      holding.resolve();
      const result = await generating;
      assert.equal(result.status,200);
      const saved = await result.json();
      assert.match(saved.image_path,new RegExp(`^${a.org}/`));
      assert.ok(generations.has(saved.generation_id));
      assert.equal((await req("generate",{ prompt: "create" },imageKey)).status,200);
      assert.equal((await req("generate",{ prompt: "different" },imageKey)).status,409);
      assert.equal(providerCalls,1);
      assert.equal(spends,1);
      mode = "";
      assert.equal((await req("generate",{ prompt: "create" })).status,200);
      assert.equal(providerCalls,2);
      const edited = await req("edit",{ editOf: saved.generation_id, editInstruction: "make it brighter" });
      assert.equal(edited.status,200);
      assert.equal(generations.get((await edited.json()).generation_id)?.parent_generation_id,saved.generation_id);
      const captions = await req("captions", { mediaUrl: `${a.org}/input.png`, userDescription: "Info", platforms: ["facebook"] });
      assert.equal((await captions.json()).captions.facebook.caption,"Fixture caption");
      assert.equal((await (await req("vision",{ mediaUrl: `${a.org}/input.png` })).json()).caption,"Fixture vision caption");
      assert.equal((await (await req("enhance",{ caption: "a caption" })).json()).caption,"Fixture enhancement");
      assert.equal(providerCalls,6);

      assert.equal((await req("vision",{ mediaUrl: `${a.org}/invalid.png` })).status,400);
      assert.equal((await req("vision",{ mediaUrl: `${b.org}/other.png` })).status,400);
      org = b;
      assert.equal((await req("edit",{ editOf: saved.generation_id, editInstruction: "wrong organization" })).status,404);
      org = a;
      assert.equal(providerCalls,6);

      const originalCount = generations.size;
      mode = "upload-failed";
      const failedKey = randomUUID();
      assert.equal((await req("generate",{ prompt: "store" },failedKey)).status,502);
      assert.equal((await req("generate",{ prompt: "store" },failedKey)).status,502);
      assert.equal(generations.size,originalCount);
      assert.equal(providerCalls,7);
      const originalObjects = objects.size;
      mode = "insert-failed";
      assert.equal((await req("generate",{ prompt: "store" })).status,502);
      assert.equal(objects.size,originalObjects);
      assert.equal(generations.size,originalCount);

      const denied = await rpcClient(second).rpc("claim_post_creative_request", {
        p_org: a.org,p_actor: b.actor,p_operation: "generate-image",p_request: randomUUID(),p_hash: "a".repeat(64),
      }).abortSignal(AbortSignal.timeout(3_000));
      assert.equal(denied.data.status,"forbidden");
      const { rows } = await db.query("select response from private.post_creative_requests where request_id=$1", [imageKey]);
      assert.ok(rows[0].response.body.image_path);
      assert.equal("signed_url" in rows[0].response.body,false);
    }
  } finally {
    await Promise.allSettled([db.end(),first.end(),second.end()]);
    await admin.query(`drop database ${database} with (force)`);
    await admin.end();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
