# FlowForge AI — Development Roadmap

**Project Folder:** `D:\freelancer projects\04-ai-workflow-builder`  
**Execution Model:** Phase-by-phase verified delivery tailored for local Node 26 + PGlite + Playwright environment.

---

## 1. Repository Layout Blueprint

```text
04-ai-workflow-builder/
├── backend/
│   ├── prisma/ (schema.prisma, prisma.config.ts, seed.ts)
│   ├── src/
│   │   ├── core/ (prisma, queue, crypto, logger, guards)
│   │   ├── engine/ (dag-validator, dag-executor, expression-evaluator, node-registry, n8n-serializer)
│   │   └── modules/ (auth, credentials, workflows, templates, executions, approvals, leads, ai, webhooks, analytics)
│   ├── test/ (unit + supertest integration + engine + n8n-export)
│   └── package.json
├── web/
│   ├── src/
│   │   ├── app/ ((auth), (studio)/workflows, executions, approvals, leads, templates, credentials, analytics)
│   │   ├── components/ (canvas, nodes, inspector, executions, ui)
│   │   └── lib/ (api-client, sse-client, graph-utils)
│   ├── tests/e2e/ (Playwright browser tests)
│   └── package.json
├── docker-compose.yml (Production Postgres + Redis reference)
└── README.md
```

---

## 2. Phased Implementation Plan

### Phase 1: Monorepo Scaffolding, Prisma 7 Schema & Crypto Core
- **Objective:** Initialize Next.js + NestJS apps, Prisma 7 with `@electric-sql/pglite` locally + `@prisma/adapter-pg` prod, AES-256-GCM crypto service, and starter templates/leads seed.
- **Features:** Prisma schema, `Workspace`/`User`/`Workflow`/`WorkflowVersion`/`Execution`/`CrmLead` models, seed script with 3 built-in templates and sample executions.
- **Tasks:**
  1. Bootstrap `backend/` (NestJS, Zod, Pino, Prisma 7, `@electric-sql/pglite`, `pglite-prisma-adapter`, `bcryptjs`, `cron-parser`).
  2. Bootstrap `web/` (Next.js 16, Tailwind v4, `@xyflow/react`, Recharts, Lucide, React Query).
  3. Build `CryptoService` (AES-256-GCM encryption + secret redaction utility) and `CredentialsModule`.
  4. Verify `/api/v1/health` and DB seed.
- **Dependencies:** None.
- **Expected Deliverables:** Working API (`:4004`), Web (`:3004`), seeded PGlite DB, encrypted credentials endpoint.
- **Acceptance Criteria:** Saving a credential returns `maskedPreview` (`****1234`) while DB holds encrypted ciphertext + IV + authTag.

### Phase 2: Auth, RBAC, Workflow Versioning & DAG Graph Validator
- **Objective:** Multi-user workspace auth, workflow CRUD with Draft vs. Published snapshots, rollback, and strict DAG validator.
- **Features:** JWT + refresh rotation, RBAC guard, `WorkflowsModule`, `DagValidatorService` (cycle detection, orphan checks, sync webhook responder symmetry, error-branch checks).
- **Tasks:**
  1. Implement `AuthModule` + `RolesGuard` + `/login`, `/register`.
  2. Implement `WorkflowsModule` with Draft `WorkflowVersion` editing, `publish` snapshot locking, and `rollback`.
  3. Build `DagValidatorService` returning typed `{ valid, status, issues[] }` diagnostics.
- **Dependencies:** Phase 1.
- **Expected Deliverables:** Versioned Workflow API + tested DAG cycle/error validator.
- **Acceptance Criteria:** Cyclic graph fails `validate` and `publish`; saving draft does NOT mutate live `activeVersionId`.

### Phase 3: Focused DAG Execution Engine, Expression Evaluator & Core Nodes
- **Objective:** Build the core deterministic execution engine, queue adapter, error branching, retry logic, and all 3 triggers + 8 core nodes.
- **Features:** `ExpressionEvaluator` (zero `eval`), `InProcessQueueAdapter` + `BullMqQueueAdapter`, `http_request` with `retryOnFail` + SSRF check, `validate_schema` (`output(0)`/`output(1)`), `condition_branch`, `crm_lead_action`, `delay_retry`, `respond_webhook`, `notify_email_slack`.
- **Tasks:**
  1. Implement `ExpressionEvaluator` supporting `{{trigger.*}}`, `{{nodes.<id>.output.*}}`, and safe helper pipes.
  2. Implement `DagExecutorService` with step-by-step `ExecutionStepLog` persistence, retry backoff loops, `onError: 'continueErrorOutput'` routing, and `errorWorkflowId` invocation.
  3. Implement all 8 node executors + `WebhookController` (sync/async modes) + Cron scheduler ticker.
  4. Implement **Retry from Failed Step** (`POST /executions/:id/retry`).
