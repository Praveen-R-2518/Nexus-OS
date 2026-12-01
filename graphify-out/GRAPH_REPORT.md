# Graph Report - Nexus-OS  (2026-12-01)

## Corpus Check
- 667 files · ~610,147 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 10 file(s) not represented in the graph (top: .mdc 3, .woff 2, .log 1)

## Summary
- 4730 nodes · 11785 edges · 247 communities (214 shown, 33 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 198 edges (avg confidence: 0.87)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `48062180`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- match-worker.ts
- email-follow-up.ts
- scripts
- tenant_intake_mapping.test.mjs
- multi_channel_normalizer.js
- Reply Generation Prompt (GPT-4o)
- from-source.ts
- csv/index.ts
- social/callback/route.ts
- compilerOptions
- autopilot_send.test.ts
- PipelineFlow.tsx
- people-propose.ts
- PeopleEmailComposer.tsx
- build_n8n_workflow_exports.js
- SettingsView.tsx
- 12. Partitions (copy-paste prompts)
- settings/route.ts
- candidate-jobs.ts
- callback/handler.ts
- employee-csv.ts
- system-prompt.ts
- ChartBlock.tsx
- gmail-sync/handler.ts
- email-draft.ts
- score.ts
- audit.test.ts
- test-imap/route.ts
- gmail-backfill/route.ts
- components.json
- Spinner
- supabase_auth_email_config.js
- JobForm.tsx
- jsonError
- dashboardData.ts
- check-email/route.ts
- people-explain.ts
- chat/openai.ts
- chat_analyst.test.ts
- customers/page.tsx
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
- cn
- InviteManager.tsx
- analyst-context.ts
- Nexus OS — Operating Layer & People Intelligence
- ref_node_fs
- people-tools.ts
- content.ts
- worker.ts
- useRealtimeData.ts
- followups_drain.test.ts
- StepPayment.tsx
- csv/parse.ts
- member4_classification_tests.js
- test-buy-back-report.mjs
- StepAccount.tsx
- native-outbound.ts
- graphify in Nexus OS (and any repo)
- approval/page.tsx
- middleware.ts
- next
- ref_fs
- route-lane.ts
- extends
- ensure-graphify.sh
- CandidateForm.tsx
- candidates.ts
- conversations-query.ts
- graphify.sh
- gmail/send.ts
- Buy-Back Report Prompt
- meta/callback/route.ts
- Configure staging
- EmployeesList.tsx
- meta_routing.test.ts
- Milestones
- seed_demo_inbox.ts
- AuthSplitLayout.tsx
- New Gmail Implementation
- devDependencies
- send_reply.test.ts
- next.config.mjs
- Channel Sender — Approval-to-Send Contract
- Tenant model unification ADR
- people_employees_csv.test.ts
- requireSchedulerToken
- Nexus OS — Revenue Command Center
- Navy Blue + Green Accent Palette
- approval/route.ts
- gmail_sync.test.ts
- n8n environment variables
- postcss.config.mjs
- Configuration
- meta_send.test.ts
- chat_people_tools.test.ts
- ReviewSubmit.tsx
- chat_proposed_actions.test.ts
- publish/route.ts
- Build checklist
- people_match_worker.test.ts
- email-drafts.ts
- b
- jobs.ts
- signup/page.tsx
- 2. Verdict on the incoming 12-phase plan
- people_schema.test.ts
- login/page.tsx
- AnimatedHeading
- timeseries.ts
- scoring-weights.ts
- 5. People domain model (minimal, extensible)
- people_n8n_drain.test.ts
- employees.ts
- readJsonObjectWithLimit
- people_candidates_csv.test.ts
- chat_prompt_injection.test.ts
- Test Results — Classification Prompt v1
- Getting Started
- Usage
- Development Guide
- CaptionSection
- Features
- BrandAssetPicker.tsx
- api/conversations/route.ts
- social_oauth_state.test.ts
- createSupabaseBrowserClient
- AppWindow.tsx
- channel-sender.ts
- wf2_tenant_contract.test.ts
- Meta Unified Inbox
- Migration notes — drift sync (Task 3.1, Member 3)
- @supabase/supabase-js
- EmployeeCsvImport.tsx
- people_candidate_jobs_api.test.ts
- stepDiagrams.tsx
- meta/send.ts
- StepWorkspace.tsx
- drafts/[id]/route.ts
- Classification Prompt v1 Test Results (5/5 PASS)
- email-transport.ts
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
- sol-migration/README.md
- n8n/followups/drain/route.ts
- send_e2e.integration.ts
- AppShell.tsx
- local-dev-signup/route.ts
- writeAuditEvent
- pdf-parse.d.ts
- candidate-csv.ts
- ref_node_module
- launch_workspace_rpc.test.mjs
- drain.ts
- migration_order.test.mjs
- rate_limit_durable.test.ts
- fetchers.ts
- ref_node_path
- n8n-job-tokens.ts
- gmail_backfill.test.ts
- embed.ts
- Nexus OS — Launch-Readiness Report (2026-07-15)
- 00 · Establish the baseline
- CandidateCsvImport
- 01 · Integrate and verify the existing follow-up worker
- generate-favicons.mjs
- internal_leads.test.ts
- Manual actions — what the founder/operator must do by hand
- 02 · Move the People matching timer
- inbound_record.test.ts
- 03 · Move the daily report timer
- 04 · Fix inbound message identity and durable claims
- 05 · Port conversation intake
- 06 · Port classification and lead routing
- CaptionSection.tsx
- 07 · Port reply drafting and rescue decisions
- 08 · Replace inbound replay and Meta dispatch
- 09 · Make Gmail sync resumable
- package.json
- e2e_live_hop.ts
- sync.ts
- clean_n8n_export.js
- store.ts
- server-only
- webhook/route.ts
- people_candidates_api.test.ts
- 10 · Move historical Gmail import
- credential-secret.ts
- EmployeeCreate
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
- WF4 follow-up scheduler
- 19 · Verify creative workflows already run in the app
- publication-adapters.ts
- Native intake rollout
- uuid
- check_signup_backend.js
- status.ts
- NexusOS workflow migration tasks for GPT‑6.2 Sol
- rateLimit
- Deployment

## God Nodes (most connected - your core abstractions)
1. `rateLimit()` - 143 edges
2. `cn()` - 143 edges
3. `next` - 138 edges
4. `readJsonObjectWithLimit()` - 113 edges
5. `requireApiTenantContext()` - 103 edges
6. `createServerClient()` - 99 edges
7. `react` - 97 edges
8. `jsonError()` - 95 edges
9. `scripts` - 87 edges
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

## Communities (247 total, 33 thin omitted)

### Community 0 - "match-worker.ts"
Cohesion: 0.12
Nodes (33): jobOwnerFilter(), refreshLock(), requeueExplainContinuation(), setProgress(), buildAiExplanationErrorPatch(), applicationEmbedInput(), buildCandidateJobPatch(), buildProgressSnapshot() (+25 more)

### Community 1 - "email-follow-up.ts"
Cohesion: 0.13
Nodes (31): PeopleEmailOk, applyCandidateStageFollowUp(), applyEmploymentFollowUp(), applyFollowUp(), CandidateJobFollowRow, candidateJobProposal(), CONTACTABLE_STAGES, employeeProposal() (+23 more)

### Community 2 - "scripts"
Cohesion: 0.02
Nodes (87): scripts, build, check:auth-email, check:signup-backend, dev, fix:auth-email, graphify, graphify:ensure (+79 more)

### Community 3 - "tenant_intake_mapping.test.mjs"
Cohesion: 0.06
Nodes (39): buildLookupPath(), buildLookupUrl(), isUuid(), requireTeamId(), detectMetaMessagingPlatformFromBody(), extractBearerFromHeaders(), extractFacebookPageId(), extractGmailDestinationMailbox() (+31 more)

### Community 4 - "multi_channel_normalizer.js"
Cohesion: 0.06
Nodes (55): 10. How to re-run (manual), 1. Preflight, 2. TC1 — New lead (webhook / Gmail-shaped payload), 3. TC2 — Real Gmail / IMAP, 4. TC3 — Existing lead append, 5. TC4 — Noise drop (short pleasantry), 6. TC5 — Edge payload (HTML-only + bare `from` email), 7. Post–Gmail Warning Fix verification (2026-05-16) (+47 more)

### Community 5 - "Reply Generation Prompt (GPT-4o)"
Cohesion: 0.67
Nodes (3): Classification Prompt (GPT-4o), Reply Generation Prompt (GPT-4o), WF2 AI Classification Workflow

### Community 6 - "from-source.ts"
Cohesion: 0.05
Nodes (83): ensureCandidateJobLink(), isUniqueCandidateJobConflict(), attachToJob(), BODY_KEYS, fail(), findExistingGithubCandidate(), FromSourceOk, githubFetchStatus() (+75 more)

### Community 7 - "csv/index.ts"
Cohesion: 0.09
Nodes (43): CSV_DEFAULT_MAX_BYTES, applyUnmappedDefaults(), CoerceErr, coerceField(), CoerceOk, collectRowErrors(), countSummary(), CsvImportFileError (+35 more)

### Community 8 - "social/callback/route.ts"
Cohesion: 0.19
Nodes (22): appUrl(), dynamic, exchangeCode(), GET(), runtime, settingsRedirect(), TokenResult, dynamic (+14 more)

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
Cohesion: 0.09
Nodes (55): ActionRow, asString(), boundSessionId(), cancelProposedAction(), confirmEmployment(), confirmPipeline(), confirmProposedAction(), DESTRUCTIVE_STATUSES (+47 more)

### Community 13 - "PeopleEmailComposer.tsx"
Cohesion: 0.13
Nodes (24): dynamic, PeopleEmailPage(), PEOPLE_EMAIL_PURPOSE_LABELS, PEOPLE_EMAIL_TONE_LABELS, factsFromText(), isRecipientType(), PeopleEmailComposer(), handleGenerate() (+16 more)

### Community 14 - "build_n8n_workflow_exports.js"
Cohesion: 0.07
Nodes (19): buildInboundFinalizePayloadJs, connGmail, dedupDecision, dedupLookupQuery, emailTrigger, fs, gmailWebhook, n8nLogic (+11 more)

### Community 15 - "SettingsView.tsx"
Cohesion: 0.07
Nodes (46): dynamic, ProfilePage(), ChatUsageToolbar(), formatTokens(), VisualToggle(), MailboxConnectForm(), Preset, PRESETS (+38 more)

### Community 16 - "12. Partitions (copy-paste prompts)"
Cohesion: 0.08
Nodes (25): 12. Partitions (copy-paste prompts), A1 — Append-only audit log, A2 — People schema + RLS, B1 — Employee service + API, B2 — Employee UI + nav, B3 — Shared CSV parser (pure), B4 — Employee CSV import/export, C1 — Jobs API + UI (+17 more)

### Community 17 - "settings/route.ts"
Cohesion: 0.10
Nodes (28): applyChannelPatch(), APPROVAL_MODES, billingPeriodBounds(), CHANNEL_ACTIONS, CHANNEL_TARGETS, ChannelPatch, COMMON_TIMEZONES, dynamic (+20 more)

### Community 18 - "candidate-jobs.ts"
Cohesion: 0.11
Nodes (42): applyPipelineUpdate(), assertTeamAssignee(), BULK_STAGE_MAX_IDS, BulkStageOk, bulkUpdateCandidateJobStage(), CandidateJobJoinRow, CandidateJobOk, CandidateJoinRow (+34 more)

### Community 19 - "callback/handler.ts"
Cohesion: 0.07
Nodes (43): absoluteRedirect(), defaultGmailCallbackDeps, errorRedirect(), GmailCallbackDeps, GoogleTokenResponse, GoogleUserInfo, handleGmailOAuthCallback(), logStageError() (+35 more)

### Community 20 - "employee-csv.ts"
Cohesion: 0.12
Nodes (31): CSV_IMPORT_MAX_ROWS, CsvColumnMapping, CsvImportSummary, formatCsvImportSummary(), applyPlannedRow(), bodyFromPlannedRow(), collectErrors(), EMPLOYEE_CSV_MAX_ROWS (+23 more)

### Community 21 - "system-prompt.ts"
Cohesion: 0.13
Nodes (18): AnalystContext, AnalystSnapshot, BusinessContext, emptySnapshot(), DEFAULT_ANALYST_PERSONA, ALWAYS_RULES, AnalystPromptOptions, buildAnalystSystemPrompt() (+10 more)

### Community 22 - "ChartBlock.tsx"
Cohesion: 0.14
Nodes (21): BarChart(), ChartBlock(), DONUT_COLORS, DonutChart(), formatValue(), Legend(), LineChart(), niceMax() (+13 more)

### Community 23 - "gmail-sync/handler.ts"
Cohesion: 0.11
Nodes (24): defaultGmailSyncDeps, GmailSyncDeps, SyncCredentialRow, WorkspaceSyncOutcome, decodeBase64Url(), DEFAULT_BATCH_SIZE, extractPlainText(), fetchGmailMessage() (+16 more)

### Community 24 - "email-draft.ts"
Cohesion: 0.09
Nodes (23): boundOptionalString(), boundStringList(), EMAIL_DRAFT_PROMPT_FILE, EMAIL_DRAFT_PROMPT_VERSION, EmailDraftBusiness, EmailDraftFields, EmailDraftInput, EmailDraftMetadata (+15 more)

### Community 25 - "score.ts"
Cohesion: 0.13
Nodes (32): assertValidWeights(), buildComponent(), candidateHasSkill(), candidateSeniorityText(), clamp(), experienceUnevaluable(), insufficientReason(), jobHasExperienceBounds() (+24 more)

### Community 26 - "audit.test.ts"
Cohesion: 0.15
Nodes (9): auditFile, baseEvent, fakeClient, inserted, migrationFiles, migrationsDir, moduleWithLoad, Row (+1 more)

### Community 27 - "test-imap/route.ts"
Cohesion: 0.11
Nodes (25): Body, dynamic, MailboxSettings, POST(), readImapSettings(), readSmtpSettings(), runtime, testSmtp() (+17 more)

### Community 28 - "gmail-backfill/route.ts"
Cohesion: 0.06
Nodes (47): dynamic, POST(), runtime, runGmailSync(), dynamic, POST(), runtime, boundedString() (+39 more)

### Community 29 - "components.json"
Cohesion: 0.11
Nodes (17): aliases, components, hooks, lib, ui, utils, iconLibrary, rsc (+9 more)

### Community 30 - "Spinner"
Cohesion: 0.12
Nodes (25): AssistantBody(), ChatMessage, ChatPage(), ChatRole, decodeSourcesHeader(), KnowledgeSource, SOURCE_KIND_LABEL, SUGGESTIONS (+17 more)

### Community 31 - "supabase_auth_email_config.js"
Cohesion: 0.31
Nodes (16): analyzeConfig(), buildPatchPayload(), check(), expectedRedirects(), main(), managementRequest(), normalizeOrigin(), parseBoolEnv() (+8 more)

### Community 32 - "JobForm.tsx"
Cohesion: 0.09
Nodes (29): dynamic, NewJobPage(), JOB_STATUS_LABELS, REMOTE_POLICY_LABELS, SCORING_WEIGHT_LABELS, JobCreate(), handleSubmit(), emptyToNull() (+21 more)

### Community 33 - "jsonError"
Cohesion: 0.09
Nodes (49): dynamic, fromService(), POST(), RouteContext, dynamic, fromService(), GET(), dynamic (+41 more)

### Community 34 - "dashboardData.ts"
Cohesion: 0.14
Nodes (10): ConversationRow, DailyReportRow, DashboardSnapshot, emptyDashboardSnapshot, errorMessages(), fetchDashboardSnapshot(), FollowupRow, LeadRow (+2 more)

### Community 35 - "check-email/route.ts"
Cohesion: 0.21
Nodes (13): dynamic, isValidEmail(), normalizeEmail(), POST(), runtime, isMissingStatusRpc(), normalizeStatus(), resolveSignupEmailStatus() (+5 more)

### Community 36 - "people-explain.ts"
Cohesion: 0.10
Nodes (26): ExplainMatchScoreFailure, ExplainMatchScoreParams, ExplainMatchScoreResult, ExplainMatchScoreSuccess, MOCK_EXPLANATION, parseModelJson(), AI_EXPLANATION_PATCH_KEYS, boundString() (+18 more)

### Community 37 - "chat/openai.ts"
Cohesion: 0.15
Nodes (19): ChatTurn, finalizedToolCalls(), ingestToolDelta(), LoopMessage, OpenAiToolCall, openaiToolsForLane(), resolveModel(), runPeopleChatTool() (+11 more)

### Community 38 - "chat_analyst.test.ts"
Cohesion: 0.16
Nodes (11): cmp(), fakeTokens, Filter, makeFakeClient(), exec(), matches(), moduleWithLoad, pick() (+3 more)

### Community 39 - "customers/page.tsx"
Cohesion: 0.12
Nodes (23): CustomersPage(), initialsOf(), DocLink, DocSection, DocsPage(), quickStart, sections, PricingPage() (+15 more)

### Community 40 - "react"
Cohesion: 0.07
Nodes (52): CandidateDetailPage(), dynamic, CandidatesPage(), dynamic, dynamic, JobDetailPage(), dynamic, JobsPage() (+44 more)

### Community 41 - "people_employees_api.test.ts"
Cohesion: 0.14
Nodes (9): auditEventsTable, AuthMode, check(), employeesTable, moduleWithLoad, patchOne(), post(), resetState() (+1 more)

### Community 42 - "dependencies"
Cohesion: 0.09
Nodes (23): dependencies, clsx, date-fns, dotenv, framer-motion, imap, imapflow, lucide-react (+15 more)

### Community 43 - "data.ts"
Cohesion: 0.26
Nodes (12): SocialOAuthState, composeCaptionWithHashtags(), scheduledPostApprovalFields(), buildStoragePath(), captionsFromText(), extensionOf(), PostDraftInput, PostEditInput (+4 more)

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
Cohesion: 0.12
Nodes (21): clampInt(), dynamic, POST(), runtime, applyReplayOutcome(), fetchStuckInboundEvents(), FetchStuckInboundEventsOptions, InboundEventStatus (+13 more)

### Community 50 - "inbound_events_idempotency.test.ts"
Cohesion: 0.20
Nodes (6): fakeClient, moduleWithLoad, post(), Row, sign(), store

### Community 51 - "PricingSection.tsx"
Cohesion: 0.20
Nodes (13): AuthMode, LandingBillingToggle(), AnimatedHeadingProps, RevealProps, SectionProps, DURATION, EASE, EASE_IN (+5 more)

### Community 52 - "cn"
Cohesion: 0.05
Nodes (72): churnDraftTag(), DashboardPage(), FeedSkeleton(), hotLeadDraftTag(), isDraftPipelineReady(), MetricsSkeletonRow(), SideCardSkeleton(), TIMESERIES_RANGES (+64 more)

### Community 53 - "InviteManager.tsx"
Cohesion: 0.13
Nodes (22): dynamic, TeamPage(), CopyLinkButton(), copy(), InviteManager(), submit(), STATUS_STYLES, StatusPill() (+14 more)

### Community 54 - "analyst-context.ts"
Cohesion: 0.10
Nodes (31): 4. Target architecture (fits this repo), G1 — Read-only People snapshot in Chat, aggregatePeopleSnapshot(), aggregateSnapshot(), buildAnalystContext(), BusinessRow, CandidateJobRow, CandidateRow (+23 more)

### Community 55 - "Nexus OS — Operating Layer & People Intelligence"
Cohesion: 0.12
Nodes (15): 10. Partition tracker, 11. Shared agent contract (paste at the top of every partition), 13. Future partitions (do not run until Wave 1 is done), 14. Testing strategy, 15. Human actions (not agent), 16. Locked decisions (do not re-ask), 1. Product thesis (keep this), 6. Scoring contract (D2–D4) (+7 more)

### Community 56 - "ref_node_fs"
Cohesion: 0.25
Nodes (4): file, migrationFiles, migrationsDir, sql

### Community 57 - "people-tools.ts"
Cohesion: 0.16
Nodes (22): CandidateToolRow, EmployeeToolRow, errJson(), executePeopleReadTool(), listJobPipelineTool(), parseArgsObject(), parseBoundedQuery(), parseEmploymentStatus() (+14 more)

### Community 58 - "content.ts"
Cohesion: 0.10
Nodes (22): ChannelTile(), Row(), ICONS, MicroLoop(), ACCENT_SOFT, ACCENT_VAR, CHANNELS, FAQ_SECTION (+14 more)

### Community 59 - "worker.ts"
Cohesion: 0.10
Nodes (28): dynamic, maxDuration, POST(), runtime, ClassificationResult, upsertConversationEmbedding(), classifyInboundDecision(), intents (+20 more)

### Community 60 - "useRealtimeData.ts"
Cohesion: 0.48
Nodes (5): CommandCenter(), RealtimeConversation, RealtimeLead, useRealtimeConversations(), useRealtimeLeads()

### Community 61 - "followups_drain.test.ts"
Cohesion: 0.14
Nodes (18): CONVERSATION, LEAD, main(), migration(), OTHER_CONVERSATION, OTHER_TEAM, OTHER_WORKSPACE, request() (+10 more)

### Community 62 - "StepPayment.tsx"
Cohesion: 0.11
Nodes (19): TierCard(), BillingToggle(), BillingToggleProps, PricingTierCard(), PricingTierCardProps, planTitle(), StepPayment(), StepPaymentProps (+11 more)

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
Cohesion: 0.19
Nodes (16): FormInput(), canUseLocalDevSignupFallback(), isEmailDeliveryError(), isRateLimitError(), LocalDevSignupResponse, logSupabaseAuthEmailError(), mapSignUpError(), normalizeSignupEmail() (+8 more)

### Community 67 - "native-outbound.ts"
Cohesion: 0.17
Nodes (12): OutboundSender, Job, processNativeOutboundJob(), reconcile(), rfcMessageId(), runNativeOutbound(), services, pg (+4 more)

### Community 68 - "graphify in Nexus OS (and any repo)"
Cohesion: 0.33
Nodes (5): Commands (use the wrapper in agents), graphify in Nexus OS (and any repo), Install CLI (once per machine), New repo checklist, Per-repo bootstrap

### Community 69 - "approval/page.tsx"
Cohesion: 0.06
Nodes (59): ApprovalFilter, ApprovalPage(), handleApprove(), handleReject(), optimisticallyMoveDraft(), DraftItem, draftStatusLabel(), fallbackConversation() (+51 more)

### Community 70 - "middleware.ts"
Cohesion: 0.40
Nodes (5): config, isProtectedPath(), middleware(), PROTECTED_PREFIXES, @supabase/auth-helpers-nextjs

### Community 71 - "next"
Cohesion: 0.04
Nodes (42): dynamic, GET(), dynamic, GET(), RouteContext, dynamic, GET(), runtime (+34 more)

### Community 72 - "ref_fs"
Cohesion: 0.33
Nodes (4): fs, loadEnvLocal(), main(), path

### Community 73 - "route-lane.ts"
Cohesion: 0.13
Nodes (22): CHAT_LANES, ChatLane, ChatLaneHistoryTurn, classifyMessage(), countHits(), isGreeting(), MessageClass, normalize() (+14 more)

### Community 74 - "extends"
Cohesion: 0.50
Nodes (3): extends, next/core-web-vitals, next/typescript

### Community 76 - "CandidateForm.tsx"
Cohesion: 0.13
Nodes (20): dynamic, NewCandidatePage(), STATUS_STYLES, CandidateCreate(), handleSubmit(), CandidateForm(), buildBody(), handleSubmit() (+12 more)

### Community 77 - "candidates.ts"
Cohesion: 0.14
Nodes (36): AUDIT_DIFF_KEYS, auditDiff(), auditSnapshot(), boundedString(), CandidateListOk, CandidateOk, CREATE_FIELDS, createBodyFromNormalized() (+28 more)

### Community 80 - "gmail/send.ts"
Cohesion: 0.21
Nodes (10): RFC-822, Sandbox transport (task 1.6), Transport abstraction & the read-only-scope limitation, buildRawMessage(), findGmailSentMessage(), GmailSendError, headerSafe(), SendEmailParams (+2 more)

### Community 82 - "meta/callback/route.ts"
Cohesion: 0.08
Nodes (40): absoluteRedirect(), dynamic, errorRedirect(), exchangeCodeForToken(), exchangeLongLivedToken(), fetchPageAccounts(), fetchWaPhoneNumberId(), GET() (+32 more)

### Community 84 - "Configure staging"
Cohesion: 0.18
Nodes (9): Configure staging, Delivery handover, Intake handover, Native mailbox intake and delivery, Social queue handover, Verify locally, Activate each publisher, Native publishing and creative workflows (+1 more)

### Community 85 - "EmployeesList.tsx"
Cohesion: 0.11
Nodes (26): dynamic, PeoplePage(), EmployeeForm(), buildBody(), handleSubmit(), save(), EmployeeFormProps, emptyToNull() (+18 more)

### Community 86 - "meta_routing.test.ts"
Cohesion: 0.12
Nodes (13): fakeClient, fbFixture, fixturesDir, forwards, here, igFixture, moduleWithLoad, post() (+5 more)

### Community 87 - "Milestones"
Cohesion: 0.14
Nodes (13): 0. Establish the baseline, 1. Build and prove the first workflow: due follow-ups, 2. Move remaining independent timers, 3. Rebuild the inbound chain, then move sync and replay, 4. Replace approval sends and outbound recovery, 5. Replace social publication; retire obsolete workflows, 6. Prove independence and retire n8n, Architecture (+5 more)

### Community 88 - "seed_demo_inbox.ts"
Cohesion: 0.21
Nodes (12): dotenv, DEMO_ROWS, DemoRow, fail(), leadIntentFromDemo(), leadRiskScore(), leadUrgency(), main() (+4 more)

### Community 89 - "AuthSplitLayout.tsx"
Cohesion: 0.22
Nodes (9): AuthAmbientField(), AuthBrandPanel(), AuthModeToggle(), AuthSplitLayout(), AuthSplitLayoutProps, AuthBrandCopy, LOGIN_BRAND, SIGNUP_BRAND_BY_STEP (+1 more)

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
Cohesion: 0.09
Nodes (20): Channel Sender — Approval-to-Send Contract, Components, Credential selection, Executor request contract, Flow, Follow-ups (not in 1.2), Idempotency (hard requirement — approving twice must not send twice), Recipient resolution (+12 more)

### Community 95 - "Tenant model unification ADR"
Cohesion: 0.09
Nodes (20): 1. Target architecture (corrected), 2. Current build state (grounded in code), 3. Key tables (grep migrations to confirm columns; do not assume), 4. Build order (functions track — owned by Senuka), 5. Decisions & known deferrals (do not re-litigate without reason), Core pipeline (deterministic functions + one approval gate), Cross-cutting (applies to everything), Deferred (do not start yet) (+12 more)

### Community 96 - "people_employees_csv.test.ts"
Cohesion: 0.17
Nodes (7): auditEventsTable, AuthMode, check(), employeesTable, moduleWithLoad, resetState(), Row

### Community 97 - "requireSchedulerToken"
Cohesion: 0.11
Nodes (25): dynamic, maxDuration, POST(), runtime, DailyReportRow, dynamic, GET(), mapDailyReport() (+17 more)

### Community 98 - "Nexus OS — Revenue Command Center"
Cohesion: 0.13
Nodes (15): Acknowledgments, Architecture, Contact & Support, Contributing, How It Works, Multi-tenant data model, Nexus OS — Revenue Command Center, Performance & Metrics (+7 more)

### Community 100 - "approval/route.ts"
Cohesion: 0.12
Nodes (23): ApprovalBody, approvalWebhookUrl(), dynamic, PATCH(), dynamic, maxDuration, POST(), runtime (+15 more)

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

### Community 107 - "ReviewSubmit.tsx"
Cohesion: 0.19
Nodes (18): ConfirmPublishDialog(), defaultLocalDateTime(), DialogShell(), ScheduleDialog(), captionExcerpt(), PostCard(), Busy, ReviewSubmit() (+10 more)

### Community 108 - "chat_proposed_actions.test.ts"
Cohesion: 0.11
Nodes (15): assert(), auditEventsTable, candidateJobsTable, candidatesTable, check(), ctxA, ctxB, employeesTable (+7 more)

### Community 109 - "publish/route.ts"
Cohesion: 0.16
Nodes (16): dynamic, GET(), dynamic, maxDuration, POST(), runtime, dynamic, markPublishFailed() (+8 more)

### Community 110 - "Build checklist"
Cohesion: 0.33
Nodes (6): Build checklist, Human (not agent), Wave 0 — already complete, Wave 1 — build in this order, Wave 1 complete, Wave 2 — do not start until W1 is ticked

### Community 111 - "people_match_worker.test.ts"
Cohesion: 0.12
Nodes (7): migrationFiles, migrationsDir, moduleWithLoad, Row, scoringVersionMigration, scoringVersionSql, tables

### Community 112 - "email-drafts.ts"
Cohesion: 0.12
Nodes (39): DraftEmailResult, asMetadata(), asPurpose(), asRecipientType(), asStatus(), asStringArray(), asTone(), asTransport() (+31 more)

### Community 114 - "jobs.ts"
Cohesion: 0.16
Nodes (33): AUDIT_DIFF_KEYS, auditDiff(), auditSnapshot(), boundedString(), CREATE_FIELDS, createJob(), escapeIlikeTerm(), experienceRangeError() (+25 more)

### Community 115 - "signup/page.tsx"
Cohesion: 0.13
Nodes (22): hasSignupProgress(), SignupPage(), STEP_FROM_PARAM, STEP_LABELS, stepFromParam(), authPrimaryButton, authSecondaryButton, planLabel() (+14 more)

### Community 116 - "2. Verdict on the incoming 12-phase plan"
Cohesion: 0.50
Nodes (4): 2. Verdict on the incoming 12-phase plan, Accept (non-negotiable), One important change to Claude’s “don’t build HR yet”, Reject or defer (do not implement in this program)

### Community 117 - "people_schema.test.ts"
Cohesion: 0.25
Nodes (5): migrationFiles, migrationsDir, peopleFile, sql, tables

### Community 118 - "login/page.tsx"
Cohesion: 0.14
Nodes (22): dynamic, isValidEmail(), normalizeEmail(), POST(), runtime, dynamic, GET(), isRateLimitError() (+14 more)

### Community 119 - "AnimatedHeading"
Cohesion: 0.37
Nodes (18): LandingPage(), ResourcesPage(), ChannelMarquee(), FaqSection(), FeatureBento(), Hero(), IntegrationsSection(), PricingSection() (+10 more)

### Community 120 - "timeseries.ts"
Cohesion: 0.19
Nodes (15): buildDailyTimeseries(), contributesRevenueAtRisk(), ConversationTimeseriesRow, downsampleWeekly(), emptyBucket(), isChurnRisk(), isHotLead(), METRICS_TIMESERIES_RANGES (+7 more)

### Community 121 - "scoring-weights.ts"
Cohesion: 0.12
Nodes (16): componentRawByKey(), ScoreCandidateInput, ScoreComponent, ScoreJobInput, SCORING_VERSION, DEFAULT_SCORING_WEIGHTS, isWeightKey(), parseStoredWeights() (+8 more)

### Community 122 - "5. People domain model (minimal, extensible)"
Cohesion: 0.50
Nodes (4): 5. People domain model (minimal, extensible), Compliance (from the old hiring blueprint — stronger than the incoming plan), Default scoring weights (stored on the job, versioned), Tables (A2 — do not add more in A2)

### Community 123 - "people_n8n_drain.test.ts"
Cohesion: 0.20
Nodes (7): ExportJson, ExportNode, exportPath, http, schedule, serialized, wf

### Community 124 - "employees.ts"
Cohesion: 0.14
Nodes (32): AUDIT_DIFF_KEYS, auditDiff(), auditSnapshot(), boundedString(), CREATE_FIELDS, createEmployee(), EmployeeListOk, EmployeeOk (+24 more)

### Community 125 - "readJsonObjectWithLimit"
Cohesion: 0.05
Nodes (89): boundedString(), dynamic, POST(), runtime, boundedString(), dynamic, normalizeClassification(), POST() (+81 more)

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

### Community 133 - "CaptionSection"
Cohesion: 0.16
Nodes (25): CaptionSection(), confirmSchedule(), confirmUpload(), openAction(), resolveCaptions(), runAi(), saveDraft(), validate() (+17 more)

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
Cohesion: 0.14
Nodes (20): dynamic, PostsPage(), Composer(), ComposerProps, EntryCard(), Step, PostStatusBoard(), PostsWorkspace() (+12 more)

### Community 139 - "AppWindow.tsx"
Cohesion: 0.15
Nodes (16): AppPanel(), ApprovalPanel(), AppWindowFrame(), Chrome(), inboxRows, nav, NAV_FOR_STOP, PanelHead() (+8 more)

### Community 140 - "channel-sender.ts"
Cohesion: 0.11
Nodes (24): Autopilot entry point (task 1.5), decideAutoSend(), AutopilotInput, autopilotSend(), BusinessProfileRow, ConversationRow, deriveSubject(), DraftRow (+16 more)

### Community 141 - "wf2_tenant_contract.test.ts"
Cohesion: 0.07
Nodes (29): assert(), authHeader, classify, classifyBody, Conn, conns, createBody, createFollowup (+21 more)

### Community 142 - "Meta Unified Inbox"
Cohesion: 0.18
Nodes (11): Architecture, Connect accounts (OAuth), Database (migration `20260619120000_meta_unified_inbox_foundation.sql`), Environment variables, Inbox UI, Meta Developer Console, Meta Unified Inbox, Sample Instagram payload (n8n / normalizer tests) (+3 more)

### Community 143 - "Migration notes — drift sync (Task 3.1, Member 3)"
Cohesion: 0.15
Nodes (12): 1. Remote-only migrations pulled into the repo (verbatim), 2. Local-only files — SUPERSEDED, do NOT apply, 3. Minor observation (for the human, not acted on), 4. Task 4.3 — social credential encryption (2026-07-13), 5. Organizations / user_profiles foundation (2026-07-17), 5. Schema remediation migrations (2026-07-17), 6. Wave 1 A1 — `audit_events` (2026-09-01), 7. Wave 1 A2 — People schema (2026-09-01) (+4 more)

### Community 144 - "@supabase/supabase-js"
Cohesion: 0.13
Nodes (14): assertPeopleAiAllowed(), PeopleAiBudgetAllowed, PeopleAiBudgetBlocked, PeopleAiBudgetDecision, peopleAiBudgetErrorMessage(), peopleBudgetMessage(), sumTokens(), utcMonthStart() (+6 more)

### Community 145 - "EmployeeCsvImport.tsx"
Cohesion: 0.22
Nodes (14): ACTION_STYLES, displayValue(), EmployeeCsvImport(), close(), onFile(), onImport(), onRefreshPreview(), reset() (+6 more)

### Community 146 - "people_candidate_jobs_api.test.ts"
Cohesion: 0.12
Nodes (11): auditEventsTable, AuthMode, candidateJobsTable, candidatesTable, check(), jobsTable, moduleWithLoad, profilesTable (+3 more)

### Community 147 - "stepDiagrams.tsx"
Cohesion: 0.37
Nodes (12): Approval(), Bar(), DiagramProps, Discovery(), Dot(), Execution(), Frame(), Growth() (+4 more)

### Community 148 - "meta/send.ts"
Cohesion: 0.14
Nodes (21): ResolvedMetaCredential, buildMetaSendRequest(), GraphSendResponse, graphUrl(), isMetaSendEnabled(), MetaSendAuth, MetaSendError, MetaSendParams (+13 more)

### Community 149 - "StepWorkspace.tsx"
Cohesion: 0.15
Nodes (11): FormInputProps, FormSelect(), COMPANY_SIZES, LaunchWorkspaceResponse, parseWorkspaceId(), StepWorkspace(), onSubmit(), StepWorkspaceProps (+3 more)

### Community 150 - "drafts/[id]/route.ts"
Cohesion: 0.16
Nodes (12): dynamic, fromService(), PATCH(), RouteContext, dynamic, fromService(), POST(), RouteContext (+4 more)

### Community 152 - "email-transport.ts"
Cohesion: 0.11
Nodes (20): getWorkspaceMailboxCredential(), MailboxCredentialError, MailboxCredentialResult, MailboxEndpoint, MailboxRow, ResolvedMailboxCredential, services, headerSafe() (+12 more)

### Community 153 - "inbound_replay.test.ts"
Cohesion: 0.20
Nodes (5): forwards, moduleWithLoad, post(), Row, store

### Community 154 - "background-jobs.ts"
Cohesion: 0.07
Nodes (38): dynamic, maxDuration, POST(), runtime, D1 — background_jobs + match worker skeleton, BACKGROUND_JOB_KINDS, BackgroundJob, BackgroundJobErr (+30 more)

### Community 174 - "people_jobs_api.test.ts"
Cohesion: 0.13
Nodes (10): auditEventsTable, AuthMode, backgroundJobsTable, check(), jobsTable, moduleWithLoad, patchOne(), post() (+2 more)

### Community 175 - "sol-migration/README.md"
Cohesion: 0.14
Nodes (11): Deployment and access, NexusOS workflow baseline, Workflow inventory, Inbound ownership and reconciliation, People matching, daily reports and inbound ledger, Verification commands, WF9 and WF5 activation, n8n auth hardening (2026-07-17) (+3 more)

### Community 176 - "n8n/followups/drain/route.ts"
Cohesion: 0.27
Nodes (9): dynamic, maxDuration, POST(), dynamic, maxDuration, POST(), requireFollowupSchedulerToken(), FOLLOWUP_DRAIN_BUDGET_MS (+1 more)

### Community 177 - "send_e2e.integration.ts"
Cohesion: 0.29
Nodes (9): assert(), fetchConversation(), fetchDraft(), ids, insert(), main(), ok(), seedTrio() (+1 more)

### Community 178 - "AppShell.tsx"
Cohesion: 0.05
Nodes (55): geistMono, geistSans, inter, metadata, RootLayout(), sourceSans3, viewport, AuthGuard() (+47 more)

### Community 179 - "local-dev-signup/route.ts"
Cohesion: 0.31
Nodes (10): dynamic, ExistingUser, findUserByEmail(), isLocalHostname(), isLocalRequest(), isValidEmail(), normalizeEmail(), POST() (+2 more)

### Community 180 - "writeAuditEvent"
Cohesion: 0.33
Nodes (9): AuditEventInput, AuditTenantContext, AuditWriteResult, boundId(), boundLabel(), boundMetadata(), SystemAuditContext, writeAuditEvent() (+1 more)

### Community 182 - "candidate-csv.ts"
Cohesion: 0.12
Nodes (32): utf8ByteLength(), CsvImportPlan, PlannedCsvRow, applyPlannedRow(), bodyFromPlannedRow(), CANDIDATE_CSV_MAX_ROWS, CandidateCsvExportOk, CandidateCsvImportOk (+24 more)

### Community 183 - "ref_node_module"
Cohesion: 0.13
Nodes (9): assert(), fakeClient, main(), moduleWithLoad, postRow, get(), moduleWithLoad, Row (+1 more)

### Community 184 - "launch_workspace_rpc.test.mjs"
Cohesion: 0.25
Nodes (6): canonicalMigration, __dirname, guardMigration, onboarding, root, stepWorkspace

### Community 185 - "drain.ts"
Cohesion: 0.48
Nodes (6): Claim, clampLimit(), DrainCounts, drainDueFollowups(), processClaim(), until()

### Community 186 - "migration_order.test.mjs"
Cohesion: 0.17
Nodes (10): bridgeSql, dailyIdx, __dirname, foundationIdx, foundationSql, migrationFiles, migrationsDir, notes (+2 more)

### Community 187 - "rate_limit_durable.test.ts"
Cohesion: 0.08
Nodes (13): fakeClient, moduleWithLoad, post(), fakeClient, moduleWithLoad, post(), rpcRows, moduleWithLoad (+5 more)

### Community 188 - "fetchers.ts"
Cohesion: 0.03
Nodes (93): CandidateStagePill(), STAGE_STYLES, assigneeOptionLabel(), JobCandidatesRank(), confirmBulkMove(), RankRow(), saveOverride(), savePipeline() (+85 more)

### Community 189 - "ref_node_path"
Cohesion: 0.25
Nodes (4): file, migrationFiles, migrationsDir, sql

### Community 190 - "n8n-job-tokens.ts"
Cohesion: 0.15
Nodes (15): consumeN8nJobToken(), ConsumeN8nJobTokenResult, ConsumeRpcRow, hashToken(), issueN8nJobToken(), IssueN8nJobTokenOptions, N8nJobTokenBindings, N8nJobTokenClaims (+7 more)

### Community 191 - "gmail_backfill.test.ts"
Cohesion: 0.28
Nodes (7): assert(), forwards, moduleWithLoad, post(), Row, run(), store

### Community 192 - "embed.ts"
Cohesion: 0.15
Nodes (27): deletePeopleSummaryForSource(), upsertPeopleSummaryEmbedding(), upsertPeopleSummaryEmbeddings(), embedApplicationSummaries(), PeopleEmbedCtx, schedule(), scheduleCandidateSummaryEmbed(), scheduleEmployeeSummaryEmbed() (+19 more)

### Community 193 - "Nexus OS — Launch-Readiness Report (2026-07-15)"
Cohesion: 0.22
Nodes (8): A. Security audit, B. Vector DB & RAG pipeline, C. Project review, D. Repo cleanup (done in this pass), Nexus OS — Launch-Readiness Report (2026-07-15), Reported — recommended, NOT changed (database / architecture), Verdict: CONDITIONAL GO, What's already right

### Community 194 - "00 · Establish the baseline"
Cohesion: 0.33
Nodes (5): 00 · Establish the baseline, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 195 - "CandidateCsvImport"
Cohesion: 0.26
Nodes (11): CandidateCsvImport(), close(), onFile(), onImport(), onRefreshPreview(), reset(), runPreview(), displayValue() (+3 more)

### Community 196 - "01 · Integrate and verify the existing follow-up worker"
Cohesion: 0.33
Nodes (5): 01 · Integrate and verify the existing follow-up worker, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 197 - "generate-favicons.mjs"
Cohesion: 0.29
Nodes (3): sharp, __dirname, publicDir

### Community 198 - "internal_leads.test.ts"
Cohesion: 0.25
Nodes (4): moduleWithLoad, post(), Row, store

### Community 199 - "Manual actions — what the founder/operator must do by hand"
Cohesion: 0.20
Nodes (7): 1. Environment variables (Vercel / hosting), 2. Supabase — already applied via MCP (verify only), 3. n8n (instance `knurdz3o.app.n8n.cloud`), 4. Meta — the only real blocker for outbound send, 5. Product/architecture decisions waiting on you, 6. New features shipped in this pass (nothing to do — just awareness), Manual actions — what the founder/operator must do by hand

### Community 200 - "02 · Move the People matching timer"
Cohesion: 0.33
Nodes (5): 02 · Move the People matching timer, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 201 - "inbound_record.test.ts"
Cohesion: 0.29
Nodes (5): fakeClient, moduleWithLoad, post(), Row, store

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

### Community 206 - "CaptionSection.tsx"
Cohesion: 0.16
Nodes (19): Busy, CaptionSectionProps, CreateWithAiPathProps, CurrentGen, Filter, PostStatusBoardProps, ReviewSubmitProps, PLATFORM_ICONS (+11 more)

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
Cohesion: 0.32
Nodes (6): assert(), ids, insert(), main(), supabase, WEBHOOK_BASE

### Community 212 - "sync.ts"
Cohesion: 0.21
Nodes (11): defaultMailboxSyncDeps, MailboxSyncDeps, SyncCredentialRow, WorkspaceSyncOutcome, CredRow, fakeSupabase(), GOOD_CRED, messageFixture() (+3 more)

### Community 213 - "clean_n8n_export.js"
Cohesion: 0.33
Nodes (5): exportDoc, fs, payload, [rawPath, outPath, liveIdArg], stripSecrets()

### Community 214 - "store.ts"
Cohesion: 0.18
Nodes (19): summarizeSession(), J1 — Embed People summaries (and read that kind), embedBatch(), EmbedBatchUsage, embedBatchWithUsage(), embedText(), mockVector(), resolveModel() (+11 more)

### Community 215 - "server-only"
Cohesion: 0.07
Nodes (54): generateSessionTitle(), buildUserPayload(), classifyMessage(), ClassifyMessageParams, ClassifyMessageResponse, MOCK_CLASSIFICATION, parseClassification(), buildUserPayload() (+46 more)

### Community 216 - "webhook/route.ts"
Cohesion: 0.12
Nodes (27): asObject(), ExtractedMessage, extractMessages(), items(), JsonObject, MetaBodyTooLarge, providerId(), readRawMetaBody() (+19 more)

### Community 217 - "people_candidates_api.test.ts"
Cohesion: 0.14
Nodes (9): auditEventsTable, AuthMode, candidatesTable, check(), moduleWithLoad, patchOne(), post(), resetState() (+1 more)

### Community 218 - "10 · Move historical Gmail import"
Cohesion: 0.33
Nodes (5): 10 · Move historical Gmail import, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 219 - "credential-secret.ts"
Cohesion: 0.11
Nodes (27): CredentialRow, dynamic, decryptSecret(), deriveKey(), encryptSecret(), isEncryptionConfigured(), CredentialRow, getWorkspaceGmailCredential() (+19 more)

### Community 220 - "EmployeeCreate"
Cohesion: 0.47
Nodes (5): dynamic, NewEmployeePage(), EmployeeCreate(), handleSubmit(), createEmployeeMutation()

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
Cohesion: 0.20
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

### Community 236 - "WF4 follow-up scheduler"
Cohesion: 0.33
Nodes (5): Activate and verify, Prepare each environment, Roll back, Run the local regression, WF4 follow-up scheduler

### Community 237 - "19 · Verify creative workflows already run in the app"
Cohesion: 0.33
Nodes (5): 19 · Verify creative workflows already run in the app, Acceptance tests, Build scope, Codex handoff, Security and reliability

### Community 238 - "publication-adapters.ts"
Cohesion: 0.08
Nodes (38): Preparation, PublicationAdapter, PublicationDispatch, PublicationJob, PublicationOutcome, PublicationPreparationContext, PlatformCaption, Credential (+30 more)

### Community 239 - "Native intake rollout"
Cohesion: 0.40
Nodes (4): Native intake rollout, Switch ownership and roll back, Verify in staging, What gets saved

### Community 240 - "uuid"
Cohesion: 0.50
Nodes (4): ifKeepNode(), sticky(), switchNode(), uuid()

### Community 242 - "check_signup_backend.js"
Cohesion: 0.40
Nodes (5): { createClient }, fail(), main(), REQUIRED_COLUMNS, REQUIRED_RPC_PATHS

### Community 243 - "status.ts"
Cohesion: 0.50
Nodes (3): LOADING, AiFeatureStatus, AiStatus

### Community 244 - "NexusOS workflow migration tasks for GPT‑6.2 Sol"
Cohesion: 0.50
Nodes (4): Copy into Codex, NexusOS workflow migration tasks for GPT‑6.2 Sol, Order and model choice, Shared build and release rules

### Community 245 - "rateLimit"
Cohesion: 0.04
Nodes (96): dynamic, GET(), dynamic, GET(), UsageRow, DELETE(), dynamic, GET() (+88 more)

### Community 246 - "Deployment"
Cohesion: 0.50
Nodes (4): Deployment, Production checklist, Recommended hosting, Scaling notes

## Knowledge Gaps
- **1694 isolated node(s):** `next/core-web-vitals`, `next/typescript`, `dynamic`, `UsageRow`, `dynamic` (+1689 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 2012 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **33 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `next` connect `next` to `api/conversations/route.ts`, `social/callback/route.ts`, `PeopleEmailComposer.tsx`, `SettingsView.tsx`, `settings/route.ts`, `callback/handler.ts`, `drafts/[id]/route.ts`, `background-jobs.ts`, `test-imap/route.ts`, `gmail-backfill/route.ts`, `jsonError`, `check-email/route.ts`, `customers/page.tsx`, `react`, `n8n/followups/drain/route.ts`, `inbound-events.ts`, `AppShell.tsx`, `local-dev-signup/route.ts`, `cn`, `PricingSection.tsx`, `worker.ts`, `fetchers.ts`, `StepPayment.tsx`, `StepAccount.tsx`, `approval/page.tsx`, `middleware.ts`, `CaptionSection.tsx`, `meta/callback/route.ts`, `package.json`, `EmployeesList.tsx`, `webhook/route.ts`, `credential-secret.ts`, `requireSchedulerToken`, `approval/route.ts`, `publish/route.ts`, `signup/page.tsx`, `rateLimit`, `login/page.tsx`, `readJsonObjectWithLimit`?**
  _High betweenness centrality (0.198) - this node is a cross-community bridge._
- **Why does `server-only` connect `server-only` to `match-worker.ts`, `email-follow-up.ts`, `from-source.ts`, `social/callback/route.ts`, `people-propose.ts`, `@supabase/supabase-js`, `candidate-jobs.ts`, `callback/handler.ts`, `employee-csv.ts`, `gmail-sync/handler.ts`, `email-transport.ts`, `background-jobs.ts`, `test-imap/route.ts`, `gmail-backfill/route.ts`, `jsonError`, `check-email/route.ts`, `people-explain.ts`, `chat/openai.ts`, `n8n/followups/drain/route.ts`, `inbound-events.ts`, `writeAuditEvent`, `analyst-context.ts`, `candidate-csv.ts`, `drain.ts`, `people-tools.ts`, `worker.ts`, `n8n-job-tokens.ts`, `embed.ts`, `native-outbound.ts`, `next`, `candidates.ts`, `package.json`, `sync.ts`, `store.ts`, `requireSchedulerToken`, `approval/route.ts`, `publish/route.ts`, `publication-adapters.ts`, `email-drafts.ts`, `jobs.ts`, `status.ts`, `rateLimit`, `employees.ts`?**
  _High betweenness centrality (0.114) - this node is a cross-community bridge._
- **Why does `@supabase/supabase-js` connect `@supabase/supabase-js` to `match-worker.ts`, `createSupabaseBrowserClient`, `channel-sender.ts`, `settings/route.ts`, `callback/handler.ts`, `gmail-sync/handler.ts`, `email-transport.ts`, `background-jobs.ts`, `dashboardData.ts`, `check-email/route.ts`, `people-explain.ts`, `data.ts`, `inbound-events.ts`, `writeAuditEvent`, `InviteManager.tsx`, `analyst-context.ts`, `drain.ts`, `worker.ts`, `followups_drain.test.ts`, `embed.ts`, `native-outbound.ts`, `next`, `meta/callback/route.ts`, `package.json`, `store.ts`, `server-only`, `credential-secret.ts`, `requireSchedulerToken`, `approval/route.ts`, `publish/route.ts`, `publication-adapters.ts`, `check_signup_backend.js`, `rateLimit`, `login/page.tsx`, `employees.ts`, `readJsonObjectWithLimit`?**
  _High betweenness centrality (0.098) - this node is a cross-community bridge._
- **Are the 3 inferred relationships involving `rateLimit()` (e.g. with `Autopilot entry point (task 1.5)` and `Executor request contract`) actually correct?**
  _`rateLimit()` has 3 INFERRED edges - model-reasoned connections that need verification._
- **Are the 5 inferred relationships involving `requireApiTenantContext()` (e.g. with `16. Locked decisions (do not re-ask)` and `A1 — Append-only audit log`) actually correct?**
  _`requireApiTenantContext()` has 5 INFERRED edges - model-reasoned connections that need verification._
- **What connects `next/core-web-vitals`, `next/typescript`, `dynamic` to the rest of the system?**
  _1694 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `match-worker.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.12299465240641712 - nodes in this community are weakly interconnected._