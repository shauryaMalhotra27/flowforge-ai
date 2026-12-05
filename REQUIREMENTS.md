# FlowForge AI — Requirements Specification

**Project Folder:** `D:\freelancer projects\04-ai-workflow-builder`  
**Standard:** Functional, DAG Engine, Error Handling, AI Governance & Non-Functional Requirements

---

## 1. User Roles & Permissions Matrix (RBAC)

| Capability / Resource | `OWNER` | `ADMIN` | `BUILDER` | `VIEWER` |
|---|---|---|---|---|
| Manage Workspace Settings & Member Roles | Allow | Allow (except Owner) | Deny | Deny |
| Create / Rotate Encrypted Credentials | Allow | Allow | Use Existing Only | Deny |
| Create / Edit Draft Workflows & Test Runs | Allow | Allow | Allow | Deny |
| Publish / Pause / Rollback Workflows | Allow | Allow | Allow (Own/Team) | Deny |
| Export / Import n8n Workflow JSON | Allow | Allow | Allow | Export Only |
| Trigger Manual Executions & Retry Failed Steps | Allow | Allow | Allow | Deny |
| Approve / Reject `WAITING_APPROVAL` AI Steps | Allow | Allow | Allow | Deny |
| View Execution Logs, Step I/O & CRM Leads | Allow | Allow | Allow | Read Only (Masked Secrets) |
| View AI Token Usage & Cost Analytics | Allow | Allow | Allow | Allow |

---

## 2. Functional Requirements

### 2.1 Auth, Workspaces & Encrypted Credential Vault
- **FR-01 — Auth & Workspace Setup:** Support workspace registration (`POST /api/v1/auth/register`), JWT login + refresh token rotation (`bcryptjs`), and auto-provisioning of 3 starter workflow templates + demo leads.
- **FR-02 — Encrypted Secrets Vault:** Store third-party tokens (`GEMINI`, `RESEND`, `SLACK_WEBHOOK`, `HTTP_BEARER`, `HTTP_API_KEY`, `CRM_WEBHOOK`) encrypted at rest with **AES-256-GCM** using `CREDENTIALS_ENCRYPTION_KEY`. Never return raw secret values in any API response or execution step snapshot (mask as `****abcd`).

