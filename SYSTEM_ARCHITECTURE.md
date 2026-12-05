# FlowForge AI — System Architecture

**Project Folder:** `D:\freelancer projects\04-ai-workflow-builder`  
**Architecture Style:** Visual DAG Studio (Next.js + `@xyflow/react`) + Event-Driven NestJS Execution Engine + Pluggable Queue/AI/Notification Adapters

---

## 1. High-Level Architecture Diagram

```mermaid
flowchart LR
    subgraph Clients["Browser & External Triggers"]
        Studio["Next.js React Flow Studio (Port 3004)"]
        WebhookCaller["External Website / Form Webhook"]
        CronTick["Scheduler Ticker (Cron)"]
    end

    subgraph ApiServer["NestJS Core & DAG Engine (Port 4004)"]
        Controllers["REST Controllers + Zod Validation"]
        SseStream["SSE Execution Stream (/executions/:id/stream)"]
        GraphValidator["DAG Validator (Kahn Cycle + Schema + Error Rules)"]
        DagRunner["DAG Orchestrator & Expression Resolver"]
        NodeHandlers["Typed Node Executors (8 Core Nodes)"]
        N8nBridge["n8n JSON Exporter & Importer"]
    end

    subgraph Infra["Dual-Mode Infrastructure Adapters"]
        PrismaDb["Prisma 7 ORM (PGlite Local / pg Pool Prod)"]
        Queue["Queue Adapter (In-Process Local / BullMQ + Redis Prod)"]
        Crypto["AES-256-GCM Credential Vault"]
        AiProvider["AI Adapter (@google/genai / Deterministic Sandbox)"]
        Notify["Notification Adapter (Resend & Slack / Local Sandbox)"]
    end

    Studio -->|"HTTPS REST + JWT"| Controllers
    SseStream -->|"Server-Sent Events (Live Node Status)"| Studio
    WebhookCaller -->|"POST /webhooks/:slug/:path"| Controllers
    CronTick -->|"Every 30s Check"| Queue

    Controllers --> GraphValidator
    Controllers --> N8nBridge
    Controllers --> PrismaDb
    Controllers --> Queue

    Queue -->|"Dispatch Execution / Resume Step / Delay"| DagRunner
    DagRunner --> NodeHandlers
    NodeHandlers --> Crypto
    NodeHandlers --> AiProvider
    NodeHandlers --> Notify
    NodeHandlers --> PrismaDb
    DagRunner -->|"Emit Step Event"| SseStream
```

---

## 2. DAG Execution Engine & Error-Branch Sequence

```mermaid
sequenceDiagram
    participant Caller as "Website Webhook Caller"
    participant API as "Webhook Controller"
    participant Engine as "DAG Runner"
    participant Val as "Validate Schema Node"
    participant AI as "AI Classify & Draft"
    participant Gate as "Approval Gate"
    participant DB as "PostgreSQL (Prisma 7)"
    participant UI as "Studio SSE Viewer"

    Caller->>API: "POST /webhooks/acme-ops/lead-intake"
    API->>DB: "CREATE WorkflowExecution (RUNNING)"
    API->>Engine: "executeWorkflow(executionId, payload)"
    Engine->>Val: "run(validate_schema)"
    alt "Invalid Payload"
        Val-->>Engine: "route output(1) -> respond_webhook (400)"
        Engine-->>API: "400 { error: 'validation_error', details }"
        API-->>Caller: "HTTP 400 Bad Request"
    else "Valid Payload"
        Val-->>Engine: "route output(0) -> ai_classify_draft"
        Engine->>AI: "classifyAndDraft(payload)"
        AI->>DB: "INSERT AiUsageLog (tokens, cost, promptVersion)"
        Engine-->>UI: "SSE step:completed (ai_classify_draft)"
        alt "requireHumanApproval = true"
            Engine->>DB: "INSERT ApprovalRequest + UPDATE status=WAITING_APPROVAL"
            Engine-->>UI: "SSE execution:paused (WAITING_APPROVAL)"
            API-->>Caller: "HTTP 202 { status: 'queued_for_review', executionId }"
        else "Auto-continue"
            Engine->>DB: "Execute crm_lead_action -> notify -> respond_webhook (200)"
            API-->>Caller: "HTTP 200 { leadId, stage }"
        end
    end
```

---

## 3. Frontend Architecture (`web/`)

