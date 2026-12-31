# NexusOS cutover and rollback rehearsal

Task 21 tests the switch from n8n on disposable data before production handover. Start with the local checks, then run the same revision in an isolated hosted environment for a full 24-hour cycle. The hosted rehearsal has a zero additional cost budget.

## Local setup

Use Node.js 24, PostgreSQL 17 and a fresh local Supabase stack in a separate work directory with unique ports. Start it with an empty migration directory. Keep the test API and database loopback-only. Use only synthetic teams, mailboxes and provider credentials.

From the repository, install the pinned dependencies with `npm ci`. Use the database URL and service role key from the new stack's local status output. Keep the key out of the logs.

```sh
export SEND_E2E_DATABASE_URL='postgresql://postgres:LOCAL_PASSWORD@127.0.0.1:LOCAL_DB_PORT/postgres'
export SEND_E2E_SUPABASE_URL='http://127.0.0.1:LOCAL_API_PORT'
export SEND_E2E_SERVICE_ROLE_KEY='LOCAL_SERVICE_ROLE_KEY'
export SEND_E2E_DATABASE_MARKER="$(node scripts/prepare_send_e2e.mjs)"
npm run test:send-e2e
```

The setup script adds the delivery fixture schema, actual conversation scope triggers and the real native worker and monitoring migrations. Its marker is visible only to the service role. The send test checks the loopback URL, marker and empty teams table before creating records. It uses the real Supabase API and directly invokes the outbound scheduler handler. It blocks HTTP calls outside the fixture origin, uses the Gmail sandbox transport and removes only the records it created. Dispose of the local stack after collecting results.

Point `NATIVE_DELIVERY_TEST_DATABASE_URL`, `NATIVE_SOCIAL_TEST_DATABASE_URL`, `FOLLOWUP_TEST_DATABASE_URL` and `MONITORING_TEST_DATABASE_URL` at a disposable localhost PostgreSQL admin endpoint. These suites create separate test databases.

```sh
export CHANNEL_SENDER_TRANSPORT=sandbox
npm run test:native
npm run test:gate
npm run test:social-post-route
```

Run the launch gate in a disposable copy. It regenerates legacy workflow exports and includes a production build.

## Ownership and rollback record

Before switching a staging workflow, record the previous and new owner, affected team or account, switch time, pending job IDs and expected saved result. Use a simulated previous owner with n8n traffic blocked. Verify scheduler dispatch, the app response and the database result for each active path.

| Workflow | Previous owner | Native owner and evidence | Rollback |
|---|---|---|---|
| Follow-ups | WF4 | `nexus-followups-drain`. Verify one new draft and one settled follow-up. | Pause the timer and let claims settle. Check existing drafts before restoring the previous timer. |
| People matching and daily reports | WF9 and WF5 | `nexus-people-matching` and `nexus-daily-report`. Verify a completed matching job and a single report per team and date. | Pause the affected timer. Resolve in-flight requests and retain completed results. |
| Gmail, IMAP and Meta intake | WF0a, WF0d, WF0f, verified mailbox triggers | Native Gmail, mailbox and inbound recovery. Match the receiving account and provider ID. Verify the scoped event, conversation and applicable lead and draft. | Pause the affected intake and recovery timers. Let stage leases settle. Reconcile the two ledgers by receiving account before restoring the previous owner. Leave native events and held intents intact. |
| Gmail history | WF0e | `nexus-gmail-import`. Check the saved page checkpoint and terminal historical rows. Verify that historical mail skips AI, drafting and outbound delivery. | Pause imports. Reconcile account and cursor overlap. Keep native-owned imports with the native worker. |
| Reply delivery | Approval Trigger and WF0g | Native queue and `nexus-native-outbound`. Verify a repeated approval reuses one job, the draft reaches sent and the conversation reaches replied. | Pause dispatch and reconcile outstanding attempts. Retain queued native work and review items. Resume previous ownership for new work after confirming the cutoff. |
| Social | WF8b and WF8d | `nexus-social-publication`. Verify each enabled destination and confirm completed destinations are skipped on a partial retry. | Pause publication and settle leases. Review each destination and provider result before restoring previous triggers. |
| Creative and monitoring | Legacy creative workflows and workflow error alert | Run chat and the composer with fixture responses. Verify an alert, recovery and independent heartbeat. | Pause the monitoring timer if needed. Preserve existing runs and alert evidence. |