### 2.2 Visual Workflow Canvas & Lifecycle Governance
- **FR-03 — Visual React Flow DAG Editor:** Users add, move, connect, configure, and delete typed nodes on an interactive canvas (`@xyflow/react`) supporting undo/redo, auto-layout button, zoom/pan, and minimap.
- **FR-04 — Draft vs. Published Versioning (`Saving != Publishing`):** Edits save as a mutable draft version (`WorkflowVersion`). Publishing creates an immutable snapshot and sets `Workflow.activeVersionId`. Unpublishing or rolling back restores a prior `WorkflowVersion` cleanly.
- **FR-05 — Pre-Publish Graph Validator (`POST /api/v1/workflows/:id/validate`):**
  1. Rejects cyclic graphs (Kahn's topological sort check).
  2. Requires exactly 1 active Trigger node (`webhook_trigger`, `schedule_trigger`, or `manual_trigger`).
  3. Flags unreachable/orphan nodes and missing required node parameters.
  4. Warns if a `webhook_trigger` configured in `sync` mode lacks a reachable `respond_webhook` node on BOTH success and error paths.
  5. Warns if fallible nodes (`http_request`, `ai_classify_draft`) in `PUBLISHED` workflows lack `retryOnFail` or an error output / `errorWorkflowId`.
- **FR-06 — Pinned Test Data (`Test before Publish`):** Builders attach/save representative JSON sample payloads on trigger nodes (`pinnedTestData`) and execute isolated dry/test runs before publishing.

### 2.3 Focused Triggers & Core Nodes
- **FR-07 — Triggers (3 Types):**
  1. `webhook_trigger`: Generates unique endpoint `POST /api/v1/webhooks/:workspaceSlug/:webhookPath`; supports `responseMode: 'sync' | 'async'`, optional HMAC-SHA256 signature verification, and IP/rate throttling.
  2. `schedule_trigger`: Standard 5-field cron expression + IANA timezone (`cron-parser`), checked by scheduler tick when workflow is `PUBLISHED`.
  3. `manual_trigger`: Executed via UI "Run Workflow" button or `POST /api/v1/workflows/:id/execute`.
- **FR-08 — Core Nodes (8 Types):**
  1. `validate_schema`: Declarative field schema (`required`, `type`, `email`, `minLength`, `enum`). Valid payloads pass to `output(0)`; invalid payloads route to `output(1)` (`error`) with `{ error: "validation_error", message, details, request_schema }`.
  2. `condition_branch`: Evaluates rule groups (`AND`/`OR`) comparing resolved `{{expression}}` operands (`eq`, `neq`, `contains`, `gt`, `lt`, `gte`, `lte`, `exists`, `regex`) routing to `true` or `false` handles.
  3. `ai_classify_draft`: Invokes Gemini 2.5 Flash (or deterministic Sandbox) with strict JSON schema output returning `{ intentCategory, leadScore, sentiment, summary, extractedEntities, draftedEmailSubject, draftedEmailBody, confidence }`. Supports `requireHumanApproval` toggle.
  4. `http_request`: Executes REST calls (`GET/POST/PUT/PATCH/DELETE`) using credential injection, safe template interpolation, configurable timeout (`1s–30s`), `retryOnFail` (`maxTries: 1..5`, `waitBetweenTries: 500..5000ms`), and `onError` (`stopWorkflow` | `continueErrorOutput`).
  5. `crm_lead_action`: Performs `upsert_lead`, `update_stage`, `assign_owner`, or `add_note` directly against FlowForge's `CrmLead` table (plus optional external CRM webhook mirror).
  6. `notify_email_slack`: Sends templated emails via Resend adapter (or local sandbox preview) or Slack messages via Webhook adapter (or local sandbox capture).
  7. `delay_retry`: Schedules non-blocking resume after `delaySeconds` (`1s–86400s`) via BullMQ delayed job / local timer queue.
  8. `respond_webhook`: Returns structured HTTP status (`200–599`), JSON body, and headers for synchronous webhook flows.

### 2.4 Execution Engine, Error Handling & Human Approval
- **FR-09 — Safe Sandboxed Expression Engine:** Evaluates `{{trigger.body.email}}` or `{{nodes.ai_1.output.leadScore}}` using a strict path parser + allowlisted pure functions (`lower`, `upper`, `trim`, `default`, `jsonStringify`). **Zero `eval()` or arbitrary JS execution.**
- **FR-10 — Step-Level Telemetry & Retry from Failed Step:** Records `ExecutionStepLog` per node (`inputData`, `outputData`, `errorData`, `attemptNumber`, `durationMs`). Users can click **Retry Failed Step** (`POST /api/v1/executions/:id/retry`) to re-hydrate prior successful node outputs and re-run solely from the failed node onward!
- **FR-11 — Workflow-Level Error Workflow:** Workflows may assign `errorWorkflowId` (pointing to a `PUBLISHED` workflow containing an `error_trigger` or `webhook_trigger`). Whenever an unattended execution fails unexpectedly, the engine dispatches a structured failure payload `{ workflowId, executionId, failedNodeId, error, timestamp }` to the error workflow.
- **FR-12 — Human-in-the-Loop AI Approval Gate:** When `ai_classify_draft` (or downstream send action) has `requireHumanApproval = true` (or `confidence < threshold`), execution transitions to `WAITING_APPROVAL` and creates an `ApprovalRequest`. Approving resumes downstream nodes (`crm_lead_action`, `notify_email_slack`) with optional human edits; rejecting terminates branch cleanly as `CANCELLED`.

### 2.5 n8n JSON Export / Import & Templates
- **FR-13 — n8n-Compatible JSON Export (`GET /api/v1/workflows/:id/export/n8n`):** Maps FlowForge nodes, X/Y positions, `connections` object, `onError: "continueErrorOutput"`, `retryOnFail`, `maxTries`, `waitBetweenTries`, and `settings.errorWorkflow` to standard n8n workflow JSON.
- **FR-14 — n8n JSON Import (`POST /api/v1/workflows/import/n8n`):** Parses n8n JSON, maps supported trigger/if/http/set/wait/respond/langchain nodes into FlowForge equivalents, and surfaces explicit warnings for any unsupported third-party nodes.
- **FR-15 — Built-in Business Templates:** Ships with 3 ready-to-clone templates:
  1. *Website Lead Intake -> AI Qualify -> CRM + Approval Email*
  2. *API Enrichment Webhook with Retry & Error Alerting*
  3. *Scheduled Morning Pipeline Digest to Slack*

---

## 3. Non-Functional Requirements

| Category | Standard / Target | Implementation |
|---|---|---|
| **Security & SSRF Protection** | Zero credential leaks; block internal metadata/private IP targets in `http_request` prod mode | AES-256-GCM vault, secret redaction filter on logs/step snapshots, URL validator blocking `169.254.169.254` / RFC1918 in prod (configurable allowlist for local tests) |
| **Execution Safety** | Prevent infinite loops or runaway workflows | Max DAG nodes = 50/workflow, cycle rejection on save/validate, per-step timeout `30s`, per-execution step cap `100` |
| **AI Governance** | Strict structured output; token & USD budget enforcement | `@google/genai` `responseSchema` + Zod validation, `PromptVersion` tracking, `AiUsageLog`, workspace monthly token soft-limit warning |
| **Local Reliability** | Zero external Postgres/Redis/API keys needed to run 100% locally | PGlite embedded PG, `InProcessQueueAdapter` (supports delays, cron, retries), `SandboxAiProvider`, `SandboxNotificationAdapter` |
| **Observability** | Correlated logs and real-time canvas trace | `correlationId` propagated from webhook trigger through all steps, SSE live node status stream |
