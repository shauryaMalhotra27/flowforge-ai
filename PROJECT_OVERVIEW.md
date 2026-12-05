# FlowForge AI — Project Overview

**Project Folder:** `D:\freelancer projects\04-ai-workflow-builder`  
**Product Name:** **FlowForge AI**  
**Category:** AI Agents · Business Automation · Visual DAG Workflow Builder  
**Version:** 1.0 (Blueprint)

---

## 1. Product Vision

FlowForge AI is a focused, production-grade visual workflow automation platform engineered specifically for business operations, lead intake, AI qualification, CRM synchronization, and multi-channel follow-ups. Using an interactive drag-and-drop React Flow (`@xyflow/react`) canvas paired with a deterministic NestJS DAG execution engine, teams connect triggers (Webhooks, Cron Schedules, Manual Runs), validation gates, conditional branches, Gemini AI classification/drafting nodes, HTTP integrations, CRM lead actions, and notification steps in minutes.

Crucially, FlowForge AI embraces a **disciplined, focused scope**: rather than superficially cloning hundreds of bloated n8n connectors, it nails reliability, schema validation, step-level error branching, human-in-the-loop AI approval gates, step-level retry/replay, and **clean n8n-compatible JSON export/import**—making workflows immediately portable to enterprise n8n instances.

---

## 2. Problem Statement

Small businesses, growth teams, and freelance automation consultants hit consistent friction when building AI-powered operational workflows:

1. **Fragile "Happy-Path Only" Automations:** Most visual builders fail silently when an upstream webhook sends malformed JSON, a third-party API returns HTTP `429`, or an LLM produces unexpected text—dropping customer leads without alerts or retries.
2. **Untracked AI Costs & Unchecked External Actions:** Wiring an LLM directly into an outbound email node risks sending hallucinated pricing quotes or broken promises straight to prospects without confidence checks or human review.
3. **Zero Debugging Visibility & Replay:** When step 5 of an 8-step lead workflow fails due to an expired API token, teams shouldn't lose the lead or re-trigger steps 1–4; they need exact per-node input/output snapshots and one-click **Retry from Failed Step**.
4. **Vendor Lock-In vs. Heavy Self-Hosting:** Pure SaaS tools (Zapier/Make) get expensive quickly at scale and lack typed AI governance, while raw code scripts aren't editable by ops teams. Teams need a self-contained visual builder that also exports standard n8n workflow JSON.

---

## 3. Target Audience & User Personas

| Persona | Role in System | Primary Goals | Pain Points Solved |
|---|---|---|---|
| **Marcus Vance — RevOps / Automation Lead** | `OWNER` / `ADMIN` | Build reliable lead-intake pipelines, manage encrypted API credentials, assign error workflows, monitor AI token spend and SLA reliability. | Stops dropped leads via `validate_schema`, `retryOnFail`, error branches, and workflow-level error alerts. |
| **Priya Nair — Automation Engineer / Consultant** | `BUILDER` | Rapidly prototype DAG workflows on React Flow canvas, test with pinned sample payloads, debug step-by-step execution JSON, export n8n JSON for clients. | Eliminates blind trial-and-error; live SSE execution highlights nodes green/red with exact input/output diffs. |
| **Liam O'Connor — Sales Ops Manager** | `BUILDER` / Reviewer | Review AI-classified leads in built-in CRM view, approve or edit high-value AI-drafted outreach emails before sending. | Prevents AI outreach hallucinations via explicit `WAITING_APPROVAL` human review gates. |
| **Hannah Kim — Operations Analyst** | `VIEWER` | Inspect execution logs, check success rates, filter failed runs, and verify lead flow KPIs. | Read-only safety prevents accidental edits to live published workflows. |

---

## 4. Core Business Use Cases

### Use Case 1: Automated Website Lead Intake -> AI Qualification -> CRM -> Human-Approved Outreach
A prospect submits an enquiry form on a SaaS marketing website (`POST /api/v1/webhooks/acme-ops/lead-intake`):
1. **Webhook Trigger** receives `{ name, email, company, message, source }` (verifies optional HMAC signature).
2. **Validate Schema Node** enforces required fields and email format. Invalid payloads branch immediately to **Respond Webhook (`400 validation_error`)** with per-field details—never polluting the CRM or wasting LLM tokens.
3. **AI Classify & Draft Node** (Gemini 2.5 Flash / Sandbox) classifies intent (`enterprise_demo | pricing_inquiry | partnership | support_redirect | spam`), computes a `0–100` lead fit score, extracts `{ companySize, useCase }`, and drafts a tailored outreach email while logging tokens and cost.
4. **Condition / Branch Node** splits flow:
   - `spam` -> log & exit cleanly (`200 OK`).
   - `leadScore >= 75` (`enterprise_demo`) -> **CRM Lead Action** (`upsert_lead` stage `QUALIFIED`), **Email/Slack Alert** to `#enterprise-sales`, and pauses at **Human Approval Gate** before dispatching the personalized email, then schedules a **Delay (48h) + Follow-Up Task**.
   - `leadScore < 75` -> creates `NEW` lead and sends standard welcome confirmation.

### Use Case 2: Scheduled Daily Digest & Stale Lead Follow-Up (`Cron Trigger`)
Every weekday at `09:00 UTC` (`0 9 * * 1-5`), a scheduled workflow queries stale leads via `http_request` / `crm_lead_action`, uses Gemini to summarize top 5 follow-up priorities, and posts a structured digest to Slack—protected by a workflow-level **Error Workflow** if Slack returns `502`.

