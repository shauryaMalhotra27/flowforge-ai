# FlowForge AI — API, Webhook & SSE Specification

**Project Folder:** `D:\freelancer projects\04-ai-workflow-builder`  
**Base URL:** `http://localhost:4004/api/v1`

---

## 1. Conventions, Auth & Error Response Contract

- **Auth:** `Authorization: Bearer <accessToken>` on studio/API endpoints; `X-FlowForge-Signature: sha256=<hmac>` or `X-Webhook-Secret` on public webhooks (when signing enabled).
- **Error Shape (Aligned with n8n API Response Standards):**

```json
{
  "error": "validation_error",
  "message": "Workflow validation failed: Cycle detected between nodes 'Condition Branch' and 'AI Qualify'.",
  "details": [
    { "nodeId": "cond_1", "code": "CYCLE_DETECTED", "severity": "ERROR" }
  ],
  "request_id": "req_01JDF92AB7"
}
```

---

## 2. REST Endpoints Catalog

### 2.1 Auth, Credentials & Templates (`/auth`, `/credentials`, `/templates`)
| Method | Path | Auth / Roles | Purpose |
|---|---|---|---|
| `POST` | `/auth/register` | Public | Create Workspace + `OWNER` + seed 3 templates |
| `POST` | `/auth/login` | Public | Login returning access JWT + refresh token |
| `POST` | `/auth/refresh` | Refresh Token | Rotate refresh token |
| `GET` | `/credentials` | `OWNER`, `ADMIN`, `BUILDER` | List credentials with `maskedPreview` only (`****9a21`) |
| `POST` | `/credentials` | `OWNER`, `ADMIN` | Create AES-256-GCM encrypted credential |
| `DELETE` | `/credentials/:id` | `OWNER`, `ADMIN` | Delete credential |
| `GET` | `/templates` | Authenticated | List pre-built business workflow templates |
| `POST` | `/templates/:slug/clone` | `OWNER`, `ADMIN`, `BUILDER` | Instantiate template into editable `DRAFT` workflow |

### 2.2 Workflows, Lifecycle & n8n Portability (`/workflows`)
| Method | Path | Auth / Roles | Purpose |
|---|---|---|---|
| `GET` | `/workflows` | Authenticated | List workflows with `status`, latest execution badge, tags filter |
| `POST` | `/workflows` | `OWNER`, `ADMIN`, `BUILDER` | Create new workflow + initial `WorkflowVersion` |
| `GET` | `/workflows/:id` | Authenticated | Fetch workflow metadata, draft graph (`nodesJson`, `edgesJson`), active version ID |
| `PATCH` | `/workflows/:id` | `OWNER`, `ADMIN`, `BUILDER` | Save draft changes (`nodesJson`, `edgesJson`, `pinnedTestData`, `errorWorkflowId`) |
| `POST` | `/workflows/:id/validate` | `OWNER`, `ADMIN`, `BUILDER` | Run DAG validator (cycles, orphans, missing config, sync responder & error path checks) |
| `POST` | `/workflows/:id/publish` | `OWNER`, `ADMIN`, `BUILDER` | Validate & lock immutable `WorkflowVersion`, set `status = PUBLISHED` |
| `POST` | `/workflows/:id/pause` | `OWNER`, `ADMIN`, `BUILDER` | Pause live webhook/cron execution (`status = PAUSED`) |
| `GET` | `/workflows/:id/versions` | Authenticated | List version history (`versionNumber`, `isPublishedSnapshot`, `createdAt`) |
| `POST` | `/workflows/:id/versions/:versionId/rollback` | `OWNER`, `ADMIN`, `BUILDER` | Restore historical version into current draft |
| `POST` | `/workflows/:id/execute` | `OWNER`, `ADMIN`, `BUILDER` | Run manual or pinned-data test execution (`usePinnedData: true`) |
| `GET` | `/workflows/:id/export/n8n` | Authenticated | Export n8n-compatible JSON (`nodes[]`, `connections{}`, `settings.errorWorkflow`) |
| `POST` | `/workflows/import/n8n` | `OWNER`, `ADMIN`, `BUILDER` | Import n8n workflow JSON and return created workflow + compatibility warnings |

#### Example: `POST /api/v1/workflows/:id/validate`
**Response (`200 OK`):**
```json
{
  "valid": false,
  "status": "INVALID",
  "issues": [
    {
      "level": "ERROR",
      "nodeId": "http_enrich_1",
      "code": "MISSING_ERROR_BRANCH",
      "message": "Fallible node 'Enrich via Clearbit' in a sync webhook flow must wire its error handle or set retryOnFail."
    },
    {
      "level": "WARNING",
      "nodeId": "ai_qualify_1",
      "code": "NO_ERROR_WORKFLOW",
      "message": "Assign a workspace Error Workflow before publishing unattended workflows."
    }
  ]
}
```