- **Dependencies:** Phase 2.
- **Expected Deliverables:** Headless workflow execution engine capable of running full end-to-end webhook/cron/manual DAGs with error recovery.
- **Acceptance Criteria:** Invalid webhook payload returns `400 validation_error`; transient HTTP error retries 3x then routes to error branch; failed step retries from step N without re-running steps 1..N-1.

### Phase 4: Gemini AI Node, Human Approval Gate & n8n Export/Import
- **Objective:** Add governed AI intelligence, pause/resume human approvals, and n8n workflow JSON interoperability.
- **Features:** `ai_classify_draft` (`@google/genai` + `SandboxAiProvider`), `AiUsageLog`, `ApprovalRequest` pause/resume flow, `N8nSerializerService` (`/export/n8n`, `/import/n8n`).
- **Tasks:**
  1. Implement `AiService` with structured JSON output schema, prompt versioning, token/cost logging, and deterministic sandbox.
  2. Wire `WAITING_APPROVAL` suspension in `DagExecutorService` + `ApprovalsModule` resume continuation.
  3. Build `N8nSerializerService` exporting/importing nodes, connections, `onError`, `retryOnFail`, and `settings.errorWorkflow`.
- **Dependencies:** Phase 3.
- **Expected Deliverables:** AI workflow execution + approval resume + valid n8n JSON export/import.
- **Acceptance Criteria:** Approving an `ApprovalRequest` resumes downstream CRM/Notification nodes; exporting & re-importing a workflow preserves graph topology and retry rules.

### Phase 5: Visual React Flow Studio, SSE Live Trace, CRM Leads & Analytics UI
- **Objective:** Deliver the complete interactive visual studio, live execution overlay, approval inbox, CRM leads table, and analytics dashboard.
- **Features:** `@xyflow/react` custom typed node canvas, node inspector drawer, pinned test data editor, SSE live execution highlighting, `/executions`, `/approvals`, `/leads`, `/templates`, `/credentials`, `/analytics`.
- **Tasks:**
  1. Build `/workflows/[id]` visual studio with drag-and-drop palette, keyboard accessible "+ Add Node", dual-port edge wiring, and right Inspector drawer.
  2. Connect `@Sse('executions/:id/stream')` to animate active canvas nodes & edges during test runs.
  3. Build `/approvals`, `/executions/[id]` (JSON diff + Retry Failed Step), `/leads`, `/templates`, `/credentials`, and `/analytics` Recharts views.
- **Dependencies:** Phase 4.
- **Expected Deliverables:** Full interactive visual workflow builder UI.
- **Acceptance Criteria:** User clones template -> edits node -> validates -> runs test with pinned data -> observes live SSE green/amber states -> approves AI step -> views newly created CRM lead.

### Phase 6: Verification, E2E Suite & Production Documentation
- **Objective:** Execute exhaustive backend, DAG engine, AI, and Playwright browser tests and publish deployment documentation.
- **Features:** Full unit/integration/E2E test suites, `docker-compose.yml`, `.env.example`, `README.md`, verification screenshots.
- **Tasks:**
  1. Run backend unit + PGlite integration + AI/n8n roundtrip test suites.
  2. Run Playwright Chromium E2E suite covering canvas creation, webhook trigger, failure retry, and approval resume.
  3. Verify `tsc --noEmit` & production `next build` cleanly.
- **Dependencies:** Phase 5.
- **Expected Deliverables:** Verified, production-ready portfolio product.
- **Acceptance Criteria:** 100% passing test suite, zero console/runtime errors, clean responsive UI across desktop and mobile.

---

## 3. Technical Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Arbitrary JS injection in workflow expressions | RCE vulnerability | Zero `eval()`/`new Function()` — strictly use recursive path AST resolver + allowlisted pure functions |
| Sync webhook blocks waiting on long `delay_retry` or `WAITING_APPROVAL` | Request timeout | Sync webhooks auto-return `202 Accepted` once execution enters `WAITING_DELAY` or `WAITING_APPROVAL` |
| Infinite recursion via `errorWorkflowId` pointing to itself or failing | Runaway queue loop | Disallow `triggerType === 'ERROR_WORKFLOW'` from triggering another `errorWorkflowId` (`maxErrorDepth = 1`) |
| Native C++ module compilation errors on Windows | Install failure | Use pure JS `bcryptjs`, WASM `@electric-sql/pglite`, and Node built-in `crypto` AES-256-GCM |