### Use Case 3: Resilient API Sync with Step-Level Retry & Error Branching
An `http_request` node pushing enriched lead data to an external webhook configures `retryOnFail: true`, `maxTries: 3`, `waitBetweenTries: 3000`, and `onError: 'continueErrorOutput'`. Transient `429` bursts self-heal; persistent `5xx` errors route cleanly via the red bottom error handle to a Slack alert + incident log without crashing silently.

### Use Case 4: Draft -> Validate -> Test (Pinned Data) -> Publish -> Export to n8n
Following n8n's 6-stage lifecycle (`PLAN -> BUILD -> VALIDATE -> TEST -> PUBLISH -> HANDOFF`), builders test workflows with pinned mock JSON, inspect a pre-publish validation checklist (zero cycles, zero orphaned nodes, fallible nodes wired, credentials verified), publish immutable `WorkflowVersion` snapshots, and export clean `.n8n.json` files.

---

## 5. Unique Selling Propositions (USPs)

1. **Focused Lead-Management & Ops Engine (No Bloat):** Ships with a complete built-in `CrmLead` store, encrypted `Credential` vault, and pre-built templates so workflows execute end-to-end immediately after clone—no third-party account signup needed to demonstrate real automation.
2. **First-Class Error Handling & Self-Healing Architecture:** Inspired by production n8n engineering standards: declarative schema validation (`400` vs `5xx`), node-level `retryOnFail`, dual-port (`Success` + `Error`) routing, and global `errorWorkflowId` fallback.
3. **Human-in-the-Loop AI Pause & Resume:** AI nodes support `requireApproval = true`, cleanly suspending DAG execution (`WAITING_APPROVAL`) until a human approves or edits the proposed payload—preventing autonomous AI misfires.
4. **Bidirectional n8n JSON Portability:** Exports workflows to valid n8n JSON (including `connections`, `onError`, `retryOnFail`, `settings.errorWorkflow`, and sticky-note stage annotations) and imports compatible n8n workflows back onto the React Flow canvas.
5. **Real-Time Canvas Execution Overlay:** Server-Sent Events (SSE) animate active edges and color-code nodes (`Running`, `Succeeded`, `Error Branch`, `Waiting Approval`) live as steps run.

---

## 6. Competitor & Reference Product Analysis

| Platform | Strengths | Gaps Addressed by FlowForge AI |
|---|---|---|
| **n8n** | Powerful node ecosystem, self-hostable | Complex 400+ node UI overwhelms SME teams; no built-in lead CRM/approval inbox or per-execution AI token budget dashboard out-of-the-box |
| **Zapier / Make** | Easy cloud onboarding | High per-task pricing, weak typed schema error branching, zero self-hostable TypeScript code ownership or prompt version tracking |
| **LangFlow / Dify** | Good for LLM prompt chains | Weak general business automation (webhook response shaping, cron triggers, HTTP retries, CRM upsert, n8n export) |

---

## 7. Scope Boundary: MVP (v1.0) vs. Phase 2 Enhancements

### MVP Scope (Included in Current Blueprint)
- Multi-user workspace with JWT + RBAC (`OWNER`, `ADMIN`, `BUILDER`, `VIEWER`) and AES-256-GCM encrypted `Credential` vault.
- Visual **React Flow (`@xyflow/react`) Canvas** (`/workflows/[id]`) with drag-and-drop node palette, pan/zoom, minimap, dual-port connections (`success` / `error` or `true` / `false`), node inspector drawer, pinned test data editor, and Draft vs. Published version management.
- **3 Triggers:** `webhook_trigger` (sync/async), `schedule_trigger` (5-field cron), `manual_trigger`.
- **8 Focused Core Nodes:** `validate_schema`, `condition_branch`, `ai_classify_draft`, `http_request`, `crm_lead_action`, `notify_email_slack`, `delay_retry`, `respond_webhook`.
- **DAG Execution Engine** with safe AST expression interpolation (`{{trigger.body.email}}`), step-level snapshots, exponential retry, error-output branching, workflow-level `errorWorkflowId`, **Resume/Retry from Failed Step**, and **Human Approval Inbox**.
- **Built-in CRM Leads View** (`/leads`), **Pre-built Templates Gallery** (`/templates`), **Execution Logs & Live SSE Viewer** (`/executions`), **Analytics & AI Cost Dashboard** (`/analytics`), and **n8n JSON Export/Import**.

### Phase 2 Enhancements (Post-MVP)
- Sub-workflow invocation (`Execute Sub-Workflow` node) for modular reusable business pipelines.
- Loop / Batch Split node for array pagination over large CRM imports.
- OAuth2 token auto-refresh for HubSpot/Salesforce/Google Workspace credentials.

---

## 8. Portfolio Value & Success Metrics

- **Technical KPIs:** Cycle/graph validation `< 20ms`; local DAG step dispatch latency `< 50ms`; 100% deterministic sandbox execution when external API keys are absent; full step replay fidelity on failed workflows.
- **Portfolio Value:** Demonstrates mastery of visual graph editors (`@xyflow/react`), topological DAG execution engines, event-driven BullMQ queues, safe expression evaluation, AES-256-GCM secret management, structured AI guardrails, and n8n ecosystem interoperability.
