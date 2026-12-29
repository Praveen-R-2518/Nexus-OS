import assert from "node:assert/strict";
import Module from "node:module";
import type { SupabaseClient } from "@supabase/supabase-js";

const loader = Module as unknown as { _load: (...args: unknown[]) => unknown };
const load = loader._load;
loader._load = function (...args: unknown[]) {
  if (args[0] === "server-only") return {};
  return load.apply(this, args);
};

async function main() {
  const { predatesConnection, importCutoff } = await import("../lib/native-inbound/history");
  const account = { id: "a", teamId: "t", workspaceId: "w", connectedAt: "2026-12-01T00:00:00Z" };
  assert.equal(importCutoff(account, "2026-12-01T00:00:05Z"), account.connectedAt);
  assert.equal(importCutoff(account, "2026-11-30T00:00:00Z"), "2026-11-30T00:00:00Z");
  assert.equal(predatesConnection(account, account.connectedAt), false);
  assert.equal(predatesConnection(account, undefined), true);
  assert.equal(predatesConnection(account, "invalid"), true);
  assert.equal(predatesConnection({ ...account, connectedAt: null }, account.connectedAt), true);
  const { runNativeGmailSync } = await import("../lib/gmail/native-sync");
  const { listGmailMessageIds, fetchGmailMessage } = await import("../lib/gmail/backfill");
  const originalFetch = async (url: string | URL | Request) => {
    const query = new URL(String(url)).searchParams;
    assert.equal(query.get("pageToken"), "next");
    assert.match(query.get("q") ?? "", /^after:\d+ before:\d+ in:inbox$/);
    return Response.json({ messages: [{ id: "id-1" }], nextPageToken: "last" });
  };
  const listed = await listGmailMessageIds("fixture", {
    afterDate: "2026-12-01T00:00:00Z", beforeDate: "2026-12-01T01:00:00Z", pageToken: "next",
  }, originalFetch);
  assert.deepEqual(listed, { messageIds: ["id-1"], nextPageToken: "last" });
  await assert.rejects(listGmailMessageIds("fixture", {
    afterDate: "2026-12-01T00:00:00Z", beforeDate: "2026-12-01T01:00:00Z", pageToken: "bad",
  }, async () => new Response("", { status: 400 })), /gmail_invalid_page/);
  await assert.rejects(fetchGmailMessage("fixture", "id-1", async () =>
    Response.json({ error: { errors: [{ reason: "userRateLimitExceeded" }] } }, { status: 403 }),
  { signal: AbortSignal.timeout(1_000), strict: true }), /gmail_rate_limited/);

  let now = Date.parse("2026-12-01T11:00:00Z");
  const state = {
    credential_id: "account-1", claim_token: "lease", account_email: "nexus@example.test",
    team_id: "team-1", workspace_id: "workspace-1", account_changed: false,
    completed_through: "2026-12-01T00:00:00Z", scan_through: "2026-12-01T11:00:00Z",
    remaining: null as string[] | null, page_token: null as string | null,
  };
  let nextPage: string | null = null;
  let breakAfterFirst = true;
  let failDatabase = false;
  let invalidPage = true;
  let rateLimited = true;
  const seenReleases: string[] = [];
  const fetched: string[] = [];
  const madeDurable = new Set<string>();
  const windows: Array<[string, string | undefined]> = [];
  const client = {
    rpc(name: string, args: Record<string, unknown>) {
      return { abortSignal: async () => {
        const ok = (data: unknown) => ({ data, error: null });
        if (name === "claim_native_gmail_sync") {
          return ok((args.p_exclude as string[]).includes(state.credential_id) ? null : structuredClone(state));
        }
        assert.equal(args.p_id, state.credential_id);
        assert.equal(args.p_token, state.claim_token);
        if (name === "checkpoint_native_gmail_page") {
          assert.equal(state.remaining, null);
          state.remaining = args.p_ids as string[];
          nextPage = args.p_next as string | null;
          return ok(true);
        }
        if (name === "record_native_gmail_message") {
          const id = args.p_message_id as string;
          assert.equal(state.remaining?.[0], id);
          if (failDatabase) return { data: null, error: new Error("fixture write failed") };
          madeDurable.add(id);
          state.remaining = state.remaining!.slice(1);
          return ok({ event_id: id });
        }
        if (name === "release_native_gmail_sync") {
          const outcome = args.p_outcome as string;
          seenReleases.push(outcome);
          if (outcome === "invalid_page") state.page_token = null;
          if (outcome === "page_done") {
            assert.deepEqual(state.remaining, []);
            state.remaining = null;
            state.page_token = nextPage;
            if (state.page_token === null) state.completed_through = state.scan_through;
          }
          return ok(true);
        }
        throw new Error(`Unexpected RPC ${name}`);
      } };
    },
  };
  const deps = {
    credential: async (_db: SupabaseClient, workspace: string, options?: { id: string }) => {
      assert.equal(options?.id, state.credential_id);
      assert.equal(workspace, state.workspace_id);
      return { ok: true, credential: {
        id: state.credential_id, workspaceId: state.workspace_id, teamId: state.team_id,
        connectedAt: "2026-12-01T00:00:00Z", emailAddress: state.account_email, accessToken: "fixture", tokenExpiry: "",
      } };
    },
    list: async (_token: string, args: Parameters<typeof listGmailMessageIds>[1]) => {
      windows.push([args.afterDate, args.beforeDate]);
      if (args.pageToken && invalidPage) {
        invalidPage = false;
        throw new Error("gmail_invalid_page");
      }
      if (args.pageToken && rateLimited) {
        rateLimited = false;
        throw new Error("gmail_rate_limited");
      }
      return args.pageToken
        ? { messageIds: ["c"], nextPageToken: null }
        : { messageIds: ["a", "b"], nextPageToken: "second" };
    },
    fetch: async (_token: string, id: string) => {
      fetched.push(id);
      if (breakAfterFirst) {
        breakAfterFirst = false;
        now += 46_000;
      }
      return { id, internalDate: String(now), threadId: "thread", payload: { headers: [{ name: "Subject", value: "Please send prices" }] } };
    },
    wake: async () => undefined,
    now: () => now,
  };
  const run = () => runNativeGmailSync(client as unknown as SupabaseClient, deps);
  await run();
  assert.deepEqual(state.remaining, ["b"]);
  assert.equal(state.completed_through, "2026-12-01T00:00:00Z");
  failDatabase = true;
  assert.equal((await run()).errors, 1);
  assert.deepEqual(state.remaining, ["b"]);
  failDatabase = false;
  await run();
  assert.equal(state.page_token, "second");
  await run();
  assert.equal(state.page_token, null);
  await run();
  await run();
  await run();
  assert.deepEqual(seenReleases, ["yielded", "sync_failed", "page_done", "invalid_page", "page_done", "rate_limited", "page_done"]);
  assert.deepEqual([...madeDurable], ["a", "b", "c"]);
  assert.deepEqual(fetched, ["a", "b", "b", "a", "b", "c"]);
  assert.ok(windows.every(([from, to]) => from === "2026-12-01T00:00:00Z" && to === "2026-12-01T11:00:00Z"));
  assert.equal(state.completed_through, "2026-12-01T11:00:00Z");
  console.log("native_gmail_sync.test.ts: all checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
