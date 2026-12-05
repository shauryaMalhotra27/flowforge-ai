# FlowForge AI — Database Design

**Project Folder:** `D:\freelancer projects\04-ai-workflow-builder`  
**Database Engine:** PostgreSQL 16 (Production) / Embedded `@electric-sql/pglite` (Local)  
**ORM:** Prisma 7 (`prisma.config.ts`)

---

## 1. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    Workspace ||--o{ User : "contains"
    Workspace ||--o{ Credential : "secures"
    Workspace ||--o{ Workflow : "owns"
    Workspace ||--o{ WorkflowExecution : "runs"
    Workspace ||--o{ ApprovalRequest : "reviews"
    Workspace ||--o{ CrmLead : "stores"
    Workspace ||--o{ AiUsageLog : "tracks"
    Workspace ||--o{ AuditLog : "records"

    User ||--o{ RefreshToken : "holds"
    User ||--o{ Workflow : "authors"
    User ||--o{ ApprovalRequest : "reviews"

    Workflow ||--o{ WorkflowVersion : "versions"
    Workflow ||--o{ WorkflowExecution : "spawns"
    Workflow ||--o| Workflow : "error_handler"

    WorkflowVersion ||--o{ WorkflowExecution : "executed_as"
    WorkflowExecution ||--o{ ExecutionStepLog : "traces"
    WorkflowExecution ||--o| ApprovalRequest : "pauses_at"
    WorkflowExecution ||--o{ AiUsageLog : "consumes"
    WorkflowExecution ||--o{ CrmLead : "creates_or_updates"
```

---

## 2. Enums & Domain Types

- **`WorkspaceRole`:** `OWNER`, `ADMIN`, `BUILDER`, `VIEWER`
- **`CredentialProvider`:** `GEMINI`, `RESEND`, `SLACK_WEBHOOK`, `HTTP_BEARER`, `HTTP_API_KEY`, `CRM_WEBHOOK`
- **`WorkflowStatus`:** `DRAFT`, `PUBLISHED`, `PAUSED`, `ARCHIVED`
- **`ValidationStatus`:** `VALID`, `INVALID`, `WARNING`
- **`TriggerType`:** `WEBHOOK`, `CRON`, `MANUAL`, `ERROR_WORKFLOW`, `RETRY`
- **`ExecutionStatus`:** `QUEUED`, `RUNNING`, `WAITING_DELAY`, `WAITING_APPROVAL`, `SUCCEEDED`, `FAILED`, `CANCELLED`
- **`StepStatus`:** `PENDING`, `RUNNING`, `SUCCEEDED`, `FAILED`, `SKIPPED`, `WAITING_APPROVAL`
- **`ApprovalStatus`:** `PENDING`, `APPROVED`, `REJECTED`
- **`LeadStage`:** `NEW`, `QUALIFIED`, `CONTACTED`, `WON`, `DISQUALIFIED`

---

## 3. Complete Table & Column Definitions

### 3.1 `workspaces` (`Workspace`)
| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `UUID` | PK | Workspace ID |
| `name` | `VARCHAR(120)` | NOT NULL | Workspace name |
| `slug` | `VARCHAR(80)` | UNIQUE, NOT NULL | Used in webhook path `/webhooks/:slug/:path` |
| `webhookSigningSecret` | `VARCHAR(128)` | NOT NULL | HMAC-SHA256 verification key |
| `aiMonthlyTokenBudget` | `INTEGER` | DEFAULT `1000000` | Soft budget alert ceiling |
| `createdAt` / `updatedAt` | `TIMESTAMPTZ` | Auto | Timestamps |

### 3.2 `users` (`User`)
| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `UUID` | PK | User ID |
| `workspaceId` | `UUID` | FK -> `workspaces.id` CASCADE | Owning workspace |
| `email` | `VARCHAR(255)` | NOT NULL | User email |
| `passwordHash` | `VARCHAR(255)` | NOT NULL | `bcryptjs` hash |
| `fullName` | `VARCHAR(120)` | NOT NULL | Full name |
| `role` | `WorkspaceRole` | DEFAULT `BUILDER` | RBAC role |
| `createdAt` / `updatedAt` | `TIMESTAMPTZ` | Auto | Timestamps |
| *Unique Constraint* | `(workspaceId, email)` | UNIQUE | Per-workspace email |

### 3.3 `credentials` (`Credential`)
| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `UUID` | PK | Credential ID |
| `workspaceId` | `UUID` | FK -> `workspaces.id` CASCADE | Tenant owner |
| `name` | `VARCHAR(100)` | NOT NULL | Friendly label e.g. `"Prod Resend Key"` |
| `providerType` | `CredentialProvider` | NOT NULL | Provider category |
| `encryptedPayload` | `TEXT` | NOT NULL | AES-256-GCM ciphertext (Base64) |
| `iv` | `VARCHAR(64)` | NOT NULL | Random 12-byte IV (Base64) |
| `authTag` | `VARCHAR(64)` | NOT NULL | GCM authentication tag |
| `maskedPreview` | `VARCHAR(32)` | NOT NULL | Safe UI preview e.g. `re_****9a21` |
| `lastUsedAt` | `TIMESTAMPTZ` | NULLABLE | Audit timestamp |
| `createdById` | `UUID` | FK -> `users.id` | Creator |
| `createdAt` / `updatedAt` | `TIMESTAMPTZ` | Auto | Timestamps |

### 3.4 `workflows` (`Workflow`)
| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `UUID` | PK | Workflow ID |
| `workspaceId` | `UUID` | FK -> `workspaces.id` CASCADE | Tenant owner |
| `name` | `VARCHAR(140)` | NOT NULL | Verb-first name (`Qualify inbound website leads`) |
| `slug` | `VARCHAR(120)` | NOT NULL | Slug identifier |
| `description` | `TEXT` | NOT NULL | Explains *what* and *why* |
| `status` | `WorkflowStatus` | DEFAULT `DRAFT` | Lifecycle status |
| `tags` | `TEXT[]` | DEFAULT `{}` | Lowercase discovery tags |
| `activeVersionId` | `UUID` | NULLABLE | Points to live published `WorkflowVersion` |
| `draftVersionId` | `UUID` | NULLABLE | Points to latest editable `WorkflowVersion` |
| `errorWorkflowId` | `UUID` | FK -> `workflows.id`, NULLABLE | Target workflow triggered on unhandled crash |
| `webhookPath` | `VARCHAR(120)` | NULLABLE | Route token for `webhook_trigger` |
| `cronExpression` | `VARCHAR(64)` | NULLABLE | 5-field cron for `schedule_trigger` |
| `timezone` | `VARCHAR(64)` | DEFAULT `'UTC'` | IANA timezone |
| `nextRunAt` | `TIMESTAMPTZ` | NULLABLE | Pre-computed next cron execution |
| `createdById` | `UUID` | FK -> `users.id` | Author |
| `createdAt` / `updatedAt` | `TIMESTAMPTZ` | Auto | Timestamps |
| *Unique Constraints* | `(workspaceId, webhookPath)` | UNIQUE | Unique live webhook path per workspace |

### 3.5 `workflow_versions` (`WorkflowVersion`)
| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `UUID` | PK | Version ID |
| `workflowId` | `UUID` | FK -> `workflows.id` CASCADE | Parent workflow |
| `versionNumber` | `INTEGER` | NOT NULL | Auto-increment per workflow (`1, 2, 3...`) |
| `nodesJson` | `JSONB` | NOT NULL | React Flow typed nodes + configs + retry/error flags |
| `edgesJson` | `JSONB` | NOT NULL | React Flow edges + `sourceHandle` (`out` / `err` / `true` / `false`) |
| `pinnedTestData` | `JSONB` | DEFAULT `{}` | Mock payloads keyed by `nodeId` for Stage 4 testing |
| `validationStatus` | `ValidationStatus` | DEFAULT `VALID` | Result of DAG validator |
| `validationIssues` | `JSONB` | DEFAULT `[]` | Array of `{ level, nodeId, code, message }` |
| `isPublishedSnapshot` | `BOOLEAN` | DEFAULT `false` | Immutable once published |
| `createdById` | `UUID` | FK -> `users.id` | Editor |
| `createdAt` | `TIMESTAMPTZ` | DEFAULT `now()` | Timestamp |
| *Unique Constraint* | `(workflowId, versionNumber)` | UNIQUE | Sequential version integrity |

### 3.6 `workflow_executions` (`WorkflowExecution`)
| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `UUID` | PK | Execution ID |
| `workspaceId` | `UUID` | FK -> `workspaces.id` CASCADE | Tenant owner |
| `workflowId` | `UUID` | FK -> `workflows.id` CASCADE | Executed workflow |
| `workflowVersionId` | `UUID` | FK -> `workflow_versions.id` | Exact version run |
| `triggerType` | `TriggerType` | NOT NULL | `WEBHOOK`, `CRON`, `MANUAL`, `ERROR_WORKFLOW`, `RETRY` |
| `status` | `ExecutionStatus` | DEFAULT `QUEUED` | Lifecycle state |
| `correlationId` | `VARCHAR(64)` | NOT NULL | Trace ID across webhook & steps |
| `triggerPayload` | `JSONB` | NOT NULL | Initial incoming payload |
| `finalOutput` | `JSONB` | NULLABLE | Output returned by last/respond node |
| `errorSummary` | `TEXT` | NULLABLE | Clean error message if failed |
| `parentExecutionId` | `UUID` | NULLABLE | Original execution ID if retried |
| `startedAt` | `TIMESTAMPTZ` | DEFAULT `now()` | Start time |
| `finishedAt` | `TIMESTAMPTZ` | NULLABLE | Completion time |
| `durationMs` | `INTEGER` | NULLABLE | Total runtime |
| `totalAiTokens` | `INTEGER` | DEFAULT `0` | Sum of step AI tokens |
| `totalAiCostUsd` | `DECIMAL(10,6)` | DEFAULT `0` | Total AI spend |

### 3.7 `execution_step_logs` (`ExecutionStepLog`)
| Column | Type | Constraints | Description |
|---|---|---|---|
| `id` | `UUID` | PK | Step Log ID |
| `executionId` | `UUID` | FK -> `workflow_executions.id` CASCADE | Parent execution |
| `nodeId` | `VARCHAR(80)` | NOT NULL | Graph node ID |
| `nodeName` | `VARCHAR(120)` | NOT NULL | Human label e.g. `"Classify Lead"` |
| `nodeType` | `VARCHAR(60)` | NOT NULL | `validate_schema`, `ai_classify_draft`, etc. |
| `sequenceOrder` | `INTEGER` | NOT NULL | Deterministic run sequence `1..N` |
| `status` | `StepStatus` | NOT NULL | `RUNNING`, `SUCCEEDED`, `FAILED`, `WAITING_APPROVAL` |
| `attemptNumber` | `INTEGER` | DEFAULT `1` | Incremented by `retryOnFail` |
| `branchTaken` | `VARCHAR(32)` | NULLABLE | `out`, `err`, `true`, `false` |
| `inputData` | `JSONB` | NOT NULL | Sanitized input snapshot |
| `outputData` | `JSONB` | NULLABLE | Produced output JSON |
| `errorData` | `JSONB` | NULLABLE | `{ code, message, retryable }` |
| `startedAt` / `finishedAt` | `TIMESTAMPTZ` | Auto/Null | Timestamps |
| `durationMs` | `INTEGER` | NULLABLE | Execution duration |

### 3.8 `approval_requests`, `crm_leads`, `workflow_templates`, `ai_usage_logs`, `audit_logs`, `refresh_tokens`
- **`approval_requests`:** `id`, `workspaceId`, `executionId` (FK), `stepLogId` (FK), `nodeId`, `actionSummary`, `proposedPayload` (`JSONB`), `status` (`ApprovalStatus`), `reviewedById` (FK nullable), `reviewNote`, `reviewedAt`, `createdAt`.
- **`crm_leads`:** `id`, `workspaceId`, `sourceExecutionId` (FK nullable), `email` (unique per workspace), `fullName`, `company`, `intentCategory`, `leadScore` (`0..100`), `stage` (`LeadStage`), `assignedToEmail`, `aiSummary`, `draftedEmailSubject`, `draftedEmailBody`, `rawEnquiry` (`JSONB`), `createdAt`, `updatedAt`.
- **`workflow_templates`:** `id`, `slug` (unique), `name`, `category`, `description`, `nodesJson` (`JSONB`), `edgesJson` (`JSONB`), `samplePayload` (`JSONB`).
- **`ai_usage_logs`:** `id`, `workspaceId`, `executionId` (FK), `stepLogId` (FK), `provider` (`GEMINI` | `SANDBOX`), `model`, `promptVersion`, `inputTokens`, `outputTokens`, `estimatedCostUsd`, `latencyMs`, `structuredOutputValid`, `createdAt`.
- **`audit_logs` & `refresh_tokens`:** Standard tenant security audit trail and hashed JWT refresh token registry.

---

## 4. Indexing Strategy

| Table | Index Definition | Purpose |
|---|---|---|
| `workflows` | `(workspaceId, status, updatedAt DESC)` | Workflow list & active filtering |
| `workflows` | `(status, nextRunAt)` | 30-second cron scheduler sweep finds due `PUBLISHED` workflows only |
| `workflow_executions` | `(workspaceId, workflowId, startedAt DESC)` | Fast execution history tab & monitoring |
| `workflow_executions` | `(workspaceId, status, startedAt DESC)` | Filter failed/waiting-approval runs globally |
| `execution_step_logs` | `(executionId, sequenceOrder ASC)` | Rehydrate DAG step outputs for live viewer & retry-from-failed |
| `approval_requests` | `(workspaceId, status, createdAt DESC)` | Pending human-in-the-loop inbox |
| `crm_leads` | `(workspaceId, stage, leadScore DESC)` | Lead pipeline sorting & CRM upsert |
| `ai_usage_logs` | `(workspaceId, createdAt DESC)` | Monthly token budget & cost analytics |

---

## 5. Sample Seed Workflow Graph JSON

```json
{
  "name": "Qualify inbound website leads",
  "description": "Validates form webhook payloads, classifies lead intent with Gemini, routes high-fit prospects for human approval, and upserts CRM leads.",
  "nodesJson": [
    {
      "id": "trig_webhook_1",
      "type": "webhook_trigger",
      "position": { "x": 80, "y": 200 },
      "data": { "label": "Website Lead Webhook", "webhookPath": "lead-intake", "responseMode": "sync" }
    },
    {
      "id": "val_schema_1",
      "type": "validate_schema",
      "position": { "x": 340, "y": 200 },
      "data": {
        "label": "Validate Enquiry Schema",
        "rules": [
          { "field": "email", "type": "email", "required": true },
          { "field": "fullName", "type": "string", "required": true, "minLength": 2 },
          { "field": "message", "type": "string", "required": true, "minLength": 10 }
        ]
      }
    },
    {
      "id": "ai_qualify_1",
      "type": "ai_classify_draft",
      "position": { "x": 620, "y": 140 },
      "data": {
        "label": "AI Qualify & Draft Outreach",
        "promptVersion": "lead_qualify_v1.2",
        "requireHumanApproval": true,
        "retryOnFail": true,
        "maxTries": 3,
        "waitBetweenTries": 2000,
        "onError": "continueErrorOutput"
      }
    }
  ]
}
```