- **Framework:** Next.js 16 (App Router, React 19, TypeScript), Tailwind CSS v4, `@xyflow/react` v12, Recharts.
- **Key Route Structure:**
  - `(auth)/login`, `(auth)/register` — Workspace authentication.
  - `(studio)/workflows` — Workflow catalog, status badges (`DRAFT`, `PUBLISHED`), quick trigger stats, n8n import modal.
  - `(studio)/workflows/[id]` — Full-screen **Visual DAG Canvas** (`ReactFlowProvider`), Left Node Palette, Center Canvas with custom typed node cards (`TriggerNode`, `ValidateNode`, `ConditionNode`, `AiNode`, `HttpNode`, `CrmNode`, `NotifyNode`, `DelayNode`, `RespondNode`), Right Inspector Drawer (Params, Pinned Data, Error Handling `retryOnFail` + `onError`), Bottom/Right Live Execution Trace panel.
  - `(studio)/executions` & `/executions/[id]` — Run history, per-node JSON diff inspector, **Retry from Failed Step** action.
  - `(studio)/approvals` — Human-in-the-loop AI review queue with side-by-side extracted lead info & editable drafted email.
  - `(studio)/leads` — Built-in CRM Lead pipeline populated live by `crm_lead_action` nodes.
  - `(studio)/credentials`, `(studio)/templates`, `(studio)/analytics`.

---

## 4. Backend Architecture (`backend/`)

- **`core/prisma`:** Prisma 7 dual-driver initialization (`@electric-sql/pglite` locally + `@prisma/adapter-pg` in production).
- **`core/queue`:** `QueueAdapter` supporting BullMQ + Redis (`REDIS_URL`) and `InProcessQueueAdapter` locally (persisted delayed timer + retry scheduling + 30s cron evaluator).
- **`core/crypto`:** AES-256-GCM symmetric encryption/decryption for `Credential` records (`CREDENTIALS_ENCRYPTION_KEY`) + redaction utility stripping secrets before DB snapshot logging.
- **`engine/`:**
  - `DagValidatorService` — Topological sort (cycle check), node schema validation, webhook responder symmetry check, error-path lint warnings.
  - `ExpressionEvaluator` — Safe zero-`eval` parser supporting `{{trigger.body.email}}`, `{{nodes.<id>.output.<path>}}`, and pure helpers (`trim`, `lower`, `upper`, `default`).
  - `DagExecutorService` — Executes topological path, handles `retryOnFail` backoff loops, routes `output(1)` on error when `onError === 'continueErrorOutput'`, suspends cleanly at `delay_retry` / `ApprovalRequest`, and triggers `errorWorkflowId` on unhandled crash.
  - `NodeRegistry` — Modular strategy pattern registering each of the 3 triggers + 8 core nodes.
  - `N8nSerializerService` — Bidirectional FlowForge <-> n8n workflow JSON transformer.
- **`modules/ai`:** `@google/genai` (`gemini-2.5-flash`) + `SandboxAiProvider` returning deterministic intent, lead score, extracted fields, and personalized draft email.
- **`modules/realtime`:** RxJS / NestJS `@Sse('executions/:id/stream')` endpoint streaming typed node progress events to the Studio canvas.

---

## 5. Local vs. Production Infrastructure Matrix

| Subsystem | Local Mode (Zero External Daemons) | Production Mode (Env-Activated) |
|---|---|---|
| **Database** | Embedded `@electric-sql/pglite` (`./data/pglite`) | PostgreSQL 16 (`@prisma/adapter-pg`) |
| **Queue & Delays** | `InProcessQueueAdapter` (timer-backed retries & cron loop) | BullMQ + Redis (`REDIS_URL`) |
| **AI Node** | `SandboxAiProvider` (deterministic classification + email draft + token/cost telemetry) | `@google/genai` (`GEMINI_API_KEY`) |
| **Email / Slack** | `SandboxNotificationAdapter` (persisted delivery log visible in `/api/v1/dev/notifications`) | Resend SDK + Slack Webhook POST |
| **Secret Vault** | AES-256-GCM using local dev key in `.env` | AES-256-GCM using KMS/managed `CREDENTIALS_ENCRYPTION_KEY` |

---

## 6. Security & Reliability Guardrails

1. **Zero `eval()` Expression Sandboxing:** Template expressions never compile arbitrary JS strings; only path lookups and pure string/number helpers execute.
2. **Secret Redaction:** `Credential` payloads are decrypted in memory solely inside `NodeExecutor` right before outbound execution and scrubbed (`***`) from `ExecutionStepLog.inputData` and HTTP logs.
3. **SSRF Protection:** In `NODE_ENV=production`, `http_request` resolves DNS and blocks private/loopback/link-local CIDRs (`127.0.0.0/8`, `10.0.0.0/8`, `169.254.169.254`, `::1`).
4. **Synchronous Webhook Timeout Guard:** Sync webhooks enforce a `25s` execution ceiling before returning `504 upstream_timeout` structured JSON, preventing hung client sockets.
