# Graph Report - Nexus-OS  (2026-12-01)

## Corpus Check
- 659 files · ~603,026 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 10 file(s) not represented in the graph (top: .mdc 3, .woff 2, .log 1)

## Summary
- 4667 nodes · 11571 edges · 243 communities (211 shown, 32 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 196 edges (avg confidence: 0.87)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `2eb000b8`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- match-worker.ts
- email-follow-up.ts
- scripts
- tenant_intake_mapping.test.mjs
- multi_channel_normalizer.js
- Reply Generation Prompt (GPT-4o)
- candidates.ts
- csv/index.ts
- social/helpers.ts
- compilerOptions
- autopilot_send.test.ts
- PipelineFlow.tsx
- people-propose.ts
- fetchers.ts
- build_n8n_workflow_exports.js
- cn
- 12. Partitions (copy-paste prompts)
- settings/route.ts
- candidate-jobs.ts
- callback/handler.ts
- employee-csv.ts
- system-prompt.ts
- ChartBlock.tsx
- gmail-backfill/route.ts
- draft-email.ts
- score.ts
- writeAuditEvent
- imap.ts
- requireSchedulerToken
- components.json
- useTenantScope
- supabase_auth_email_config.js
- JobForm.tsx
- ai.ts
- dashboardData.ts
- local-dev-signup/route.ts
- people-explain.ts
- chat/openai.ts
- chat_analyst.test.ts
- AnimatedHeading
- react
- people_employees_api.test.ts
- dependencies
- data.ts
- workflow_2_classification.js
- workflow_3_agent.js
- people_email_api.test.ts
- workflow_4_buy_back_report.js
- Revenue Growth Motif
- inbound-events.ts
- inbound_events_idempotency.test.ts
- PricingSection.tsx
- report/page.tsx
- invites.ts
- analyst-context.ts
- Nexus OS — Operating Layer & People Intelligence
- ref_node_fs
- people-tools.ts
- content.ts
- worker.ts
- useRealtimeData.ts
- followups_drain.test.ts
- signup/page.tsx
- csv/parse.ts
- member4_classification_tests.js
- test-buy-back-report.mjs
- StepAccount.tsx
- server-only
- graphify in Nexus OS (and any repo)
- utils.ts
- middleware.ts
- next
- ref_fs
- route-lane.ts
- extends
- ensure-graphify.sh
- CandidatesList.tsx
- people_from_source.test.ts
- conversations-query.ts
- graphify.sh
- email-transport.ts
- Buy-Back Report Prompt
- meta/callback/route.ts
- sol-migration/README.md
- plan.ts
- meta_routing.test.ts
- Milestones
- seed_demo_inbox.ts
- login/page.tsx
- New Gmail Implementation
- devDependencies
- send_reply.test.ts
- next.config.mjs
- Channel Sender — Approval-to-Send Contract
- Tenant model unification ADR
- people_employees_csv.test.ts
- daily-buyback.ts
- Nexus OS — Revenue Command Center
- Navy Blue + Green Accent Palette
- channel-sender.ts
- gmail_sync.test.ts
- n8n environment variables
- postcss.config.mjs
- Configuration
- meta_send.test.ts
- chat_people_tools.test.ts
- CaptionSection.tsx
- chat_proposed_actions.test.ts
- publish/route.ts
- Build checklist
- people_match_worker.test.ts
- email-drafts.ts
- daily_report_route.test.ts
- jobs.ts
- meta/send.ts
- 2. Verdict on the incoming 12-phase plan
- people_schema.test.ts
- approval-policy.ts
- fail
- timeseries.ts
- InviteManager
- 5. People domain model (minimal, extensible)
- people_n8n_drain.test.ts
- employees.ts
- api-security.ts
- people_candidates_csv.test.ts
- chat_prompt_injection.test.ts
- Test Results — Classification Prompt v1
- Getting Started
- Usage
- Development Guide
- CreateWithAiPath.tsx
- Features
- BrandAssetPicker.tsx
- api/conversations/route.ts
- social_oauth_state.test.ts
- createSupabaseBrowserClient
- Meta outbound groundwork (WhatsApp / Messenger / Instagram)
- err
- wf2_tenant_contract.test.ts
- Meta Unified Inbox
- Migration notes — drift sync (Task 3.1, Member 3)
- meta/helpers.ts
- EmployeeCsvImport
- persistPending
- stepDiagrams.tsx
- meta_window.test.ts
- csv_engine.test.ts
- meta/connect/route.ts
- Classification Prompt v1 Test Results (5/5 PASS)
- mailbox/credentials.ts
- inbound_replay.test.ts
- background-jobs.ts
- Gmail Add-on / Metadata-First Flow
- n8n Validation Warning Impact Classification
- Meta Webhook (/api/meta/webhook)
- Tenant Route Resolution Order
- Chat Agent v1 (Structured-Data, Read-Only)
- Core Pipeline (Deterministic Functions + Approval Gate)
- Edge Tenant Resolution
- 60-90 Day Historical Backfill on Connect
- Durable inbound_events Ledger + Idempotency
- Knowledge Layer (pgvector embeddings) — Deferred
- Five-Stage Pipeline (Intake to Sync)
- Founder Approval Queue
- Gmail IMAP Integration
- Multi-Tenant Architecture (teams/workspaces)
- Zero-Cost Noise Filter
- Nexus OS Revenue Command Center
- WF0a Gmail Intake Workflow
- WF3 Reply Agent Workflow
- people_jobs_api.test.ts
- WF4 follow-up scheduler
- CaptionSection
- actions/[id]/route.ts
- AppShell.tsx
- tenant_routing_e2e.test.ts
- Composer.tsx
- pdf-parse.d.ts
- candidate-csv.ts
- workflow_logs_route.test.ts
- ReviewSubmit
- CandidateDetail
- migration_order.test.mjs
- match_embeddings_route.test.ts
- types/index.ts
- people_email_schema.test.ts
- n8n-job-tokens.ts
- gmail_backfill.test.ts
- embed.ts
- Nexus OS — Launch-Readiness Report (2026-07-15)
- 00 · Establish the baseline
- CandidateCsvImport.tsx
- 01 · Integrate and verify the existing follow-up worker
- rate_limit_durable.test.ts
- ref_node_module
- Manual actions — what the founder/operator must do by hand
- 02 · Move the People matching timer
- leads/route.ts
- 03 · Move the daily report timer
- 04 · Fix inbound message identity and durable claims
- 05 · Port conversation intake
- 06 · Port classification and lead routing
- posts/types.ts
- 07 · Port reply drafting and rescue decisions
- 08 · Replace inbound replay and Meta dispatch
- 09 · Make Gmail sync resumable
- package.json
- e2e_live_hop.ts
- sync.ts
- clean_n8n_export.js
- store.ts
- provider.ts
- webhook/route.ts
- people_candidates_api.test.ts
- 10 · Move historical Gmail import
- test-imap/route.ts
- meta/status/route.ts
- 11 · Move generic mailbox sync and retire duplicate intake triggers
- 12 · Make approval and outbound enqueue atomic
- 13 · Make outbound delivery recoverable
- 14 · Create durable social publication jobs
- approval_route.test.ts
- Launch activation runbook
- route_reference.test.mjs
- 15 · Port Facebook publishing
- 16 · Port Instagram publishing
- 17 · Port X publishing
- 18 · Port LinkedIn publishing
- 20 · Make failed and missing runs visible
- prepare_n8n_deploy_payload.mjs
- 21 · Rehearse cutover and rollback
- 22 · Remove n8n from the project
- backfill-jobs.ts
- meta/credentials.ts
- publication-jobs.ts
- Native intake rollout
- uuid
- rateLimit

## God Nodes (most connected - your core abstractions)
1. `rateLimit()` - 143 edges
2. `cn()` - 143 edges
3. `next` - 141 edges
4. `readJsonObjectWithLimit()` - 113 edges
5. `requireApiTenantContext()` - 103 edges
6. `react` - 97 edges
7. `createServerClient()` - 95 edges
8. `jsonError()` - 93 edges
9. `scripts` - 86 edges
10. `Spinner()` - 75 edges

## Surprising Connections (you probably didn't know these)
- `D4 — AI explanation` --references--> `recordAiUsage()`  [INFERRED]
  docs/NEXUS_OPERATING_LAYER_PLAN.md → lib/ai/provider.ts
- `L1 — Production hardening audit` --references--> `recordAiUsage()`  [INFERRED]
  docs/NEXUS_OPERATING_LAYER_PLAN.md → lib/ai/provider.ts
- `Reject or defer (do not implement in this program)` --references--> `recordAiUsage()`  [INFERRED]
  docs/NEXUS_OPERATING_LAYER_PLAN.md → lib/ai/provider.ts
- `16. Locked decisions (do not re-ask)` --references--> `requireApiTenantContext()`  [INFERRED]
  docs/NEXUS_OPERATING_LAYER_PLAN.md → lib/api-security.ts
- `What's already right` --references--> `requireApiTenantContext()`  [INFERRED]
  docs/security_audit_and_review_2026-07-15.md → lib/api-security.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Nexus OS Core Message Pipeline (Intake → Approval)** — readme_wf0a_gmail_intake, readme_noise_filter, readme_wf2_ai_classification, readme_wf3_reply_agent, readme_founder_approval_queue [EXTRACTED 1.00]
- **Gmail Integration Lifecycle (OAuth/IMAP → Testing → Add-on Pivot)** — readme_gmail_imap_integration, docs_gmail_integration_test_results_gmail_integration_test_results, docs_gmail_validation_warnings_classification_warning_impact_classification, docs_gmail_new_implementation_gmail_addon_flow [INFERRED 0.85]

## Communities (243 total, 32 thin omitted)

### Community 0 - "match-worker.ts"
Cohesion: 0.12
Nodes (35): jobOwnerFilter(), refreshLock(), requeueExplainContinuation(), setProgress(), embedApplicationSummaries(), buildAiExplanationErrorPatch(), buildAiExplanationPatch(), hasValidMatchExplanation() (+27 more)

### Community 1 - "email-follow-up.ts"
Cohesion: 0.12
Nodes (32): PeopleEmailOk, applyCandidateStageFollowUp(), applyEmploymentFollowUp(), applyFollowUp(), CandidateJobFollowRow, candidateJobProposal(), CONTACTABLE_STAGES, employeeProposal() (+24 more)

### Community 2 - "scripts"
Cohesion: 0.02
Nodes (86): scripts, build, check:auth-email, check:signup-backend, dev, fix:auth-email, graphify, graphify:ensure (+78 more)

### Community 3 - "tenant_intake_mapping.test.mjs"
Cohesion: 0.06
Nodes (39): buildLookupPath(), buildLookupUrl(), isUuid(), requireTeamId(), detectMetaMessagingPlatformFromBody(), extractBearerFromHeaders(), extractFacebookPageId(), extractGmailDestinationMailbox() (+31 more)

### Community 4 - "multi_channel_normalizer.js"
Cohesion: 0.06
Nodes (55): 10. How to re-run (manual), 1. Preflight, 2. TC1 — New lead (webhook / Gmail-shaped payload), 3. TC2 — Real Gmail / IMAP, 4. TC3 — Existing lead append, 5. TC4 — Noise drop (short pleasantry), 6. TC5 — Edge payload (HTML-only + bare `from` email), 7. Post–Gmail Warning Fix verification (2026-05-16) (+47 more)

### Community 5 - "Reply Generation Prompt (GPT-4o)"
Cohesion: 0.67
Nodes (3): Classification Prompt (GPT-4o), Reply Generation Prompt (GPT-4o), WF2 AI Classification Workflow

### Community 6 - "candidates.ts"
Cohesion: 0.05
Nodes (104): ensureCandidateJobLink(), isUniqueCandidateJobConflict(), AUDIT_DIFF_KEYS, auditDiff(), auditSnapshot(), boundedString(), CandidateListOk, CandidateOk (+96 more)

### Community 7 - "csv/index.ts"
Cohesion: 0.21
Nodes (16): CsvImportResult, CsvRowError, PlanCsvImportInput, suggestColumnMapping(), CANDIDATE_CSV_FIELDS, CSV_FIELD_LIMITS, CSV_PROFILES, CsvFieldSpec (+8 more)

### Community 8 - "social/helpers.ts"
Cohesion: 0.16
Nodes (23): appUrl(), dynamic, exchangeCode(), GET(), runtime, settingsRedirect(), TokenResult, dynamic (+15 more)

### Community 9 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 10 - "autopilot_send.test.ts"
Cohesion: 0.12
Nodes (8): credResult, fakeClient, GmailSendError, moduleWithLoad, post(), Row, SeedOpts, store

### Community 11 - "PipelineFlow.tsx"
Cohesion: 0.17
Nodes (19): AnimatedChip(), Chip, CHIPS, ChipVisual(), HORIZONTAL, laneFor(), Layout, opacityAt() (+11 more)

### Community 12 - "people-propose.ts"
Cohesion: 0.08
Nodes (36): ActionRow, asString(), boundSessionId(), DESTRUCTIVE_STATUSES, EMPLOYMENT_STATUS_LABELS, employmentPayload(), expireStalePending(), isEmploymentStatus() (+28 more)

### Community 13 - "fetchers.ts"
Cohesion: 0.05
Nodes (80): dynamic, NewCandidatePage(), dynamic, NewEmployeePage(), ChatUsageToolbar(), formatTokens(), VisualToggle(), CandidateCreate() (+72 more)

### Community 14 - "build_n8n_workflow_exports.js"
Cohesion: 0.07
Nodes (19): buildInboundFinalizePayloadJs, connGmail, dedupDecision, dedupLookupQuery, emailTrigger, fs, gmailWebhook, n8nLogic (+11 more)

### Community 15 - "cn"
Cohesion: 0.05
Nodes (46): PeopleLayout(), dynamic, ProfilePage(), appNav, AppSidebar(), isNavActive(), SidebarBrand(), SidebarChrome() (+38 more)

### Community 16 - "12. Partitions (copy-paste prompts)"
Cohesion: 0.08
Nodes (25): 12. Partitions (copy-paste prompts), A1 — Append-only audit log, A2 — People schema + RLS, B1 — Employee service + API, B2 — Employee UI + nav, B3 — Shared CSV parser (pure), B4 — Employee CSV import/export, C1 — Jobs API + UI (+17 more)

### Community 17 - "settings/route.ts"
Cohesion: 0.14
Nodes (22): applyChannelPatch(), APPROVAL_MODES, billingPeriodBounds(), CHANNEL_ACTIONS, CHANNEL_TARGETS, ChannelPatch, COMMON_TIMEZONES, dynamic (+14 more)

### Community 18 - "candidate-jobs.ts"
Cohesion: 0.06
Nodes (58): dynamic, fromService(), GET(), RouteContext, applyPipelineUpdate(), assertTeamAssignee(), BULK_STAGE_MAX_IDS, BulkStageOk (+50 more)

### Community 19 - "callback/handler.ts"
Cohesion: 0.08
Nodes (38): absoluteRedirect(), defaultGmailCallbackDeps, errorRedirect(), GmailCallbackDeps, GoogleTokenResponse, GoogleUserInfo, handleGmailOAuthCallback(), logStageError() (+30 more)

### Community 20 - "employee-csv.ts"
Cohesion: 0.11
Nodes (32): contentDisposition(), dynamic, fromService(), GET(), applyPlannedRow(), bodyFromPlannedRow(), collectErrors(), EMPLOYEE_CSV_MAX_ROWS (+24 more)

### Community 21 - "system-prompt.ts"
Cohesion: 0.13
Nodes (18): AnalystContext, AnalystSnapshot, BusinessContext, emptySnapshot(), DEFAULT_ANALYST_PERSONA, ALWAYS_RULES, AnalystPromptOptions, buildAnalystSystemPrompt() (+10 more)

### Community 22 - "ChartBlock.tsx"
Cohesion: 0.14
Nodes (21): BarChart(), ChartBlock(), DONUT_COLORS, DonutChart(), formatValue(), Legend(), LineChart(), niceMax() (+13 more)

### Community 23 - "gmail-backfill/route.ts"
Cohesion: 0.10
Nodes (30): dynamic, POST(), runtime, defaultGmailSyncDeps, GmailSyncDeps, SyncCredentialRow, WorkspaceSyncOutcome, decodeBase64Url() (+22 more)

### Community 24 - "draft-email.ts"
Cohesion: 0.09
Nodes (32): draftEmail(), DraftEmailBudgetExceeded, DraftEmailMalformed, DraftEmailParams, DraftEmailSuccess, malformed(), MOCK_BODY, boundOptionalString() (+24 more)

### Community 25 - "score.ts"
Cohesion: 0.10
Nodes (38): assertValidWeights(), buildComponent(), candidateHasSkill(), candidateSeniorityText(), clamp(), componentRawByKey(), experienceUnevaluable(), insufficientReason() (+30 more)

### Community 26 - "writeAuditEvent"
Cohesion: 0.12
Nodes (18): AuditEventInput, AuditTenantContext, AuditWriteResult, boundId(), boundLabel(), boundMetadata(), SystemAuditContext, writeAuditEvent() (+10 more)

### Community 27 - "imap.ts"
Cohesion: 0.20
Nodes (14): RFC-5322, asStringArray(), EmailIntakePayload, FetchedMail, fetchMailboxMessages(), fetchNativeMailboxPage(), MailboxMessage, mailboxMessageToIntakePayload() (+6 more)

### Community 28 - "requireSchedulerToken"
Cohesion: 0.08
Nodes (34): runGmailSync(), dynamic, POST(), runtime, dynamic, POST(), runtime, dynamic (+26 more)

### Community 29 - "components.json"
Cohesion: 0.11
Nodes (17): aliases, components, hooks, lib, ui, utils, iconLibrary, rsc (+9 more)

### Community 30 - "useTenantScope"
Cohesion: 0.10
Nodes (26): AssistantBody(), ChatMessage, ChatPage(), ChatRole, decodeSourcesHeader(), KnowledgeSource, SOURCE_KIND_LABEL, SUGGESTIONS (+18 more)

### Community 31 - "supabase_auth_email_config.js"
Cohesion: 0.31
Nodes (16): analyzeConfig(), buildPatchPayload(), check(), expectedRedirects(), main(), managementRequest(), normalizeOrigin(), parseBoolEnv() (+8 more)

### Community 32 - "JobForm.tsx"
Cohesion: 0.08
Nodes (37): dynamic, JobDetailPage(), dynamic, NewJobPage(), JOB_STATUS_LABELS, REMOTE_POLICY_LABELS, SCORING_WEIGHT_LABELS, JobCreate() (+29 more)

### Community 33 - "ai.ts"
Cohesion: 0.12
Nodes (25): dynamic, maxDuration, POST(), dynamic, maxDuration, POST(), dynamic, maxDuration (+17 more)

### Community 34 - "dashboardData.ts"
Cohesion: 0.14
Nodes (10): ConversationRow, DailyReportRow, DashboardSnapshot, emptyDashboardSnapshot, errorMessages(), fetchDashboardSnapshot(), FollowupRow, LeadRow (+2 more)

### Community 35 - "local-dev-signup/route.ts"
Cohesion: 0.16
Nodes (19): dynamic, isValidEmail(), normalizeEmail(), POST(), runtime, dynamic, ExistingUser, findUserByEmail() (+11 more)

### Community 36 - "people-explain.ts"
Cohesion: 0.07
Nodes (39): assertPeopleAiAllowed(), PeopleAiBudgetAllowed, PeopleAiBudgetBlocked, PeopleAiBudgetDecision, peopleAiBudgetErrorMessage(), peopleBudgetMessage(), sumTokens(), utcMonthStart() (+31 more)

### Community 37 - "chat/openai.ts"
Cohesion: 0.09
Nodes (34): generateSessionTitle(), buildUserPayload(), draftReply(), DraftReplyParams, DraftReplyResponse, MOCK_DRAFT, parseDraft(), ReplyDraftResult (+26 more)

### Community 38 - "chat_analyst.test.ts"
Cohesion: 0.16
Nodes (11): cmp(), fakeTokens, Filter, makeFakeClient(), exec(), matches(), moduleWithLoad, pick() (+3 more)

### Community 39 - "AnimatedHeading"
Cohesion: 0.14
Nodes (39): CustomersPage(), initialsOf(), DocLink, DocSection, DocsPage(), quickStart, sections, LandingPage() (+31 more)

### Community 40 - "react"
Cohesion: 0.07
Nodes (64): dynamic, PeopleEmailPage(), dynamic, EmployeeDetailPage(), CandidateForm(), buildBody(), handleSubmit(), save() (+56 more)

### Community 41 - "people_employees_api.test.ts"
Cohesion: 0.14
Nodes (9): auditEventsTable, AuthMode, check(), employeesTable, moduleWithLoad, patchOne(), post(), resetState() (+1 more)

### Community 42 - "dependencies"
Cohesion: 0.09
Nodes (23): dependencies, clsx, date-fns, dotenv, framer-motion, imap, imapflow, lucide-react (+15 more)

### Community 43 - "data.ts"
Cohesion: 0.26
Nodes (12): composeCaptionWithHashtags(), scheduledPostApprovalFields(), buildStoragePath(), captionsFromText(), extensionOf(), PostDraftInput, PostEditInput, schedulePost() (+4 more)

### Community 44 - "workflow_2_classification.js"
Cohesion: 0.47
Nodes (5): classifyViaApp(), getAppUrl(), getIngestToken(), items, out

### Community 45 - "workflow_3_agent.js"
Cohesion: 0.38
Nodes (5): draftViaApp(), getAppUrl(), getIngestToken(), items, out

### Community 46 - "people_email_api.test.ts"
Cohesion: 0.07
Nodes (21): aiUsageTable, auditEventsTable, AuthMode, candidateJobsTable, candidatesTable, check(), draftsTable, employeesTable (+13 more)

### Community 47 - "workflow_4_buy_back_report.js"
Cohesion: 0.38
Nodes (5): getAppUrl(), getIngestToken(), items, out, reportSummaryViaApp()

### Community 48 - "Revenue Growth Motif"
Cohesion: 0.67
Nodes (3): N-Shaped Growth Arrow Mark, Nexus OS Brand Identity, Revenue Growth Motif

### Community 49 - "inbound-events.ts"
Cohesion: 0.11
Nodes (22): clampInt(), dynamic, POST(), runtime, applyReplayOutcome(), fetchStuckInboundEvents(), FetchStuckInboundEventsOptions, InboundEventStatus (+14 more)

### Community 50 - "inbound_events_idempotency.test.ts"
Cohesion: 0.22
Nodes (6): fakeClient, moduleWithLoad, post(), Row, sign(), store

### Community 51 - "PricingSection.tsx"
Cohesion: 0.17
Nodes (17): changelog, faqs, groups, Resource, ResourceGroup, LandingBillingToggle(), AnimatedHeadingProps, RevealProps (+9 more)

### Community 52 - "report/page.tsx"
Cohesion: 0.13
Nodes (23): formatTimestamp(), LogsPage(), RESULT_FILTERS, resultTone(), actionTaken(), AiUsageCard(), csvEscape(), formatReportDate() (+15 more)

### Community 53 - "invites.ts"
Cohesion: 0.19
Nodes (10): CopyLinkButton(), copy(), buildInviteLink(), Invite, INVITE_ROLES, InvitePreview, InviteRole, InviteStatus (+2 more)

### Community 54 - "analyst-context.ts"
Cohesion: 0.10
Nodes (31): 4. Target architecture (fits this repo), G1 — Read-only People snapshot in Chat, aggregatePeopleSnapshot(), aggregateSnapshot(), buildAnalystContext(), BusinessRow, CandidateJobRow, CandidateRow (+23 more)

### Community 55 - "Nexus OS — Operating Layer & People Intelligence"
Cohesion: 0.12
Nodes (15): 10. Partition tracker, 11. Shared agent contract (paste at the top of every partition), 13. Future partitions (do not run until Wave 1 is done), 14. Testing strategy, 15. Human actions (not agent), 16. Locked decisions (do not re-ask), 1. Product thesis (keep this), 6. Scoring contract (D2–D4) (+7 more)

### Community 56 - "ref_node_fs"
Cohesion: 0.09
Nodes (13): sharp, file, migrationFiles, migrationsDir, sql, __dirname, publicDir, canonicalMigration (+5 more)

### Community 57 - "people-tools.ts"
Cohesion: 0.17
Nodes (21): CandidateToolRow, EmployeeToolRow, errJson(), executePeopleReadTool(), isPeopleReadToolName(), listJobPipelineTool(), parseArgsObject(), parseBoundedQuery() (+13 more)

### Community 58 - "content.ts"
Cohesion: 0.07
Nodes (32): AppPanel(), ApprovalPanel(), AppWindowFrame(), Chrome(), inboxRows, nav, NAV_FOR_STOP, PanelHead() (+24 more)

### Community 59 - "worker.ts"
Cohesion: 0.12
Nodes (23): ClassificationResult, classifyInboundDecision(), intents, manualInboundDecision(), riskScores, normalizeInbound(), ai, Claim (+15 more)

### Community 60 - "useRealtimeData.ts"
Cohesion: 0.48
Nodes (5): CommandCenter(), RealtimeConversation, RealtimeLead, useRealtimeConversations(), useRealtimeLeads()

### Community 61 - "followups_drain.test.ts"
Cohesion: 0.14
Nodes (18): CONVERSATION, LEAD, main(), migration(), OTHER_CONVERSATION, OTHER_TEAM, OTHER_WORKSPACE, request() (+10 more)

### Community 62 - "signup/page.tsx"
Cohesion: 0.07
Nodes (43): hasSignupProgress(), SignupPage(), STEP_FROM_PARAM, STEP_LABELS, stepFromParam(), TierCard(), BillingToggle(), BillingToggleProps (+35 more)

### Community 63 - "csv/parse.ts"
Cohesion: 0.18
Nodes (16): alignRow(), CSV_DELIMITERS, CsvDelimiter, CsvParseErr, CsvParseOk, CsvParseResult, detectDelimiter(), headerError() (+8 more)

### Community 64 - "member4_classification_tests.js"
Cohesion: 0.38
Nodes (6): classify(), fs, loadEnvLocal(), main(), path, TESTS

### Community 65 - "test-buy-back-report.mjs"
Cohesion: 0.22
Nodes (6): openai, client, demoMetrics, __dirname, reportPrompt, root

### Community 66 - "StepAccount.tsx"
Cohesion: 0.07
Nodes (40): dynamic, isValidEmail(), normalizeEmail(), POST(), runtime, dynamic, GET(), isRateLimitError() (+32 more)

### Community 67 - "server-only"
Cohesion: 0.09
Nodes (20): isMissingStatusRpc(), normalizeStatus(), resolveSignupEmailStatus(), SignupEmailStatus, services, blocked, globalV6, services (+12 more)

### Community 68 - "graphify in Nexus OS (and any repo)"
Cohesion: 0.33
Nodes (5): Commands (use the wrapper in agents), graphify in Nexus OS (and any repo), Install CLI (once per machine), New repo checklist, Per-repo bootstrap

### Community 69 - "utils.ts"
Cohesion: 0.04
Nodes (85): ApprovalFilter, ApprovalPage(), handleApprove(), handleReject(), optimisticallyMoveDraft(), DraftItem, draftStatusLabel(), fallbackConversation() (+77 more)

### Community 70 - "middleware.ts"
Cohesion: 0.40
Nodes (5): config, isProtectedPath(), middleware(), PROTECTED_PREFIXES, @supabase/auth-helpers-nextjs

### Community 71 - "next"
Cohesion: 0.07
Nodes (18): dynamic, GET(), dynamic, GET(), RouteContext, dynamic, GET(), runtime (+10 more)

### Community 72 - "ref_fs"
Cohesion: 0.33
Nodes (4): fs, loadEnvLocal(), main(), path

### Community 73 - "route-lane.ts"
Cohesion: 0.13
Nodes (22): CHAT_LANES, ChatLane, ChatLaneHistoryTurn, classifyMessage(), countHits(), isGreeting(), MessageClass, normalize() (+14 more)

### Community 74 - "extends"
Cohesion: 0.50
Nodes (3): extends, next/core-web-vitals, next/typescript

### Community 76 - "CandidatesList.tsx"
Cohesion: 0.16
Nodes (17): CandidatesPage(), dynamic, CandidateConsentPill(), STATUS_STYLES, CandidateGithubImport(), close(), onImport(), reset() (+9 more)

### Community 77 - "people_from_source.test.ts"
Cohesion: 0.11
Nodes (16): auditEventsTable, AuthMode, backgroundJobsTable, candidateJobsTable, candidatesTable, check(), githubBody, githubCalls (+8 more)

### Community 80 - "email-transport.ts"
Cohesion: 0.16
Nodes (15): RFC-822, buildRawMessage(), findGmailSentMessage(), GmailSendError, headerSafe(), SendEmailParams, SendEmailResult, sendGmailMessage() (+7 more)

### Community 82 - "meta/callback/route.ts"
Cohesion: 0.20
Nodes (17): absoluteRedirect(), dynamic, errorRedirect(), exchangeCodeForToken(), exchangeLongLivedToken(), fetchPageAccounts(), fetchWaPhoneNumberId(), GET() (+9 more)

### Community 84 - "sol-migration/README.md"
Cohesion: 0.11
Nodes (15): 19 · Verify creative workflows already run in the app, Acceptance tests, Build scope, Codex handoff, Security and reliability, Configure staging, Delivery handover, Intake handover (+7 more)

### Community 85 - "plan.ts"
Cohesion: 0.20
Nodes (17): applyUnmappedDefaults(), CoerceErr, coerceField(), CoerceOk, collectRowErrors(), countSummary(), CsvImportFileError, emptySummary() (+9 more)

### Community 86 - "meta_routing.test.ts"
Cohesion: 0.12
Nodes (13): fakeClient, fbFixture, fixturesDir, forwards, here, igFixture, moduleWithLoad, post() (+5 more)

### Community 87 - "Milestones"
Cohesion: 0.14
Nodes (13): 0. Establish the baseline, 1. Build and prove the first workflow: due follow-ups, 2. Move remaining independent timers, 3. Rebuild the inbound chain, then move sync and replay, 4. Replace approval sends and outbound recovery, 5. Replace social publication; retire obsolete workflows, 6. Prove independence and retire n8n, Architecture (+5 more)

### Community 88 - "seed_demo_inbox.ts"
Cohesion: 0.39
Nodes (7): DEMO_ROWS, DemoRow, fail(), leadIntentFromDemo(), leadRiskScore(), leadUrgency(), main()

### Community 89 - "login/page.tsx"
Cohesion: 0.14
Nodes (19): AuthLikeError, backoffSeconds(), isRateLimitError(), LoginForm(), sendMagicLink(), signInWithPassword(), LoginPage(), PASSWORD_BACKOFF_SECONDS (+11 more)

### Community 90 - "New Gmail Implementation"
Cohesion: 0.13
Nodes (14): API Shape, Data Model, Flow, Gmail Implementation Note, Goals, n8n Compatibility, New Gmail Implementation, Problem With The Last Implementation (+6 more)

### Community 91 - "devDependencies"
Cohesion: 0.11
Nodes (18): devDependencies, autoprefixer, eslint, eslint-config-next, pg, postcss, supabase, tailwindcss (+10 more)

### Community 92 - "send_reply.test.ts"
Cohesion: 0.13
Nodes (9): CredResult, fakeClient, GmailSendError, moduleWithLoad, post(), resetStore(), Row, seed() (+1 more)

### Community 94 - "Channel Sender — Approval-to-Send Contract"
Cohesion: 0.15
Nodes (13): Channel Sender — Approval-to-Send Contract, Credential selection, Executor request contract, Flow, Follow-ups (not in 1.2), Idempotency (hard requirement — approving twice must not send twice), Recipient resolution, Responses (+5 more)

### Community 95 - "Tenant model unification ADR"
Cohesion: 0.09
Nodes (20): 1. Target architecture (corrected), 2. Current build state (grounded in code), 3. Key tables (grep migrations to confirm columns; do not assume), 4. Build order (functions track — owned by Senuka), 5. Decisions & known deferrals (do not re-litigate without reason), Core pipeline (deterministic functions + one approval gate), Cross-cutting (applies to everything), Deferred (do not start yet) (+12 more)

### Community 96 - "people_employees_csv.test.ts"
Cohesion: 0.15
Nodes (8): CSV_IMPORT_MAX_ROWS, auditEventsTable, AuthMode, check(), employeesTable, moduleWithLoad, resetState(), Row

### Community 97 - "daily-buyback.ts"
Cohesion: 0.42
Nodes (8): catchUpDailyReports(), DailyReportRunResult, latestScheduledReportDate(), reportDateInColombo(), runDailyBuyBackReports(), shiftReportDate(), startOfReportDayIso(), Tenant

### Community 98 - "Nexus OS — Revenue Command Center"
Cohesion: 0.11
Nodes (19): Acknowledgments, Architecture, Contact & Support, Contributing, Deployment, How It Works, Multi-tenant data model, Nexus OS — Revenue Command Center (+11 more)

### Community 100 - "channel-sender.ts"
Cohesion: 0.05
Nodes (58): ApprovalBody, approvalWebhookUrl(), dynamic, PATCH(), dynamic, maxDuration, POST(), runtime (+50 more)

### Community 101 - "gmail_sync.test.ts"
Cohesion: 0.31
Nodes (8): CredRow, fakeSupabase(), GOOD_CRED, MESSAGE, messageFor(), moduleWithLoad, ok(), run()

### Community 102 - "n8n environment variables"
Cohesion: 0.25
Nodes (7): Auth hardening: three token types (2026-07-17), Channel Sender — Approval Trigger + WF3 Autopilot (calls into the Next.js app), n8n environment variables, Next.js internal ingest (`/api/internal/n8n/*`), Supabase credential, Tenant routing (WF0a export), WF8b Social Post Publishing (calls into the Next.js app)

### Community 104 - "Configuration"
Cohesion: 0.25
Nodes (8): Configuration, Email confirmation auto-login, `.env.local` reference, n8n environment (tenant routing), OpenAI, Supabase Auth email delivery, Supabase Auth rate limits, Supabase RLS

### Community 105 - "meta_send.test.ts"
Cohesion: 0.13
Nodes (9): fakeClient, FetchCall, fetchCalls, fetchResponse, GmailSendError, metaCredResult, moduleWithLoad, Row (+1 more)

### Community 106 - "chat_people_tools.test.ts"
Cohesion: 0.12
Nodes (12): assert(), candidateJobsTable, candidatesTable, check(), ctxA, employeesTable, jobsTable, moduleWithLoad (+4 more)

### Community 107 - "CaptionSection.tsx"
Cohesion: 0.17
Nodes (21): SocialOAuthState, Busy, ConfirmPublishDialog(), defaultLocalDateTime(), DialogShell(), ScheduleDialog(), captionExcerpt(), PostCard() (+13 more)

### Community 108 - "chat_proposed_actions.test.ts"
Cohesion: 0.11
Nodes (15): assert(), auditEventsTable, candidateJobsTable, candidatesTable, check(), ctxA, ctxB, employeesTable (+7 more)

### Community 109 - "publish/route.ts"
Cohesion: 0.22
Nodes (11): dynamic, maxDuration, POST(), runtime, dynamic, markPublishFailed(), maxDuration, POST() (+3 more)

### Community 110 - "Build checklist"
Cohesion: 0.33
Nodes (6): Build checklist, Human (not agent), Wave 0 — already complete, Wave 1 — build in this order, Wave 1 complete, Wave 2 — do not start until W1 is ticked

### Community 111 - "people_match_worker.test.ts"
Cohesion: 0.12
Nodes (7): migrationFiles, migrationsDir, moduleWithLoad, Row, scoringVersionMigration, scoringVersionSql, tables

### Community 112 - "email-drafts.ts"
Cohesion: 0.10
Nodes (44): DraftEmailResult, MAX_BODY_LENGTH, MAX_FACT_LENGTH, MAX_FACTS, MAX_SITUATION_LENGTH, MAX_SUBJECT_LENGTH, asMetadata(), asPurpose() (+36 more)

### Community 113 - "daily_report_route.test.ts"
Cohesion: 0.12
Nodes (8): countApi(), b, due, fakeClient, leases, moduleWithLoad, Row, store

### Community 114 - "jobs.ts"
Cohesion: 0.15
Nodes (35): AUDIT_DIFF_KEYS, auditDiff(), auditSnapshot(), boundedString(), CREATE_FIELDS, createJob(), escapeIlikeTerm(), experienceRangeError() (+27 more)

### Community 115 - "meta/send.ts"
Cohesion: 0.23
Nodes (11): 4. Meta — the only real blocker for outbound send, buildMetaSendRequest(), GraphSendResponse, graphUrl(), isMetaSendEnabled(), MetaSendAuth, MetaSendError, MetaSendParams (+3 more)

### Community 116 - "2. Verdict on the incoming 12-phase plan"
Cohesion: 0.50
Nodes (4): 2. Verdict on the incoming 12-phase plan, Accept (non-negotiable), One important change to Claude’s “don’t build HR yet”, Reject or defer (do not implement in this program)

### Community 117 - "people_schema.test.ts"
Cohesion: 0.25
Nodes (5): migrationFiles, migrationsDir, peopleFile, sql, tables

### Community 118 - "approval-policy.ts"
Cohesion: 0.22
Nodes (9): ApprovalMode, AUTO_SEND_MIN_CONFIDENCE, AutoSendDecision, AutoSendInput, decideAutoSend(), HIGH_RISK_SCORE, HIGH_VALUE_THRESHOLD, num() (+1 more)

### Community 119 - "fail"
Cohesion: 0.41
Nodes (12): cancelProposedAction(), confirmEmployment(), confirmPipeline(), confirmProposedAction(), fail(), loadAction(), markConfirmed(), markFailed() (+4 more)

### Community 120 - "timeseries.ts"
Cohesion: 0.19
Nodes (15): buildDailyTimeseries(), contributesRevenueAtRisk(), ConversationTimeseriesRow, downsampleWeekly(), emptyBucket(), isChurnRisk(), isHotLead(), METRICS_TIMESERIES_RANGES (+7 more)

### Community 121 - "InviteManager"
Cohesion: 0.24
Nodes (9): dynamic, TeamPage(), InviteManager(), submit(), 3. Repository truth (Phase 0 — already done), Architectural risks to respect (do not “fix” inside a People partition), Patterns new People code MUST reuse, Stack (from code, not marketing copy) (+1 more)

### Community 122 - "5. People domain model (minimal, extensible)"
Cohesion: 0.50
Nodes (4): 5. People domain model (minimal, extensible), Compliance (from the old hiring blueprint — stronger than the incoming plan), Default scoring weights (stored on the job, versioned), Tables (A2 — do not add more in A2)

### Community 123 - "people_n8n_drain.test.ts"
Cohesion: 0.20
Nodes (7): ExportJson, ExportNode, exportPath, http, schedule, serialized, wf

### Community 124 - "employees.ts"
Cohesion: 0.13
Nodes (36): dynamic, fromService(), GET(), POST(), AUDIT_DIFF_KEYS, auditDiff(), auditSnapshot(), boundedString() (+28 more)

### Community 125 - "api-security.ts"
Cohesion: 0.04
Nodes (97): boundedString(), dynamic, POST(), runtime, boundedString(), dynamic, normalizeClassification(), POST() (+89 more)

### Community 126 - "people_candidates_csv.test.ts"
Cohesion: 0.11
Nodes (12): auditEventsTable, AuthMode, backgroundJobsTable, candidateJobsTable, candidatesTable, check(), jobsTable, moduleWithLoad (+4 more)

### Community 129 - "Test Results — Classification Prompt v1"
Cohesion: 0.25
Nodes (8): Handoff (Member 2), Summary, Test 1 — pricing / quote request, Test 2 — booking / schedule call, Test 3 — proposal follow-up, Test 4 — complaint / churn tone, Test 5 — support / CMS how-to, Test Results — Classification Prompt v1

### Community 130 - "Getting Started"
Cohesion: 0.25
Nodes (8): 1. Clone and install, 2. Environment variables, 3. Supabase database, 4. n8n workflows, 5. Run locally, Getting Started, Prerequisites, Troubleshooting

### Community 131 - "Usage"
Cohesion: 0.33
Nodes (6): Admin: approval queue, API & webhooks, Dashboard, Meta unified inbox, Quick start: first classified message, Usage

### Community 132 - "Development Guide"
Cohesion: 0.40
Nodes (5): Conventions, Development Guide, Extend the pipeline, Scripts, Testing approach

### Community 133 - "CreateWithAiPath.tsx"
Cohesion: 0.22
Nodes (16): runAi(), CreateWithAiPath(), edit(), runGenerate(), undo(), CreateWithAiPathProps, CurrentGen, getGeneration() (+8 more)

### Community 134 - "Features"
Cohesion: 0.33
Nodes (6): 🛡️ Customer Retention, Features, 🧠 Knowledge Layer & Revenue Analyst *(new)*, ⚙️ Operational Efficiency, 💰 Revenue Protection, 📣 Social & Channels

### Community 135 - "BrandAssetPicker.tsx"
Cohesion: 0.31
Nodes (10): BrandAssetPicker(), handleRemove(), handleUpload(), BrandAssetPickerProps, BrandAssetThumb(), BRAND_ASSETS_BUCKET, deleteBrandAsset(), listBrandAssets() (+2 more)

### Community 136 - "api/conversations/route.ts"
Cohesion: 0.19
Nodes (15): boundedConfidence(), boundedNonNegativeNumber(), boundedRiskScore(), boundedString(), CONVERSATION_INTENTS, CONVERSATION_SOURCES, CONVERSATION_STATUSES, CONVERSATION_URGENCIES (+7 more)

### Community 137 - "social_oauth_state.test.ts"
Cohesion: 0.20
Nodes (8): decoded, {
  decodeState,
  encodeState,
  makePkce,
  OAUTH_STATE_MAX_AGE_MS,
  platformConfigured,
}, expected, Module, require, stale, token, { verifier, challenge }

### Community 138 - "createSupabaseBrowserClient"
Cohesion: 0.50
Nodes (5): useOrganization(), resolveOrganizationIdForUser(), trimmedUuid(), useOrganizationId(), createSupabaseBrowserClient()

### Community 139 - "Meta outbound groundwork (WhatsApp / Messenger / Instagram)"
Cohesion: 0.18
Nodes (8): 1. The core constraint — you cannot message freely, 2. Where outbound plugs into the existing pipeline, 3. Credentials — decrypt server-side, never in n8n, 4. Graph API request shapes (already built, not yet sent), 5. Delivery & read receipts (currently ignored — by design), 6. What must be true before enabling live sending (explicit follow-up task), Meta outbound groundwork (WhatsApp / Messenger / Instagram), Recipient & sender identity

### Community 140 - "err"
Cohesion: 0.13
Nodes (11): err(), fakeClient, moduleWithLoad, post(), Row, store, fakeClient, moduleWithLoad (+3 more)

### Community 141 - "wf2_tenant_contract.test.ts"
Cohesion: 0.07
Nodes (29): assert(), authHeader, classify, classifyBody, Conn, conns, createBody, createFollowup (+21 more)

### Community 142 - "Meta Unified Inbox"
Cohesion: 0.18
Nodes (11): Architecture, Connect accounts (OAuth), Database (migration `20260619120000_meta_unified_inbox_foundation.sql`), Environment variables, Inbox UI, Meta Developer Console, Meta Unified Inbox, Sample Instagram payload (n8n / normalizer tests) (+3 more)

### Community 143 - "Migration notes — drift sync (Task 3.1, Member 3)"
Cohesion: 0.15
Nodes (12): 1. Remote-only migrations pulled into the repo (verbatim), 2. Local-only files — SUPERSEDED, do NOT apply, 3. Minor observation (for the human, not acted on), 4. Task 4.3 — social credential encryption (2026-07-13), 5. Organizations / user_profiles foundation (2026-07-17), 5. Schema remediation migrations (2026-07-17), 6. Wave 1 A1 — `audit_events` (2026-09-01), 7. Wave 1 A2 — People schema (2026-09-01) (+4 more)

### Community 144 - "meta/helpers.ts"
Cohesion: 0.23
Nodes (10): decodeOAuthState(), encodeOAuthState(), isUuid(), META_GRAPH_VERSION, META_SCOPES, MetaOAuthState, OAUTH_STATE_MAX_AGE_MS, signPayload() (+2 more)

### Community 145 - "EmployeeCsvImport"
Cohesion: 0.14
Nodes (16): dynamic, PeoplePage(), displayValue(), EmployeeCsvImport(), close(), onFile(), onImport(), onRefreshPreview() (+8 more)

### Community 146 - "persistPending"
Cohesion: 0.33
Nodes (11): runPeopleChatTool(), errJson(), executePeopleProposeTool(), isPeopleProposeToolName(), isStage(), parseArgsObject(), parseBoundedQuery(), parseStageArg() (+3 more)

### Community 147 - "stepDiagrams.tsx"
Cohesion: 0.37
Nodes (12): Approval(), Bar(), DiagramProps, Discovery(), Dot(), Execution(), Frame(), Growth() (+4 more)

### Community 148 - "meta_window.test.ts"
Cohesion: 0.26
Nodes (9): chooseSendStrategy(), HUMAN_AGENT_WINDOW_MS, msSinceLastInbound(), SERVICE_WINDOW_MS, StrategyInput, withinServiceWindow(), assert(), NOW (+1 more)

### Community 149 - "csv_engine.test.ts"
Cohesion: 0.29
Nodes (8): CSV_DEFAULT_MAX_BYTES, isCsvFormulaInjection(), cellToString(), escapeCsvCell(), serializeCsv(), RFC-4180, assert(), csvModulesMustStayPure()

### Community 150 - "meta/connect/route.ts"
Cohesion: 0.27
Nodes (9): dynamic, GET(), runtime, isMetaPlatform(), metaConfigError(), metaOAuthRedirectUri(), GET(), Fixed in this pass (app code — verified by lint, build, and OAuth-state tests) (+1 more)

### Community 152 - "mailbox/credentials.ts"
Cohesion: 0.17
Nodes (11): MailboxCredentialError, MailboxCredentialResult, MailboxEndpoint, MailboxRow, ResolvedMailboxCredential, headerSafe(), sendSmtpMessage(), SmtpSendError (+3 more)

### Community 153 - "inbound_replay.test.ts"
Cohesion: 0.22
Nodes (4): forwards, moduleWithLoad, Row, store

### Community 154 - "background-jobs.ts"
Cohesion: 0.07
Nodes (38): dynamic, maxDuration, POST(), runtime, D1 — background_jobs + match worker skeleton, BACKGROUND_JOB_KINDS, BackgroundJob, BackgroundJobErr (+30 more)

### Community 174 - "people_jobs_api.test.ts"
Cohesion: 0.10
Nodes (17): DEFAULT_SCORING_WEIGHTS, isWeightKey(), parseStoredWeights(), ScoringWeightsErr, ScoringWeightsOk, validateScoringWeights(), WEIGHT_SUM_EPSILON, auditEventsTable (+9 more)

### Community 175 - "WF4 follow-up scheduler"
Cohesion: 0.10
Nodes (16): Activate and verify, Prepare each environment, Roll back, Run the local regression, WF4 follow-up scheduler, Deployment and access, NexusOS workflow baseline, Workflow inventory (+8 more)

### Community 176 - "CaptionSection"
Cohesion: 0.38
Nodes (9): CaptionSection(), confirmSchedule(), confirmUpload(), openAction(), resolveCaptions(), saveDraft(), validate(), createPost() (+1 more)

### Community 177 - "actions/[id]/route.ts"
Cohesion: 0.32
Nodes (7): dynamic, fromService(), POST(), RouteContext, isChatActionDecision(), PeopleProposeErr, CHAT_ACTION_DECISIONS

### Community 178 - "AppShell.tsx"
Cohesion: 0.05
Nodes (56): geistMono, geistSans, inter, metadata, RootLayout(), sourceSans3, viewport, AuthGuard() (+48 more)

### Community 179 - "tenant_routing_e2e.test.ts"
Cohesion: 0.60
Nodes (4): assert(), liveGmailSmoke(), run(), runScript()

### Community 180 - "Composer.tsx"
Cohesion: 0.36
Nodes (7): Composer(), ComposerProps, EntryCard(), Step, UploadMediaPath(), handleFile(), uploadToBucket()

### Community 182 - "candidate-csv.ts"
Cohesion: 0.13
Nodes (31): utf8ByteLength(), CsvImportSummary, PlannedCsvRow, applyPlannedRow(), bodyFromPlannedRow(), CANDIDATE_CSV_MAX_ROWS, CandidateCsvExportOk, CandidateCsvImportOk (+23 more)

### Community 183 - "workflow_logs_route.test.ts"
Cohesion: 0.22
Nodes (4): get(), moduleWithLoad, Row, store

### Community 184 - "ReviewSubmit"
Cohesion: 0.36
Nodes (8): ReviewSubmit(), doDelete(), doPublish(), doSchedule(), doUnschedule(), deletePost(), unschedulePost(), publishPost()

### Community 185 - "CandidateDetail"
Cohesion: 0.43
Nodes (6): CandidateDetailPage(), dynamic, CandidateDetail(), handleSubmit(), patchArchived(), updateCandidateMutation()

### Community 186 - "migration_order.test.mjs"
Cohesion: 0.17
Nodes (10): bridgeSql, dailyIdx, __dirname, foundationIdx, foundationSql, migrationFiles, migrationsDir, notes (+2 more)

### Community 187 - "match_embeddings_route.test.ts"
Cohesion: 0.12
Nodes (8): fakeClient, moduleWithLoad, post(), fakeClient, moduleWithLoad, post(), rpcRows, moduleWithLoad

### Community 188 - "types/index.ts"
Cohesion: 0.05
Nodes (60): CandidateStagePill(), STAGE_STYLES, PEOPLE_EMAIL_PURPOSE_LABELS, PEOPLE_EMAIL_TONE_LABELS, assigneeOptionLabel(), JobCandidatesRank(), confirmBulkMove(), RankRow() (+52 more)

### Community 189 - "people_email_schema.test.ts"
Cohesion: 0.29
Nodes (4): file, migrationFiles, migrationsDir, sql

### Community 190 - "n8n-job-tokens.ts"
Cohesion: 0.15
Nodes (15): consumeN8nJobToken(), ConsumeN8nJobTokenResult, ConsumeRpcRow, hashToken(), issueN8nJobToken(), IssueN8nJobTokenOptions, N8nJobTokenBindings, N8nJobTokenClaims (+7 more)

### Community 191 - "gmail_backfill.test.ts"
Cohesion: 0.28
Nodes (7): assert(), forwards, moduleWithLoad, post(), Row, run(), store

### Community 192 - "embed.ts"
Cohesion: 0.14
Nodes (30): deletePeopleSummaryForSource(), upsertPeopleSummaryEmbedding(), upsertPeopleSummaryEmbeddings(), PeopleEmbedCtx, schedule(), scheduleCandidateSummaryEmbed(), scheduleEmployeeSummaryEmbed(), scheduleJobSummaryEmbed() (+22 more)

### Community 193 - "Nexus OS — Launch-Readiness Report (2026-07-15)"
Cohesion: 0.22
Nodes (8): A. Security audit, B. Vector DB & RAG pipeline, C. Project review, D. Repo cleanup (done in this pass), Nexus OS — Launch-Readiness Report (2026-07-15), Reported — recommended, NOT changed (database / architecture), Verdict: CONDITIONAL GO, What's already right

### Community 194 - "00 · Establish the baseline"
Cohesion: 0.33
Nodes (5): 00 · Establish the baseline, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 195 - "CandidateCsvImport.tsx"
Cohesion: 0.16
Nodes (19): ACTION_STYLES, CandidateCsvImport(), close(), onFile(), onImport(), onRefreshPreview(), reset(), runPreview() (+11 more)

### Community 196 - "01 · Integrate and verify the existing follow-up worker"
Cohesion: 0.33
Nodes (5): 01 · Integrate and verify the existing follow-up worker, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 197 - "rate_limit_durable.test.ts"
Cohesion: 0.22
Nodes (5): fakeClient, moduleWithLoad, RpcCall, rpcCalls, rpcResponse

### Community 198 - "ref_node_module"
Cohesion: 0.14
Nodes (9): moduleWithLoad, post(), Row, store, assert(), fakeClient, main(), moduleWithLoad (+1 more)

### Community 199 - "Manual actions — what the founder/operator must do by hand"
Cohesion: 0.22
Nodes (6): 1. Environment variables (Vercel / hosting), 2. Supabase — already applied via MCP (verify only), 3. n8n (instance `knurdz3o.app.n8n.cloud`), 5. Product/architecture decisions waiting on you, 6. New features shipped in this pass (nothing to do — just awareness), Manual actions — what the founder/operator must do by hand

### Community 200 - "02 · Move the People matching timer"
Cohesion: 0.33
Nodes (5): 02 · Move the People matching timer, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 201 - "leads/route.ts"
Cohesion: 0.16
Nodes (16): boundedString(), CONVERSATION_SOURCES, dynamic, pickAllowed(), POST(), POST_STATUSES, boundedString(), dynamic (+8 more)

### Community 202 - "03 · Move the daily report timer"
Cohesion: 0.33
Nodes (5): 03 · Move the daily report timer, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 203 - "04 · Fix inbound message identity and durable claims"
Cohesion: 0.33
Nodes (5): 04 · Fix inbound message identity and durable claims, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 204 - "05 · Port conversation intake"
Cohesion: 0.33
Nodes (5): 05 · Port conversation intake, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 205 - "06 · Port classification and lead routing"
Cohesion: 0.33
Nodes (5): 06 · Port classification and lead routing, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 206 - "posts/types.ts"
Cohesion: 0.16
Nodes (17): dynamic, PostsPage(), CaptionSectionProps, Filter, PostStatusBoard(), PostStatusBoardProps, PostsWorkspace(), View (+9 more)

### Community 207 - "07 · Port reply drafting and rescue decisions"
Cohesion: 0.33
Nodes (5): 07 · Port reply drafting and rescue decisions, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 208 - "08 · Replace inbound replay and Meta dispatch"
Cohesion: 0.33
Nodes (5): 08 · Replace inbound replay and Meta dispatch, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 209 - "09 · Make Gmail sync resumable"
Cohesion: 0.33
Nodes (5): 09 · Make Gmail sync resumable, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 210 - "package.json"
Cohesion: 0.07
Nodes (26): name, private, version, autoprefixer, clsx, date-fns, eslint, eslint-config-next (+18 more)

### Community 211 - "e2e_live_hop.ts"
Cohesion: 0.24
Nodes (7): dotenv, assert(), ids, insert(), main(), supabase, WEBHOOK_BASE

### Community 212 - "sync.ts"
Cohesion: 0.21
Nodes (11): defaultMailboxSyncDeps, MailboxSyncDeps, SyncCredentialRow, WorkspaceSyncOutcome, CredRow, fakeSupabase(), GOOD_CRED, messageFixture() (+3 more)

### Community 213 - "clean_n8n_export.js"
Cohesion: 0.33
Nodes (5): exportDoc, fs, payload, [rawPath, outPath, liveIdArg], stripSecrets()

### Community 214 - "store.ts"
Cohesion: 0.11
Nodes (27): dynamic, POST(), safeFileName(), summarizeSession(), J1 — Embed People summaries (and read that kind), ACCEPTED_DOC_EXTENSIONS, ACCEPTED_DOC_MIME_TYPES, extensionOf() (+19 more)

### Community 215 - "provider.ts"
Cohesion: 0.10
Nodes (32): buildUserPayload(), classifyMessage(), ClassifyMessageParams, ClassifyMessageResponse, MOCK_CLASSIFICATION, parseClassification(), cache, loadPrompt() (+24 more)

### Community 216 - "webhook/route.ts"
Cohesion: 0.12
Nodes (27): asObject(), ExtractedMessage, extractMessages(), items(), JsonObject, MetaBodyTooLarge, providerId(), readRawMetaBody() (+19 more)

### Community 217 - "people_candidates_api.test.ts"
Cohesion: 0.14
Nodes (9): auditEventsTable, AuthMode, candidatesTable, check(), moduleWithLoad, patchOne(), post(), resetState() (+1 more)

### Community 218 - "10 · Move historical Gmail import"
Cohesion: 0.33
Nodes (5): 10 · Move historical Gmail import, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 219 - "test-imap/route.ts"
Cohesion: 0.08
Nodes (41): Body, dynamic, MailboxSettings, POST(), readImapSettings(), readSmtpSettings(), runtime, testSmtp() (+33 more)

### Community 220 - "meta/status/route.ts"
Cohesion: 0.40
Nodes (4): META_PLATFORMS, dynamic, GET(), runtime

### Community 221 - "11 · Move generic mailbox sync and retire duplicate intake triggers"
Cohesion: 0.33
Nodes (5): 11 · Move generic mailbox sync and retire duplicate intake triggers, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 222 - "12 · Make approval and outbound enqueue atomic"
Cohesion: 0.33
Nodes (5): 12 · Make approval and outbound enqueue atomic, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 223 - "13 · Make outbound delivery recoverable"
Cohesion: 0.33
Nodes (5): 13 · Make outbound delivery recoverable, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 224 - "14 · Create durable social publication jobs"
Cohesion: 0.33
Nodes (5): 14 · Create durable social publication jobs, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 225 - "approval_route.test.ts"
Cohesion: 0.18
Nodes (6): conversationsTable, draftsTable, moduleWithLoad, outboundJobsTable, patch(), Row

### Community 226 - "Launch activation runbook"
Cohesion: 0.22
Nodes (9): 1. Pre-secret gate (no production credentials), 2. Supabase migrations, 3. App host environment variables, 4. n8n variables and credential cleanup, 5. OpenAI activation, 6. Google Gmail (live send), 7. Meta (after App Review), Launch activation runbook (+1 more)

### Community 227 - "route_reference.test.mjs"
Cohesion: 0.20
Nodes (7): apiRoutes, __dirname, middlewareSrc, root, settingsSrc, uiPages, watchedDirs

### Community 228 - "15 · Port Facebook publishing"
Cohesion: 0.33
Nodes (5): 15 · Port Facebook publishing, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 229 - "16 · Port Instagram publishing"
Cohesion: 0.33
Nodes (5): 16 · Port Instagram publishing, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 230 - "17 · Port X publishing"
Cohesion: 0.33
Nodes (5): 17 · Port X publishing, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 231 - "18 · Port LinkedIn publishing"
Cohesion: 0.33
Nodes (5): 18 · Port LinkedIn publishing, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 232 - "20 · Make failed and missing runs visible"
Cohesion: 0.33
Nodes (5): 20 · Make failed and missing runs visible, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 233 - "prepare_n8n_deploy_payload.mjs"
Cohesion: 0.22
Nodes (7): __dirname, exportsDir, LIVE_IDS, payload, raw, root, SUPABASE_CRED

### Community 234 - "21 · Rehearse cutover and rollback"
Cohesion: 0.33
Nodes (5): 21 · Rehearse cutover and rollback, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 235 - "22 · Remove n8n from the project"
Cohesion: 0.33
Nodes (5): 22 · Remove n8n from the project, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 236 - "backfill-jobs.ts"
Cohesion: 0.40
Nodes (5): backfillAfterDate(), DEFAULT_BACKFILL_DAYS, enqueueGmailBackfillJob(), GmailBackfillJob, GmailBackfillJobStatus

### Community 237 - "meta/credentials.ts"
Cohesion: 0.40
Nodes (5): CredentialRow, MetaCredentialError, MetaCredentialResult, ResolvedMetaCredential, MetaPlatform

### Community 238 - "publication-jobs.ts"
Cohesion: 0.40
Nodes (4): PublicationAdapter, PublicationJob, PublicationOutcome, PlatformCaption

### Community 239 - "Native intake rollout"
Cohesion: 0.40
Nodes (4): Native intake rollout, Switch ownership and roll back, Verify in staging, What gets saved

### Community 240 - "uuid"
Cohesion: 0.50
Nodes (4): ifKeepNode(), sticky(), switchNode(), uuid()

### Community 245 - "rateLimit"
Cohesion: 0.04
Nodes (112): dynamic, GET(), dynamic, GET(), UsageRow, DELETE(), GET(), dynamic (+104 more)

## Knowledge Gaps
- **1683 isolated node(s):** `next/core-web-vitals`, `next/typescript`, `dynamic`, `UsageRow`, `dynamic` (+1678 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1995 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **32 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `next` connect `next` to `api/conversations/route.ts`, `social/helpers.ts`, `fetchers.ts`, `cn`, `settings/route.ts`, `candidate-jobs.ts`, `callback/handler.ts`, `employee-csv.ts`, `meta/connect/route.ts`, `gmail-backfill/route.ts`, `background-jobs.ts`, `requireSchedulerToken`, `JobForm.tsx`, `ai.ts`, `local-dev-signup/route.ts`, `AnimatedHeading`, `react`, `actions/[id]/route.ts`, `inbound-events.ts`, `AppShell.tsx`, `PricingSection.tsx`, `types/index.ts`, `signup/page.tsx`, `StepAccount.tsx`, `utils.ts`, `middleware.ts`, `leads/route.ts`, `CandidatesList.tsx`, `meta/callback/route.ts`, `package.json`, `webhook/route.ts`, `login/page.tsx`, `test-imap/route.ts`, `meta/status/route.ts`, `channel-sender.ts`, `CaptionSection.tsx`, `publish/route.ts`, `rateLimit`, `employees.ts`, `api-security.ts`?**
  _High betweenness centrality (0.201) - this node is a cross-community bridge._
- **Why does `server-only` connect `server-only` to `match-worker.ts`, `email-follow-up.ts`, `candidates.ts`, `social/helpers.ts`, `people-propose.ts`, `candidate-jobs.ts`, `employee-csv.ts`, `gmail-backfill/route.ts`, `mailbox/credentials.ts`, `draft-email.ts`, `writeAuditEvent`, `imap.ts`, `requireSchedulerToken`, `background-jobs.ts`, `ai.ts`, `local-dev-signup/route.ts`, `people-explain.ts`, `chat/openai.ts`, `inbound-events.ts`, `analyst-context.ts`, `candidate-csv.ts`, `people-tools.ts`, `worker.ts`, `n8n-job-tokens.ts`, `embed.ts`, `email-transport.ts`, `package.json`, `sync.ts`, `store.ts`, `provider.ts`, `daily-buyback.ts`, `channel-sender.ts`, `backfill-jobs.ts`, `publication-jobs.ts`, `email-drafts.ts`, `jobs.ts`, `employees.ts`, `api-security.ts`?**
  _High betweenness centrality (0.115) - this node is a cross-community bridge._
- **Why does `forwardInboundToN8n()` connect `inbound-events.ts` to `channel-sender.ts`, `sync.ts`, `gmail-backfill/route.ts`, `Milestones`, `webhook/route.ts`?**
  _High betweenness centrality (0.086) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `rateLimit()` (e.g. with `Autopilot entry point (task 1.5)` and `Executor request contract`) actually correct?**
  _`rateLimit()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **Are the 5 inferred relationships involving `requireApiTenantContext()` (e.g. with `16. Locked decisions (do not re-ask)` and `A1 — Append-only audit log`) actually correct?**
  _`requireApiTenantContext()` has 5 INFERRED edges - model-reasoned connections that need verification._
- **What connects `next/core-web-vitals`, `next/typescript`, `dynamic` to the rest of the system?**
  _1683 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `match-worker.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.11904761904761904 - nodes in this community are weakly interconnected._