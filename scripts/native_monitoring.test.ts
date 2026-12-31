/**
 * Task 20 native workflow monitoring.
 * Run: MONITORING_TEST_DATABASE_URL=postgresql://postgres:local-fixture@127.0.0.1:55441/postgres \
 *   node --import tsx scripts/native_monitoring.test.ts
 */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import Module from "node:module";
import { Client } from "pg";
import { interpretSchedulerResult } from "../lib/monitoring/outcome";
import { redactMonitoringRecord, safeErrorCode } from "../lib/monitoring/redact";
import { evaluateWorkflowHealth, collectAlertConditions, evaluateAll } from "../lib/monitoring/evaluate";
import { createPgMonitoringDb } from "../lib/monitoring/pg-db";
import { reconcileAlerts } from "../lib/monitoring/alerts";
import { runNativeMonitoring } from "../lib/monitoring/engine";
import { buildTenantSnapshot } from "../lib/monitoring/snapshot";
import { memoryAlertSink, resetMemoryAlertSink, pingExternalHeartbeat, webhookAlertSink } from "../lib/monitoring/sink";
import type { SqlClient } from "../lib/monitoring/sql";
import type { QueueSnapshot } from "../lib/monitoring/types";

const nodeModule = Module as unknown as { _load(id: string, ...args: unknown[]): unknown };
const originalLoad = nodeModule._load;
nodeModule._load = function (id, ...args) {
  return id === "server-only" ? {} : originalLoad.call(this, id, ...args);
};

const url = process.env.MONITORING_TEST_DATABASE_URL
  ?? process.env.TEST_DATABASE_URL
  ?? process.env.FOLLOWUP_TEST_DATABASE_URL;
if (!url || !["127.0.0.1", "localhost"].includes(new URL(url).hostname)) {
  throw new Error("Set MONITORING_TEST_DATABASE_URL to a disposable local PostgreSQL admin connection.");
}

function sqlClient(db: Client): SqlClient {
  // pg.Client owns one connection. Use separate clients for concurrent evaluators.
  let ready = Promise.resolve();
  return {
    async query(text, params = []) {
      const query = ready.then(() => db.query(text, params));
      ready = query.then(() => undefined, () => undefined);
      const result = await query;
      return { rows: result.rows as Array<Record<string, unknown>> };
    },
  };
}

function emptyQueue(key: QueueSnapshot["workflow_key"]): QueueSnapshot {
  return {
    workflow_key: key,
    pending: 0,
    processing: 0,
    failed: 0,
    exhausted: 0,
    expired_leases: 0,
    needs_review: 0,
    oldest_waiting_at: null,
    backlog_age_seconds: null,
  };
}

