import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import Module from "node:module";
import { Client } from "pg";
import type { SupabaseClient } from "@supabase/supabase-js";

const moduleLoader = Module as unknown as { _load(id: string, ...args: unknown[]): unknown };
const loadOriginal = moduleLoader._load;
moduleLoader._load = function (id, ...args) {
  return id === "server-only" ? {} : loadOriginal.call(this, id, ...args);
};

const baseUrl = process.env.NATIVE_DELIVERY_TEST_DATABASE_URL;
if (!baseUrl || !["127.0.0.1", "localhost"].includes(new URL(baseUrl).hostname)) {
  throw new Error("Set NATIVE_DELIVERY_TEST_DATABASE_URL to a disposable local PostgreSQL admin connection.");
}

const rpcJson = new Set(["p_ids", "p_payload", "p_normalized", "p_events", "p_sender"]);
const rpcClient = (db: Client) => ({
  rpc(name: string, parameters: Record<string, unknown> = {}) {
    const entries = Object.entries(parameters);
    return {
      async abortSignal() {
        try {
          const placeholders = entries.map(([key], i) => `${key} => $${i + 1}`).join(", ");
          const inputs = entries.map(([key, value]) => rpcJson.has(key) && value !== null ? JSON.stringify(value) : value);
          const query = await db.query(`select public.${name}(${placeholders}) as value`, inputs);
          return { data: query.rows[0]?.value ?? null, error: null };
        } catch (error) {
          return { data: null, error };
        }
      },
    };
  },
}) as unknown as SupabaseClient;