#### Example: `GET /api/v1/workflows/:id/export/n8n`
**Response (`200 OK`):**
```json
{
  "name": "Qualify inbound website leads",
  "nodes": [
    {
      "id": "trig_webhook_1",
      "name": "Website Lead Webhook",
      "type": "n8n-nodes-base.webhook",
      "typeVersion": 2,
      "position": [80, 200],
      "parameters": { "path": "lead-intake", "responseMode": "responseNode", "httpMethod": "POST" }
    },
    {
      "id": "http_enrich_1",
      "name": "Enrich Company Profile",
      "type": "n8n-nodes-base.httpRequest",
      "typeVersion": 4,
      "position": [620, 200],
      "retryOnFail": true,
      "maxTries": 3,
      "waitBetweenTries": 3000,
      "onError": "continueErrorOutput",
      "parameters": { "method": "POST", "url": "https://api.example.com/enrich" }
    }
  ],
  "connections": {
    "Website Lead Webhook": {
      "main": [[{ "node": "Enrich Company Profile", "type": "main", "index": 0 }]]
    }
  },
  "settings": { "executionOrder": "v1", "errorWorkflow": "wf_global_error_alert" },
  "meta": { "exportedFrom": "FlowForge AI v1.0" }
}
```

### 2.3 Executions, Step Logs, Retries & Approvals (`/executions`, `/approvals`)
| Method | Path | Auth / Roles | Purpose |
|---|---|---|---|
| `GET` | `/executions` | Authenticated | Paginated runs (`workflowId`, `status`, `triggerType`) |
| `GET` | `/executions/:id` | Authenticated | Full run trace with ordered `ExecutionStepLog[]` |
| `GET` | `/executions/:id/stream` | Authenticated (SSE) | Server-Sent Events stream of live step transitions |
| `POST` | `/executions/:id/retry` | `OWNER`, `ADMIN`, `BUILDER` | Retry execution starting from failed step (`fromStepId` optional) |
| `GET` | `/approvals` | Authenticated | List `PENDING` / `APPROVED` / `REJECTED` human-in-the-loop gates |
| `POST` | `/approvals/:id/decision` | `OWNER`, `ADMIN`, `BUILDER` | `{ decision: "APPROVE" | "REJECT", editedPayload?, reviewNote? }` |

#### Example: `POST /api/v1/approvals/:id/decision`
**Request:**
```json
{
  "decision": "APPROVE",
  "editedPayload": {
    "draftedEmailSubject": "Acme Cloud Demo — Custom Enterprise Pricing",
    "draftedEmailBody": "Hi Elena, thanks for reaching out regarding 150 seats..."
  },
  "reviewNote": "Verified enterprise tier discount eligibility"
}
```
**Response (`200 OK`):**
```json
{
  "approvalId": "apr_01JDF991",
  "status": "APPROVED",
  "executionId": "exec_01JDF980",
  "resumedStatus": "RUNNING"
}
```

### 2.4 Public Webhook Ingestion, Leads & Analytics (`/webhooks`, `/leads`, `/analytics`)
| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/webhooks/:workspaceSlug/:webhookPath` | Public (optional HMAC) | Trigger `PUBLISHED` webhook workflow; returns sync `respond_webhook` status/body or `202` queued |
| `GET` | `/leads` | Authenticated | List built-in CRM leads filtered by `stage`, `minScore`, `q` |
| `PATCH` | `/leads/:id` | `OWNER`, `ADMIN`, `BUILDER` | Update lead `stage` or `assignedToEmail` |
| `GET` | `/analytics/overview` | Authenticated | Execution success rate, p95 duration, step failure leaderboard, AI tokens & USD cost |
| `GET` | `/health` | Public | DB + Queue + Cron ticker status |

---

## 3. Server-Sent Events (SSE) Contract (`/executions/:id/stream`)

Each SSE frame emits `event` + JSON `data`:
- `step:started`: `{ "executionId": "...", "nodeId": "ai_qualify_1", "attemptNumber": 1, "timestamp": "..." }`
- `step:succeeded`: `{ "executionId": "...", "nodeId": "ai_qualify_1", "branchTaken": "out", "durationMs": 420, "outputPreview": { "leadScore": 88, "intentCategory": "enterprise_demo" } }`
- `step:failed`: `{ "executionId": "...", "nodeId": "http_1", "attemptNumber": 3, "error": { "code": "upstream_error", "message": "HTTP 502 Bad Gateway" } }`
- `execution:waiting_approval`: `{ "executionId": "...", "approvalId": "apr_01", "nodeId": "ai_qualify_1" }`
- `execution:completed`: `{ "executionId": "...", "status": "SUCCEEDED", "durationMs": 980, "totalAiTokens": 612 }`