async function listenSink() {
  const received: unknown[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(chunk as Buffer));
    req.on("end", () => {
      if (req.method === "POST") {
        received.push(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("sink failed to bind");
  return {
    received,
    url: `http://127.0.0.1:${address.port}/alert`,
    heartbeatUrl: `http://127.0.0.1:${address.port}/heartbeat`,
    async close() {
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    },
  };
}

async function main() {
  process.env.FOLLOWUP_SCHEDULER_TOKEN = "followup-monitor-token-32chars-ok";
  process.env.PEOPLE_MATCH_SCHEDULER_TOKEN = "people-monitor-token-32chars-ok";
  process.env.NATIVE_MONITORING_SCHEDULER_TOKEN = "monitor-scheduler-token-32chars";
  process.env.NATIVE_MONITORING_ALLOW_HTTP_SINK = "true";
  process.env.NATIVE_MONITORING_TEST_SINK = "memory";

  const partial = interpretSchedulerResult("native-inbound", 200, {
    committed: 1, retried: 1, parked: 0, lost: 0,
  });
  assert.equal(partial.outcome, "partial", "HTTP 200 with retries is a partial failure");
  const empty = interpretSchedulerResult("followups", 200, {
    success: true, claimed: 0, processed: 0, failed: 0, skipped: 0,
  });
  assert.equal(empty.outcome, "empty");
  const unknown = interpretSchedulerResult("native-outbound", 200, { outcome: "delivery_unknown" });
  assert.equal(unknown.outcome, "partial");
  assert.equal(unknown.errorCode, "delivery_unknown");

  assert.equal(interpretSchedulerResult("native-inbound", 200, { parked: 1 }).outcome, "failed");
  assert.equal(interpretSchedulerResult("native-inbound", 200, { parked: 1, committed: 1 }).outcome, "partial");
  assert.equal(interpretSchedulerResult("daily-report", 502, { saved: 1, failed: 1 }).outcome, "partial");
  assert.equal(interpretSchedulerResult("social-publication", 200, { postsQueued: 1, outcome: "empty" }).outcome, "progress");
  assert.equal(interpretSchedulerResult("social-publication", 200, { outcome: "waiting" }).outcome, "progress");
  assert.equal(interpretSchedulerResult("social-publication", 200, { outcome: "published" }).outcome, "success");
  assert.equal(interpretSchedulerResult("gmail-import", 200, { completed: false, outcome: "page_done" }).outcome, "progress");
  assert.equal(interpretSchedulerResult("gmail-import", 200, { completed: true, outcome: "page_done" }).outcome, "success");

  assert.equal(interpretSchedulerResult("native-inbound", 200, { committed: 1, completed: 0 }).outcome, "progress");
  assert.equal(interpretSchedulerResult("native-inbound", 200, { committed: 1, completed: 1 }).outcome, "success");

  const redacted = redactMonitoringRecord({
    token: "secret-token",
    body: "customer email body",
    signed_url: "https://files.test/x?token=abc",
    pending: 2,
  });
  assert.equal(redacted.token, "[redacted]");
  assert.equal(redacted.body, "[redacted]");
  assert.equal(redacted.pending, 2);
  assert.equal(safeErrorCode("user@example.com failed"), "redacted_error");

  const idle = evaluateWorkflowHealth("followups", {
    workflow_key: "followups",
    enabled: true,
    cadence_seconds: 900,
    last_attempt_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    last_success_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    last_empty_at: new Date().toISOString(),
    last_outcome: "empty",
    last_http_status: 200,
    consecutive_failures: 0,
    last_error_code: null,
    last_counts: {},
    updated_at: new Date().toISOString(),
  }, emptyQueue("followups"), new Date(), true);
  assert.equal(idle.state, "idle", "healthy idle workers are not stalled");

  const disabled = evaluateWorkflowHealth("followups", undefined, emptyQueue("followups"), new Date(), false);
  assert.equal(disabled.state, "disabled");

  const database = `native_monitoring_${randomUUID().replaceAll("-", "")}`;
  const admin = new Client({ connectionString: url });
  const local = new URL(url!);
  local.pathname = `/${database}`;
  const db = new Client({ connectionString: local.href });
  const workerA = new Client({ connectionString: local.href });
  const workerB = new Client({ connectionString: local.href });
  await admin.connect();
  await admin.query(`create database ${database}`);

  const teamA = randomUUID();
  const teamB = randomUUID();
  const orgA = randomUUID();
  const orgB = randomUUID();

  const sink = await listenSink();
  try {
    await db.connect();
    await db.query(await readFile("scripts/sql/native_delivery_test_schema.sql", "utf8"));
    await db.query(await readFile("scripts/sql/native_monitoring_test_schema.sql", "utf8"));
    for (const migration of [
      "20260713170000_gmail_backfill_jobs",
      "20261126053400_followup_worker_leases",
      "20261201040000_people_scheduler_claims",
      "20261201040100_daily_report_scheduler",
      "20261201040200_workflow_scheduler_dispatch",
      "20261201040300_scoped_inbound_events",
      "20261201040400_native_inbound_pipeline",
      "20261201040500_gmail_sync_resume",
      "20261201040600_native_intake_schedulers",
      "20261201040700_native_mailbox_imports",
      "20261201040800_native_outbound_queue",
      "20261201040900_social_publication_jobs",
      "20261201041000_native_delivery_schedulers",
      "20261201041100_social_provider_publication",
      "20261201041200_post_creative_requests",
      "20261201041300_archive_historical_email",
      "20261231180000_native_workflow_monitoring",
      "20261231190000_harden_workflow_monitoring",
    ]) {
      await db.query(await readFile(`supabase/migrations/${migration}.sql`, "utf8"));
    }
    await db.query("grant select on public.gmail_backfill_jobs to service_role");
    await workerA.connect();
    await workerB.connect();
    await workerA.query("set role service_role");
    await workerB.query("set role service_role");

    await db.query("insert into organizations (id) values ($1), ($2)", [orgA, orgB]);
    await db.query("insert into teams (id, organization_id) values ($1,$2), ($3,$4)", [teamA, orgA, teamB, orgB]);

    const monitoring = createPgMonitoringDb(sqlClient(workerA));
    process.env.NATIVE_MONITORING_ALERT_WEBHOOK_URL = sink.url;
    process.env.NATIVE_MONITORING_HEARTBEAT_URL = sink.heartbeatUrl;
    resetMemoryAlertSink();
    const memory = memoryAlertSink();

    await monitoring.recordRun({
      workflow_key: "followups",
      outcome: "success",
      useful: true,
      http_status: 200,
      duration_ms: 12,
      error_code: null,
      counts: { processed: 1 },
      enabled: true,
      cadence_seconds: 900,
    });
    const successHealth = evaluateAll(await monitoring.listHeartbeats(), await monitoring.queueSnapshots(null), new Date())
      .find((row) => row.workflow_key === "followups");
    assert.equal(successHealth?.last_outcome, "success");

    await db.query(
      `insert into followups (team_id, status, scheduled_for) values ($1, 'pending', now() - interval '2 hours')`,
      [teamA],
    );
    await db.query(
      `update native_workflow_heartbeats set last_attempt_at = now() - interval '2 hours' where workflow_key = 'followups'`,
    );
    const missed = collectAlertConditions(
      evaluateAll(await monitoring.listHeartbeats(), await monitoring.queueSnapshots(null), new Date()),
      new Date(),
      true,
    );
    assert.ok(missed.some((item) => item.alert_type === "missed_heartbeat" && item.workflow_key === "followups"));

    await db.query(
      `insert into followups (team_id, status, scheduled_for, claim_expires_at)
       values ($1, 'processing', now() - interval '20 minutes', now() - interval '1 minute')`,
      [teamA],
    );
    const stalledQueues = await monitoring.queueSnapshots(teamA);
    assert.ok((stalledQueues.find((row) => row.workflow_key === "followups")?.expired_leases ?? 0) >= 1);
    const stalledHealth = evaluateWorkflowHealth(
      "followups",
      (await monitoring.listHeartbeats()).find((row) => row.workflow_key === "followups"),
      stalledQueues.find((row) => row.workflow_key === "followups"),
      new Date(),
      true,
    );
    assert.equal(stalledHealth.state, "stalled");

    await monitoring.recordRun({
      workflow_key: "people-matching",
      outcome: "failed",
      useful: false,
      http_status: 502,
      duration_ms: 8,
      error_code: "worker_failed",
      counts: { failed: 1 },
      enabled: true,
      cadence_seconds: 900,
    });
    await monitoring.recordRun({
      workflow_key: "people-matching",
      outcome: "failed",
      useful: false,
      http_status: 502,
      duration_ms: 8,
      error_code: "worker_failed",
      counts: { failed: 1 },
      enabled: true,
      cadence_seconds: 900,
    });
    await monitoring.recordRun({
      workflow_key: "people-matching",
      outcome: "failed",
      useful: false,
      http_status: 502,
      duration_ms: 8,
      error_code: "worker_failed",
      counts: { failed: 1 },
      enabled: true,
      cadence_seconds: 900,
    });
    const repeated = collectAlertConditions(
      evaluateAll(await monitoring.listHeartbeats(), await monitoring.queueSnapshots(null), new Date()),
      new Date(),
      true,
    );
    assert.ok(repeated.some((item) => item.alert_type === "repeated_failures" && item.workflow_key === "people-matching"));

    await db.query(
      `insert into outbound_jobs (team_id, status, approved_revision, attempts)
       values ($1, 'needs_review', $2, 1), ($3, 'needs_review', $4, 1)`,
      [teamA, randomUUID(), teamB, randomUUID()],
    );
    const reviewA = await monitoring.reviewItems(teamA, 25);
    const reviewB = await monitoring.reviewItems(teamB, 25);
    assert.equal(reviewA.length, 1);
    assert.equal(reviewB.length, 1);
    assert.notEqual(reviewA[0]?.job_id, reviewB[0]?.job_id);
    const snapA = await buildTenantSnapshot(monitoring, teamA);
    assert.equal(snapA.review_items.length, 1);
    assert.ok(!JSON.stringify(snapA).includes(teamB));

    await db.query(
      `insert into background_jobs (team_id, kind, status, attempts) values ($1, 'people.match', 'failed', 8)`,
      [teamA],
    );
    const exhausted = (await monitoring.queueSnapshots(teamA)).find((row) => row.workflow_key === "people-matching");
    assert.equal(exhausted?.exhausted, 1);

    await db.query(
      `insert into scoped_inbound_events (team_id, channel, receiving_account_id, provider_event_id, raw_payload, status, available_at, received_at)
       values ($1, 'gmail', 'fixture', 'event', '{}', 'received', now() - interval '3 hours', now() - interval '3 hours')`,
      [teamA],
    );
    const backlog = (await monitoring.queueSnapshots(teamA)).find((row) => row.workflow_key === "native-inbound");
    assert.ok((backlog?.backlog_age_seconds ?? 0) > 30 * 60);

    const first = await runNativeMonitoring(monitoring, {
      sink: memory,
      pingHeartbeat: async () => true,
    });
    assert.equal(first.success, true);
    const evaluatorRuns = async () => (await db.query(
      "select outcome from native_workflow_runs where workflow_key = 'native-monitoring' order by attempted_at",
    )).rows.map(row => row.outcome);
    assert.deepEqual(await evaluatorRuns(), ["success"], "exactly one result per tick");
    let pinged = false;
    await assert.rejects(() => runNativeMonitoring({
      ...monitoring, cleanup: async () => { throw new Error("cleanup failure"); },
    }, { sink: memory, pingHeartbeat: async () => { pinged = true; return true; } }), /cleanup failure/);
    assert.equal(pinged, false, "never ping before cleanup completes");
    assert.deepEqual(await evaluatorRuns(), ["success", "failed"]);
    const tenantB = await buildTenantSnapshot(monitoring, teamB);
    assert.equal(tenantB.firing_alerts.length, 0, "global follow-up and People failures stay private");
    assert.ok(tenantB.workflows.every(w => !w.last_attempt_at && !w.last_success_at && !w.consecutive_failures));
    assert.ok(!tenantB.workflows.some(w => w.workflow_key === "native-monitoring"));
    assert.ok(memory.notifications.some((item) => item.kind === "alert"), "one actionable alert reaches the test sink");
    const alertCount = memory.notifications.filter((item) => item.kind === "alert").length;

    const duplicate = await runNativeMonitoring(monitoring, {
      sink: memory,
      pingHeartbeat: async () => true,
    });
    assert.equal(duplicate.success, true);
    assert.equal(
      memory.notifications.filter((item) => item.kind === "alert").length,
      alertCount,
      "duplicate alerts are suppressed during cooldown",
    );

    await db.query("delete from followups");
    await db.query("delete from outbound_jobs");
    await db.query("delete from background_jobs");
    await db.query("delete from scoped_inbound_events");
    await monitoring.recordRun({
      workflow_key: "followups",
      outcome: "empty",
      useful: false,
      http_status: 200,
      duration_ms: 5,
      error_code: null,
      counts: {},
      enabled: true,
      cadence_seconds: 900,
    });
    assert.equal((await monitoring.listHeartbeats()).find(h => h.workflow_key === "followups")?.last_success_at,
      successHealth?.last_success_at, "idle ticks cannot overwrite a real completion");
    const recovered = await runNativeMonitoring(monitoring, {
      sink: memory,
      pingHeartbeat: async () => true,
    });
    assert.ok(recovered.recovered >= 1, "recovery is reported after the incident clears");
    assert.ok(memory.notifications.some((item) => item.kind === "recovery"));

    const heartbeatFailed = await runNativeMonitoring(monitoring, {
      sink: memory,
      pingHeartbeat: async () => false,
    });
    assert.equal(heartbeatFailed.external_heartbeat_ok, false);
    assert.ok((await monitoring.listAlerts()).some((alert) => alert.alert_type === "external_heartbeat" && alert.status === "firing"));

    const pingOk = await pingExternalHeartbeat(sink.heartbeatUrl);
    assert.equal(pingOk, true);
    const pingFail = await pingExternalHeartbeat("http://127.0.0.1:1/missing");
    assert.equal(pingFail, false);

    await db.query(
      `insert into native_workflow_runs (workflow_key, outcome, useful, attempted_at, finished_at)
       values ('followups', 'success', true, now() - interval '20 days', now() - interval '20 days')`,
    );
    await db.query(
      `insert into native_workflow_alerts
        (fingerprint, workflow_key, alert_type, status, severity, summary, resolved_at)
       values ('old:followups:platform', 'followups', 'missed_heartbeat', 'resolved', 'warning', 'old', now() - interval '40 days')`,
    );
    const cleaned = await monitoring.cleanup();
    assert.ok(cleaned.runs_deleted >= 1);
    assert.ok(cleaned.alerts_deleted >= 1);

    await Promise.all([
      createPgMonitoringDb(sqlClient(workerA)).recordRun({
        workflow_key: "native-gmail",
        outcome: "empty",
        useful: false,
        http_status: 200,
        duration_ms: 3,
        error_code: null,
        counts: {},
        enabled: true,
        cadence_seconds: 600,
      }),
      createPgMonitoringDb(sqlClient(workerB)).recordRun({
        workflow_key: "native-gmail",
        outcome: "success",
        useful: true,
        http_status: 200,
        duration_ms: 4,
        error_code: null,
        counts: { recorded: 1 },
        enabled: true,
        cadence_seconds: 600,
      }),
    ]);
    const gmailHeartbeat = (await monitoring.listHeartbeats()).find((row) => row.workflow_key === "native-gmail");
    assert.ok(gmailHeartbeat?.last_attempt_at);

    // Compare the monitoring view with the scheduler's real eligibility rules.
    const workspace = randomUUID();
    await db.query("insert into workspaces(id,team_id) values ($1,$2)", [workspace,teamA]);
    await db.query(`insert into gmail_credentials(id,team_id,workspace_id,credential_type,status,email_address,updated_at)
      values (gen_random_uuid(),$1,$2,'oauth','connected','test@example.test',now()-interval '2 hours')`, [teamA,workspace]);
    await db.query(`insert into gmail_backfill_jobs(team_id,workspace_id,after_date,available_at)
      values ($1,$2,now()-interval '90 days',now()-interval '2 hours')`, [teamA,workspace]);
    await db.query("insert into business_profiles(team_id,created_at) values ($1,now()-interval '7 days')", [teamA]);
    await db.query("insert into followups(team_id,status,scheduled_for) values ($1,'pending',now())", [teamA]);
    const queues = await monitoring.queueSnapshots(teamA);
    const queue = (key: QueueSnapshot["workflow_key"]) => queues.find(q => q.workflow_key === key)!;
    assert.equal(queue("gmail-import").pending, 1, "include imports before first claim");
    assert.equal(queue("native-gmail").pending, 1, "include connected mailboxes before first sync");
    assert.equal(queue("daily-report").pending, 3, "missing reports are due before their first claim");
    for (const key of ["gmail-import", "daily-report"] as const) {
      assert.equal(evaluateWorkflowHealth(key, undefined, queue(key), new Date(), true).state, "missing_schedule");
    }
    for (const heartbeat of [undefined, (await monitoring.listHeartbeats()).find(h => h.workflow_key === "followups")]) {
      const fresh = evaluateWorkflowHealth("followups", heartbeat && {
        ...heartbeat, last_attempt_at: new Date(0).toISOString(),
      }, queue("followups"), new Date(), true);
      assert.equal(fresh.state, "pending");
      assert.deepEqual(collectAlertConditions([fresh], new Date(), null), []);
    }
    await db.query(`insert into daily_reports(team_id,report_date)
      select team_id,report_date from pending_daily_reports(((now() at time zone 'Asia/Colombo') - interval '8 hours')::date)`);
    assert.equal((await monitoring.queueSnapshots(teamA)).find(q => q.workflow_key === "daily-report")?.pending, 0);
    await db.query("update gmail_credentials set sync_enabled=false");
    assert.equal((await monitoring.queueSnapshots(teamA)).find(q => q.workflow_key === "native-gmail")?.pending, 0);

    await db.query("delete from native_workflow_alerts");
    await db.query("update native_monitoring_state set notifications_hour_count=0");
    process.env.NATIVE_OUTBOUND_QUEUE = "true";
    process.env.NATIVE_OUTBOUND_DELIVERY = "true";
    process.env.NATIVE_OUTBOUND_SCHEDULER_TOKEN = "fixture";
    await db.query(`insert into outbound_jobs(team_id,status,approved_revision)
      values ($1,'needs_review',gen_random_uuid())`, [teamB]);
    await db.query("insert into ai_usage(team_id,input_tokens) select $1,1 from generate_series(1,1001)", [teamB]);
    const alert = collectAlertConditions(evaluateAll([], await monitoring.queueSnapshots(null), new Date()), new Date(), null)
      .filter(c => c.alert_type === "unknown_outcome");
    assert.equal(alert.length, 1);
    const second = createPgMonitoringDb(sqlClient(workerB));
    const clock = new Date();
    const concurrent = await Promise.all([monitoring, second].map(client =>
      reconcileAlerts(client, alert, memory, clock)));
    assert.equal(concurrent[0].notified + concurrent[1].notified, 1, "reserve each notification once");
    const unrelated = await buildTenantSnapshot(monitoring, teamA);
    assert.equal(unrelated.review_items.length, 0);
    assert.ok(!unrelated.firing_alerts.some(a => a.alert_type === "unknown_outcome"));
    assert.equal(unrelated.ai_usage.calls, 0);
    const affected = await buildTenantSnapshot(monitoring, teamB);
    assert.equal(affected.ai_usage.calls, 1001);
    assert.equal(affected.firing_alerts.filter(a => a.alert_type === "unknown_outcome").length, 1);
    assert.equal((await reconcileAlerts(monitoring, [], { send: async () => false }, clock)).failed, 1);
    assert.equal((await reconcileAlerts(monitoring, [], { send: async () => { throw new Error("timeout"); } }, clock)).failed, 1);
    assert.equal((await reconcileAlerts(monitoring, [], memory, clock)).recovered, 1);
    assert.equal((await reconcileAlerts(monitoring, [], memory, clock)).recovered, 0);
    await db.query("update native_monitoring_state set notifications_hour_count=19");
    assert.equal((await reconcileAlerts(monitoring, alert, memory, clock)).notified, 1);
    assert.equal((await reconcileAlerts(monitoring, [], memory, clock)).recovered, 0, "honor hourly limit");
    assert.equal((await reconcileAlerts(monitoring, [], memory, new Date(clock.getTime()+3601000))).recovered, 1);
    const later = new Date(clock.getTime() + 7200000);
    const staleToken = randomUUID();
    assert.equal((await monitoring.claimAlerts(alert, false, staleToken, later.toISOString())).length, 1);
    assert.equal((await reconcileAlerts(second, alert, memory, later)).notified, 0, "respect an in-flight lease");
    await db.query("update native_workflow_alerts set notification_until=now()-interval '1 second' where notification_token=$1", [staleToken]);
    await monitoring.finishAlerts(staleToken, [alert[0].fingerprint], later.toISOString());
    const httpSink = webhookAlertSink(sink.url);
    assert.equal((await reconcileAlerts(second, alert, httpSink, later)).notified, 1, "reclaim an expired lease");
    assert.equal((await reconcileAlerts(second, [], httpSink, later)).recovered, 1);
    assert.deepEqual(sink.received.map(item => (item as { kind: string }).kind), ["alert", "recovery"]);
    const socialId = randomUUID();
    await db.query(`insert into social_posts(id,organization_id,status,approval_status,scheduled_at)
      values ($1,$2,'scheduled','approved',now()-interval '1 hour')`, [socialId,orgB]);
    assert.equal((await monitoring.queueSnapshots(teamB)).find(q => q.workflow_key === "social-publication")?.pending, 1);
    await db.query("insert into teams(id,organization_id) values ($1,$2)", [randomUUID(),orgB]);
    assert.equal((await monitoring.queueSnapshots(teamB)).find(q => q.workflow_key === "social-publication")?.pending, 0,
      "shared organization activity cannot be attributed to one team");
    assert.equal((await monitoring.queueSnapshots(null)).find(q => q.workflow_key === "social-publication")?.pending, 1);
    await db.query("set role authenticated");
    await assert.rejects(() => db.query("select public.claim_monitoring_alerts('[]',false,null,now())"));
    await assert.rejects(() => db.query("select public.finish_monitoring_alerts(null,'{}',now())"));
    await assert.rejects(() => db.query("select public.native_monitoring_ai_usage(null)"));
    await assert.rejects(() => db.query("select * from public.native_workflow_heartbeats"));
    await assert.rejects(() => db.query("select public.native_monitoring_queue_snapshots(null)"));
    await db.query("reset role");

    const failingDb = createPgMonitoringDb({
      async query() {
        throw new Error("simulated monitoring outage");
      },
    });
    await assert.rejects(() => runNativeMonitoring(failingDb, { sink: memory, pingHeartbeat: async () => true }));

    console.log("native_monitoring.test.ts: all checks passed");
  } finally {
    await sink.close();
    await workerA.end().catch(() => undefined);
    await workerB.end().catch(() => undefined);
    await db.end().catch(() => undefined);
    await admin.query(`drop database if exists ${database}`);
    await admin.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