In the rollback drill, stop a worker with queued work and with a claimed job before dispatch. Resume it and verify the checkpoint allows one delivery. Separately simulate acceptance at the provider with a lost acknowledgment. After the lease expires, confirm the original job stays in review and the previous sender can process new work without taking native jobs. Use positive fixture provider evidence to settle the original attempt. Keep production and n8n settings unchanged.

## Hosted staging and the 24-hour cycle

1. Reuse an isolated app and database if available. Otherwise create a free pair only after checking account eligibility, usage limits and additional charges. Verify the app and database mapping and use dedicated Vault and scheduler credentials. Keep production credentials, real recipient accounts and n8n configuration out of staging. Block outbound calls except to staging fixtures and the staging heartbeat destination.
2. Deploy the tested revision. Apply the native migrations in order to a verified baseline, including the two monitoring migrations. A fresh project needs a reproducible baseline before applying the native migrations. Check Vault, Cron, `pg_net`, host time limits and a real scheduler call. Reject legacy scheduler credentials and verify staging config has no route to production.
3. Enable the staging monitoring timer first. Test initial due work and idle ticks for every enabled schedule, using the corresponding activation scripts. Record UTC start and end times and review each job's dispatch and saved result.
4. Observe one full 24-hour cycle covering 08:00 Asia/Colombo. Verify the eligible test team receives one saved daily report and subsequent idle ticks skip its worker. Rehearse an interruption and confirm the independent checker detects missed pings. Verify delivery of an alert and recovery at the test destination. Compare queue depth, oldest waiting work, retry and failure counts, duplicate effects, host invocations, database usage and AI usage before and after.
5. Pause rehearsal timers and restore any prior staging settings. Remove temporary staging fixtures and credentials created for the run. Preserve redacted records of job IDs, timing, counts and conclusions.

Use the [monitoring rollout guide](NATIVE-MONITORING-ROLLOUT.md) and the workflow runbooks in this directory for scheduler names, Vault settings and pause commands. Task 21 passes hosted verification only with a full cycle, a successful rollback, explained outcomes for all pending jobs and zero added cost. If access, isolation, cost or a scheduled result remains unverified, report the exact gap before production review.

## Verification record · December 31, 2026

Local checks ran on Node.js 24 and PostgreSQL 17, from `development` at `f18893c` plus the uncommitted Task 20 fixes and this Task 21 change.

| Check | Result | Evidence |
|---|---|---|
| Dependency install, launch gate and production build | Passed | `npm ci` and `npm run test:gate` exited successfully in the disposable copy. |
| Native and social route regressions | Passed | `npm run test:native` and `npm run test:social-post-route` exited successfully. These cover the mailbox, inbound, scheduler and publishing paths with fixtures. |
| Send rehearsal and rollback | Passed | Eight checks. Test targets without configuration, with a remote URL or with the wrong marker failed before application writes. One queued approval, one simulated delivery after restart, an idle tick, an uncertain delivery held for review, and a queued native job recovered after rollback. No external HTTP call passed the test's guard. Cleanup left zero fixture teams, profiles, drafts, outbound jobs or outbound snapshots. The disposable stack was stopped. |
| Repository-wide TypeScript check | Existing failures | 46 errors in previously failing test files. The launch gate passed. |
| Clean hosted database bootstrap | Blocked | The full historical directory rejected duplicate versions `0002` and `0005`. In a temporary copy with those files grouped, the organization foundation migration then required a missing `public.team_members` table. The local rehearsal used the documented fixture baseline and real worker migrations. Validate the hosted baseline separately. |
| Hosted isolation, scheduling and observation | Unverified | Vercel required sign-in and the connected Supabase account did not expose a NexusOS staging project. There is no verified isolated pair with zero incremental cost. The 24-hour clock has not started. |

Local confidence comes from fixture and API tests. The hosted environment, its full schedule, live provider permissions and 24-hour cost remain unverified. Production handover and n8n cancellation stay outside this rehearsal.