async function main() {
  const { runNativeGmailSync } = await import("../lib/gmail/native-sync");
  const { runNativeGmailBackfill } = await import("../lib/gmail/native-backfill");
  const { runNativeMailboxSync } = await import("../lib/mailbox/native-sync");
  const { resolveMailboxDestination } = await import("../lib/mailbox/destination");
  const { processNativeOutboundJob } = await import("../lib/native-outbound");
  const { runSocialPublications } = await import("../lib/posts/publication-jobs");
  const name = `native_delivery_${randomUUID().replace(/-/g, "")}`;
  const admin = new Client({ connectionString: baseUrl, connectionTimeoutMillis: 4_000 });
  const uri = new URL(baseUrl!);
  uri.pathname = `/${name}`;
  const db = new Client({ connectionString: uri.href });
  const first = new Client({ connectionString: uri.href });
  const second = new Client({ connectionString: uri.href });
  await admin.connect();
  await admin.query(`create database ${name}`);
  try {
    await db.connect();
    await db.query(await readFile("scripts/sql/native_delivery_test_schema.sql", "utf8"));
    for (const migration of [
      "20260713170000_gmail_backfill_jobs.sql",
      "20261201040000_people_scheduler_claims.sql",
      "20261201040100_daily_report_scheduler.sql",
      "20261201040300_scoped_inbound_events.sql",
      "20261201040400_native_inbound_pipeline.sql",
      "20261201040500_gmail_sync_resume.sql",
      "20261201040700_native_mailbox_imports.sql",
      "20261201040800_native_outbound_queue.sql",
      "20261201040900_social_publication_jobs.sql",
      "20261201041000_native_delivery_schedulers.sql",
      "20261201041300_archive_historical_email.sql",
    ]) {
      await db.query(await readFile(`supabase/migrations/${migration}`, "utf8")).catch((error) => {
        throw new Error(`Migration failed: ${migration}`, { cause: error });
      });
    }
    await db.query("grant select, insert, update on public.gmail_backfill_jobs to service_role");
    for (const suite of ["workflow_migration_regression", "native_inbound_regression"]) {
      const sql = await readFile(`scripts/sql/${suite}.sql`, "utf8");
      await db.query(sql.replace(/^\\set ON_ERROR_STOP on$/m, ""));
    }
    await first.connect();
    await second.connect();
    await first.query("set role service_role");
    await second.query("set role service_role");
    const rpc = rpcClient(first);
    const alternate = rpcClient(second);
    const call = async (name: string, args: Record<string, unknown> = {}, client = rpc) => {
      const response = await client.rpc(name, args).abortSignal(AbortSignal.timeout(5_000));
      if (response.error) throw response.error;
      return response.data;
    };
    const row = async (sql: string, parameters: unknown[] = []) => (await db.query(sql, parameters)).rows[0];
    const a = { team: randomUUID(), ws: randomUUID(), org: randomUUID(), actor: randomUUID() };
    const b = { team: randomUUID(), ws: randomUUID(), org: randomUUID(), actor: randomUUID() };
    for (const tenant of [a, b]) {
      await db.query("insert into organizations values ($1)", [tenant.org]);
      await db.query("insert into teams values ($1,$2,$3)", [tenant.team, tenant.org, tenant.actor]);
      await db.query("insert into workspaces values ($1,$2)", [tenant.ws, tenant.team]);
      await db.query("insert into profiles values ($1,$2)", [tenant.actor, tenant.team]);
      await db.query("insert into user_profiles values ($1,$2)", [tenant.actor, tenant.org]);
    }
    const gmail = randomUUID();
    const gmailEmail = "inbox@example.test";
    const imapA = randomUUID();
    const imapB = randomUUID();
    await db.query(`insert into gmail_credentials (id,team_id,workspace_id,credential_type,status,email_address,imap_host)
      values ($1,$2,$3,'oauth','connected',$4,null),($5,$2,$3,'imap','connected',$6,'imap.example.test'),
      ($7,$8,$9,'imap','connected',$6,'imap.example.test')`,
    [gmail, a.team, a.ws, gmailEmail, imapA, "mail@example.test", imapB, b.team, b.ws]);

    const importJob = await row(`insert into gmail_backfill_jobs(workspace_id,team_id,after_date)
      values ($1,$2,now() - interval '90 days') returning id,credential_id`, [a.ws,a.team]);
    assert.equal(importJob.credential_id, gmail);
    await first.query("begin");
    const lease = await call("claim_native_gmail_import");
    assert.equal(lease.id, importJob.id);
    assert.equal(await call("claim_native_gmail_import", {}, alternate), null);
    await first.query("commit");
    await db.query("update gmail_backfill_jobs set lease_until = now() - interval '1 second' where id=$1", [importJob.id]);
    assert.equal(await call("checkpoint_native_gmail_import", {
      p_job: importJob.id, p_token: lease.claim_token, p_ids: ["stale"], p_next: null,
    }), false);
    await call("record_scoped_inbound_event", { p_channel: "gmail", p_account: gmail, p_provider_event_id: "live", p_payload: {} });

    let requested = 0;
    let fail = true;
    const gmailServices: NonNullable<Parameters<typeof runNativeGmailBackfill>[1]> = {
      now: Date.now,
      credential: async () => ({ ok: true, credential: {
        connectedAt: "2026-12-01T00:00:00Z", id: gmail, emailAddress: gmailEmail, teamId: a.team, workspaceId: a.ws, accessToken: "fixture", tokenExpiry: "2030-01-01T00:00:00Z",
      } }),
      list: async () => { requested++; return { messageIds: ["live","historical"], nextPageToken: null }; },
      fetch: async (_token, id) => {
        if (id === "historical" && fail) {
          fail = false;
          throw new Error("fixture interrupted");
        }
        const time = id === "new-mail" ? "2026-12-01T00:01:00Z" : "2026-11-30T23:59:00Z";
        return { id, internalDate: String(Date.parse(time)), threadId: id, payload: {
          mimeType: "text/plain", body: { data: Buffer.from("Please send a price estimate for our project.").toString("base64url") },
          headers: [{ name: "From", value: "sender@example.test" }],
        } };
      },
    };
    assert.equal((await runNativeGmailBackfill(rpc, gmailServices)).outcome, "retry");
    assert.deepEqual((await row("select remaining from gmail_backfill_jobs where id=$1", [importJob.id])).remaining, ["historical"]);
    await db.query("update gmail_backfill_jobs set available_at=now() where id=$1", [importJob.id]);
    assert.equal((await runNativeGmailBackfill(rpc, gmailServices)).completed, true);
    assert.equal(requested, 1);
    assert.equal((await row("select count(*)::int as count from scoped_inbound_events where channel='gmail'")).count, 2);

    const archived = await row("select * from scoped_inbound_events where provider_event_id='historical'");
    assert.equal(archived.historical, true);
    assert.equal(archived.status, "processed");
    assert.equal(archived.stage, "intake");
    assert.equal(archived.held_outbound_intent, null);
    assert.ok(archived.conversation_id);
    assert.equal((await row("select customer_email from conversations where id=$1", [archived.conversation_id])).customer_email,
      "sender@example.test");
    // A live-first overlap retains its original job. History-first overlap cannot wake the AI worker.
    const existing = await row("select * from scoped_inbound_events where provider_event_id='live'");
    assert.equal(existing.historical, false);
    assert.equal(existing.status, "received");
    const replay = await call("record_scoped_inbound_event", {
      p_channel: "gmail", p_account: gmail, p_provider_event_id: "historical", p_payload: {},
    });
    assert.equal(replay, archived.id);
    assert.equal(await call("claim_native_inbound", { p_channels: ["gmail"], p_event_id: replay }), null);
    const archiveArgs = {
      p_team: a.team, p_workspace: a.ws, p_account: gmail, p_channel: "gmail",
      p_provider_id: "historical", p_payload: archived.raw_payload, p_normalized: null,
    };
    assert.equal(await call("archive_historical_email", archiveArgs), false);
    assert.equal(await call("archive_historical_email", { ...archiveArgs, p_provider_id: "noise" }), false);
    await db.query(`insert into inbound_events (platform,external_message_id,team_id,workspace_id,raw_payload,status)
      values ('gmail',$1,$2,$3,$4,'processed')`,
    [archived.raw_payload.headers["message-id"], a.team, a.ws, archived.raw_payload]);
    assert.equal(await call("archive_historical_email", { ...archiveArgs, p_provider_id: "legacy" }), false);
    assert.equal(await row("select id from scoped_inbound_events where provider_event_id='legacy'"), undefined);
    await assert.rejects(call("archive_historical_email", {
      ...archiveArgs, p_team: b.team, p_workspace: b.ws, p_provider_id: "other-team",
    }), /Mailbox unavailable/);
    assert.equal((await row("select count(*)::int n from conversations")).n, 1);
    assert.equal((await row("select count(*)::int n from leads")).n, 0);
    assert.equal((await row("select count(*)::int n from reply_drafts")).n, 0);
    assert.equal((await row("select count(*)::int n from followups")).n, 0);
    assert.equal((await row("select count(*)::int n from outbound_jobs")).n, 0);
    assert.equal(await call("next_held_outbound_intent"), null);
    assert.equal((await row(`select has_function_privilege('authenticated',
      'public.archive_historical_email(uuid,uuid,uuid,text,text,jsonb,jsonb)','execute') or
      has_function_privilege('service_role','public.record_native_gmail_import(uuid,uuid,text,jsonb)','execute') as allowed`)).allowed, false);

    const wakes: string[] = [];
    const sync = await runNativeGmailSync(rpc, {
      ...gmailServices,
      list: async () => ({ messageIds: ["historical", "old-mail", "new-mail"], nextPageToken: null }),
      wake: async (_db, _channel, id) => { wakes.push(id); },
    });
    assert.equal(sync.errors, 0);
    assert.equal((await row("select status from scoped_inbound_events where provider_event_id='old-mail'")).status, "processed");
    assert.equal((await row("select count(*)::int n from conversations")).n, 2);
    const liveMail = await row("select * from scoped_inbound_events where provider_event_id='new-mail'");
    assert.equal(liveMail.status, "received");
    assert.deepEqual(wakes, [liveMail.id]);

    const revoked = await row(`insert into gmail_backfill_jobs(workspace_id,team_id,after_date)
      values ($1,$2,now() - interval '90 days') returning id`, [a.ws,a.team]);
    const revokedHttp = { ...gmailServices, fetch: async () => {
      await db.query("update gmail_credentials set status='failed' where id=$1", [gmail]);
      return gmailServices.fetch("fixture","live");
    } };
    assert.equal((await runNativeGmailBackfill(rpc, revokedHttp)).outcome, "credential_unavailable");
    assert.equal((await row("select status from gmail_backfill_jobs where id=$1", [revoked.id])).status, "failed");
    await db.query("update gmail_credentials set status='connected' where id=$1", [gmail]);

    type Lookup = NonNullable<Parameters<typeof resolveMailboxDestination>[2]>;
    const dns = (addresses: Array<{ address: string; family: number }>) => (async () => addresses) as unknown as Lookup;
    await assert.rejects(resolveMailboxDestination("local.example.test", 993, dns([{ address: "127.0.0.1", family: 4 }])), /destination_denied/);
    await assert.rejects(resolveMailboxDestination("local.example.test", 993, dns([
      { address: "8.8.8.8", family: 4 }, { address: "::ffff:127.0.0.1", family: 6 },
    ])), /destination_denied/);
    assert.equal((await resolveMailboxDestination("imap.example.test", 993, dns([{ address: "8.8.8.8", family: 4 }]))).address, "8.8.8.8");

    let reset = false;
    let interrupted = true;
    const mailboxServices: NonNullable<Parameters<typeof runNativeMailboxSync>[1]> = {
      now: Date.now,
      credential: async (_supabase, id, credential) => ({ ok: true, credential: {
        connectedAt: "2026-12-01T00:00:00Z", id: credential!, teamId: id === a.ws ? a.team : b.team, workspaceId: id, emailAddress: "mail@example.test",
        smtp: null, imap: { host: "imap.example.test", port: 993, tls: true, user: credential!, pass: "fixture" },
      } }),
      page: async (endpoint, opts) => {
        if (endpoint.user === imapA && interrupted) {
          interrupted = false;
          throw new Error("interrupted");
        }
        const validity = reset ? "22" : "11";
        const lastUid = reset ? 1 : opts.lastUid + 1;
        return { validity, lastUid, recoverySince: null, messages: [{
          uid: lastUid, messageId: "<same@example.test>", subject: "Fixture", from: "send@example.test",
          deliveredAt: endpoint.user === imapA ? "2026-11-30T23:59:00Z" : "2026-12-01T00:01:00Z",
          textPlain: "Please send us more information about pricing.", references: [], inReplyTo: null, date: new Date().toISOString(), host: endpoint.host,
        }] };
      },
    };
    const mailboxTick = await runNativeMailboxSync(rpc, mailboxServices);
    assert.equal(mailboxTick.errors, 1);
    assert.equal((await row("select last_uid from native_mailbox_sync where credential_id=$1", [imapA])).last_uid, "0");
    await db.query("update native_mailbox_sync set available_at=now()");
    await runNativeMailboxSync(rpc, mailboxServices);
    reset = true;
    await runNativeMailboxSync(rpc, mailboxServices);
    assert.ok((await row("select coverage_gap_at from native_mailbox_sync where credential_id=$1", [imapA])).coverage_gap_at);
    assert.equal((await row("select count(*)::int as count from scoped_inbound_events where channel='email'")).count, 2);
    const oldImap = await row("select * from scoped_inbound_events where receiving_account_id=$1", [imapA]);
    assert.equal(oldImap.historical, true);
    assert.ok(oldImap.conversation_id);
    assert.equal((await row("select status from scoped_inbound_events where receiving_account_id=$1", [imapB])).status, "received");
    await db.query("update gmail_credentials set status='failed' where id=$1", [imapA]);
    assert.equal((await runNativeMailboxSync(rpc, mailboxServices)).mailboxes, 1);

    async function newDraft() {
      const conversation = randomUUID();
      const draft = randomUUID();
      await db.query("insert into conversations (id,team_id,workspace_id,customer_email,source) values ($1,$2,$3,$4,'gmail')",
        [conversation,a.team,a.ws,"recipient@example.test"]);
      const data = await row(`insert into reply_drafts (id,team_id,workspace_id,conversation_id,draft_text)
        values ($1,$2,$3,$4,'original') returning updated_at::text as version`, [draft,a.team,a.ws,conversation]);
      return { draft, conversation, version: data.version };
    }
    const approvalArgs = ({ draft, version }: Awaited<ReturnType<typeof newDraft>>) => ({
      p_draft: draft, p_team: a.team, p_actor: a.actor, p_version: version,
      p_action: "approve", p_text: "approved text", p_reason: null,
    });

    const draftA = await newDraft();
    const args = approvalArgs(draftA);
    assert.equal((await call("save_native_reply_decision", { ...args, p_actor: b.actor })).error, "forbidden");
    await first.query("begin");
    const uncommitted = await call("save_native_reply_decision", args);
    assert.ok(uncommitted.job.id);
    assert.equal(await call("claim_native_outbound", {}, alternate), null);
    await first.query("rollback");
    assert.equal((await row("select approval_status from reply_drafts where id=$1", [draftA.draft])).approval_status, "pending");

    const [approval1, approval2] = await Promise.all([
      call("save_native_reply_decision", args), call("save_native_reply_decision", args, alternate),
    ]);
    assert.equal(approval1.job.id, approval2.job.id);
    assert.equal((await row("select count(*)::int as count from outbound_jobs")).count, 1);
    await assert.rejects(db.query("update reply_drafts set draft_text='changed' where id=$1", [draftA.draft]), /locked/);
    await second.query("reset role");
    await second.query("set role authenticated");
    await second.query("select set_config('test.team',$1,false)", [b.team]);
    assert.equal((await second.query("select id from outbound_jobs")).rowCount, 0);
    await assert.rejects(second.query("select public.claim_native_outbound()"), /permission denied/);
    await second.query("reset role");
    await second.query("set role service_role");

    const edited = await newDraft();
    await db.query("update reply_drafts set draft_text='edited' where id=$1", [edited.draft]);
    assert.equal((await call("save_native_reply_decision", approvalArgs(edited))).error, "stale_version");
    const rejected = await newDraft();
    await call("save_native_reply_decision", {
      ...approvalArgs(rejected), p_action: "reject", p_text: null, p_reason: "needs revision",
    });
    assert.equal((await row("select approval_status from reply_drafts where id=$1", [rejected.draft])).approval_status, "rejected");

    let providerCalls = 0;
    const outcome = async (kind: "lost_ack" | "rejected" | "prepare_failed" | "sent") => {
      const job = await call("claim_native_outbound");
      assert.ok(job);
      assert.equal(await call("claim_native_outbound", {}, alternate), null);
      return [job, await processNativeOutboundJob(rpc, job, {
        credential: gmailServices.credential,
        find: async () => null,
        send: async (_supabase, _input, _draft, dispatch) => {
          if (kind === "prepare_failed") throw new Error("preparation failed");
          assert.equal(await dispatch!.beforeDispatch(job.sender, job.recipient), true);
          providerCalls++;
          if (kind === "lost_ack") throw new Error("accepted but timeout");
          return kind === "sent" ? { status: 200, body: { success: true, messageId: "provider-1" } }
            : { status: 502, body: { success: false, delivery: "provider_rejected" } };
        },
      })] as const;
    };
    const [unknown, unknownOutcome] = await outcome("lost_ack");
    assert.equal(unknownOutcome, "delivery_unknown");
    assert.equal(await call("claim_native_outbound"), null);
    assert.equal((await row("select status from outbound_jobs where id=$1", [unknown.id])).status, "needs_review");
    const draftB = await newDraft();
    await call("save_native_reply_decision", approvalArgs(draftB));
    const [retry, retryOutcome] = await outcome("prepare_failed");
    assert.equal(retryOutcome, "retry");
    assert.equal(providerCalls, 1);
    await db.query("update outbound_jobs set available_at=now() where id=$1", [retry.id]);
    assert.equal((await outcome("rejected"))[1], "provider_rejected");
    const draftC = await newDraft();
    await call("save_native_reply_decision", approvalArgs(draftC));
    const crashed = await call("claim_native_outbound");
    assert.ok(await call("begin_native_outbound", {
      p_job: crashed.id, p_token: crashed.claim_token, p_sender: crashed.sender, p_recipient: crashed.recipient,
    }));
    await db.query("update outbound_jobs set lease_until=now()-interval '1 second' where id=$1", [crashed.id]);
    assert.equal(await call("claim_native_outbound"), null);
    assert.equal((await row("select status from outbound_jobs where id=$1", [crashed.id])).status, "needs_review");
    const draftD = await newDraft();
    await call("save_native_reply_decision", approvalArgs(draftD));
    assert.equal((await outcome("sent"))[1], "sent");
    assert.equal((await row("select approval_status,provider_message_id from reply_drafts where id=$1", [draftD.draft])).provider_message_id, "provider-1");

    await db.query(`insert into social_credentials(id,organization_id,platform,access_token) values
      ($1,$2,'facebook','fixture'),($3,$2,'x','fixture')`, [randomUUID(),a.org,randomUUID()]);
    async function createPost(platforms: string[]) {
      const id = randomUUID();
      const path = `${a.org}/${id}.png`;
      await db.query("insert into storage.objects (id,bucket_id,name,version) values ($1,'post-media',$2,'fixture-1')",
        [randomUUID(),path]);
      await db.query(`insert into social_posts (id,organization_id,platforms,status,media_url,approval_status,approved_at,scheduled_at)
        values ($1,$2,$3,'scheduled',$4,'approved',now(),now()-interval '3 hours')`, [id,a.org,platforms,path]);
      return id;
    }
    const post = await createPost(["facebook","x"]);
    assert.equal((await call("enqueue_social_publication", { p_post: post, p_org: b.org, p_actor: b.actor })).error, "not_found");
    await Promise.all([
      call("enqueue_social_publication", { p_post: post, p_org: a.org, p_actor: a.actor }),
      call("enqueue_due_social_publications", { p_limit: 2 }, alternate),
    ]);
    assert.equal((await row("select count(*)::int as count from social_publication_jobs where post_id=$1", [post])).count, 2);
    const blockedEdit = await call("claim_social_publication", { p_platforms: ["facebook"] });
    assert.equal(await call("claim_social_publication", { p_platforms: ["facebook"] }, alternate), null);
    assert.ok(blockedEdit);
    await assert.rejects(db.query("update social_posts set status='draft' where id=$1", [post]), /active or completed/);
    await assert.rejects(db.query("update social_posts set captions='{}' where id=$1", [post]), /active or completed/);
    await db.query("update social_publication_jobs set lease_until=now()-interval '1 second' where id=$1", [blockedEdit.id]);

    const counts: string[] = [];
    const adapters: Parameters<typeof runSocialPublications>[1] = {
      facebook: { prepare: async (job) => async () => {
        counts.push(job.platform);
        return { kind: "published", providerPostId: "facebook-fixture" };
      } },
      x: { prepare: async (job) => async () => {
        counts.push(job.platform);
        return { kind: "rejected" };
      } },
    };
    assert.equal((await runSocialPublications(rpc, { facebook: adapters.facebook })).outcome, "published");
    assert.equal((await runSocialPublications(rpc, { x: adapters.x })).outcome, "rejected");
    assert.deepEqual(counts, ["facebook","x"]);
    assert.equal((await row("select status from social_posts where id=$1", [post])).status, "failed");
    assert.equal((await call("enqueue_social_publication", { p_post: post, p_org: a.org, p_actor: a.actor })).queued, 1);
    assert.equal(await call("claim_social_publication", { p_platforms: ["facebook"] }), null);
    assert.equal((await runSocialPublications(rpc, { x: { prepare: async () => async () => {
      counts.push("x");
      throw new Error("provider acknowledgement lost");
    } } })).outcome, "unknown");
    assert.equal(await call("claim_social_publication", { p_platforms: ["x"] }), null);
    assert.match((await row("select publish_error from social_posts where id=$1", [post])).publish_error, /needs review on x/i);
    assert.deepEqual(counts, ["facebook","x","x"]);

    const changedMedia = await createPost(["facebook"]);
    await call("enqueue_due_social_publications", { p_limit: 1 });
    await db.query("update storage.objects set version='fixture-2' where name=$1", [`${a.org}/${changedMedia}.png`]);
    assert.equal((await runSocialPublications(rpc, { facebook: adapters.facebook })).outcome, "inputs_changed");
    assert.deepEqual(counts, ["facebook","x","x"]);
    const changedAccount = await createPost(["facebook"]);
    await call("enqueue_due_social_publications", { p_limit: 1 });
    await db.query("update social_credentials set access_token='rotated' where organization_id=$1 and platform='facebook'", [a.org]);
    assert.equal((await runSocialPublications(rpc, { facebook: adapters.facebook })).outcome, "inputs_changed");
    assert.deepEqual(counts, ["facebook","x","x"]);


    console.log("Native migration PostgreSQL regressions passed (steps 10–14).");
  } finally {
    await Promise.allSettled([db.end(), first.end(), second.end()]);
    await admin.query(`drop database ${name} with (force)`);
    await admin.end();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
