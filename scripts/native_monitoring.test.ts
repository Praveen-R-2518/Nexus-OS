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
import { runNativeMonitoring } from "../lib/monitoring/engine";
import { buildTenantSnapshot } from "../lib/monitoring/snapshot";
import { memoryAlertSink, resetMemoryAlertSink, pingExternalHeartbeat } from "../lib/monitoring/sink";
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
  return {
    async query(text, params = []) {
      const result = await db.query(text, params);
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

  try {
    await db.connect();
    await db.query(await readFile("scripts/sql/native_monitoring_test_schema.sql", "utf8"));
    await db.query(await readFile("supabase/migrations/20261231180000_native_workflow_monitoring.sql", "utf8"));
    await workerA.connect();
    await workerB.connect();

    await db.query("insert into organizations (id) values ($1), ($2)", [orgA, orgB]);
    await db.query("insert into teams (id, organization_id) values ($1,$2), ($3,$4)", [teamA, orgA, teamB, orgB]);

    const monitoring = createPgMonitoringDb(sqlClient(db));
    const sink = await listenSink();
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
      `insert into scoped_inbound_events (team_id, status, available_at, received_at)
       values ($1, 'received', now() - interval '3 hours', now() - interval '3 hours')`,
      [teamA],
    );
    const backlog = (await monitoring.queueSnapshots(teamA)).find((row) => row.workflow_key === "native-inbound");
    assert.ok((backlog?.backlog_age_seconds ?? 0) > 30 * 60);

    const first = await runNativeMonitoring(monitoring, {
      sink: memory,
      pingHeartbeat: async () => true,
    });
    assert.equal(first.success, true);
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

    await db.query("set role authenticated");
    await assert.rejects(() => db.query("select * from public.native_workflow_heartbeats"));
    await assert.rejects(() => db.query("select public.native_monitoring_queue_snapshots(null)"));
    await db.query("reset role");

    const failingDb = createPgMonitoringDb({
      async query() {
        throw new Error("simulated monitoring outage");
      },
    });
    await assert.rejects(() => runNativeMonitoring(failingDb, { sink: memory, pingHeartbeat: async () => true }));

    await sink.close();
    console.log("native_monitoring.test.ts: all checks passed");
  } finally {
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
