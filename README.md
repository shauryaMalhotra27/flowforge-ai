# FlowForge AI — Visual DAG Workflow & Lead Automation Builder

FlowForge AI is an enterprise workflow orchestration platform pairing a **Next.js 16 + `@xyflow/react` Visual Node Studio** (`web/` on port `3004`) with a **NestJS 11 + Prisma 7 (`PGlite` / PostgreSQL) DAG Execution Engine** (`backend/` on port `4004`).

## Highlights

- **Interactive Visual Canvas (`@xyflow/react` v12)**: Dark-canvas DAG studio with category-accented custom nodes (`Trigger`, `Logic & Validation`, `AI Intelligence`, `CRM/Webhook Actions`), dashed red `err` handles, live JSON node inspector, and SSE execution status updates.
- **Kahn Cycle & Reliability Validator**: Enforces acyclic graphs, reachability checks, error branch / retry requirements on fallible HTTP nodes inside webhook flows, and global Error Workflow warnings.
- **Human-in-the-Loop Approval Pause Gates**: Workflows executing `ai_classify_draft` with `requireHumanApproval` pause cleanly at `WAITING_APPROVAL`, allow reviewers to approve or modify outreach payloads in `/approvals`, and resume downstream CRM lead upserts automatically.
- **AES-256-GCM Credential Vault**: Encrypts third-party keys at rest and strictly returns masked previews (`re_****9a21`) in API listings.
- **Bi-Directional n8n JSON Portability**: Exports FlowForge DAGs directly into n8n-compatible `nodes[]` + `connections{}` JSON and imports existing n8n JSON graphs into editable drafts.

## Quick Start

```powershell
# Terminal 1: Backend API (Port 4004)
cd backend
npm.cmd run db:setup
npm.cmd run build
npm.cmd run start

# Terminal 2: Visual Studio UI (Port 3004)
cd web
npm.cmd run build
npm.cmd run start
```

Demo Credentials (`acme-ops`): `owner@acme-ops.flowforge.io` / `DemoUser123!`

## Screenshots

| Screen | Preview |
|---|---|
| **Visual DAG Studio** — React Flow canvas, error branches, schema inspection & n8n JSON export | ![Visual DAG Studio](screenshots/03-visual-dag-studio.png) |
| **Workflow Automations Catalog** — Published intake & error handler pipelines | ![Workflows Catalog](screenshots/02-workflows-catalog.png) |
| **Human-in-the-Loop Approvals** — Pause-and-resume AI outreach gate | ![Approvals Console](screenshots/04-approvals-resumed.png) |
| **Automated CRM Leads** — AI-scored contacts upserted from workflows | ![CRM Leads](screenshots/05-crm-leads.png) |
| **AES-256-GCM Credential Vault** — Encrypted integration secrets | ![Credential Vault](screenshots/06-credential-vault.png) |
| **FlowForge Studio Sign-In** | ![Studio Login](screenshots/01-login.png) |
