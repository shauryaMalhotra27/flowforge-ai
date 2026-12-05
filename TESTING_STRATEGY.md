# FlowForge AI — Testing & Quality Assurance Strategy

**Project Folder:** `D:\freelancer projects\04-ai-workflow-builder`  
**Frameworks:** Vitest / Jest + Supertest (Backend), Playwright Chromium (E2E), Custom DAG & AI Evaluation Suite

---

## 1. Testing Pyramid & Quality Gates

| Layer | Scope | Tooling | Target Gate |
|---|---|---|---|
| **Unit Tests** | `DagValidatorService`, `ExpressionEvaluator`, `CryptoService`, `N8nSerializerService`, `SandboxAiProvider` | Vitest / Jest | >= 90% coverage on `src/engine/` |
| **API & Engine Integration** | NestJS controllers + full DAG execution against embedded `@electric-sql/pglite` + `InProcessQueueAdapter` | Supertest + PGlite | 100% of endpoints, webhooks, approvals, retries |
| **n8n Interoperability** | Export -> Validate schema -> Import roundtrip preserving nodes, edges, `onError`, and `retryOnFail` | Jest snapshot + schema assertion | Zero lost edges or node configs on supported nodes |
| **AI Node Evaluation** | 12 lead-enquiry samples verifying structured JSON, score range, entity extraction, and token logging | `npm run test:ai-eval` | 100% valid JSON output; >= 90% intent accuracy |
| **E2E Browser Tests** | React Flow canvas interactions, validation banner, pinned test run, live SSE trace, approval resume, CRM lead creation | Playwright Chromium | 5 core journeys passing with zero console errors |

---

## 2. Concrete Unit & Engine Test Cases

### 2.1 DAG Validator & Expression Sandbox
- `VAL-01`: Graph `A -> B -> A` returns `{ valid: false, code: 'CYCLE_DETECTED' }`.
- `VAL-02`: Disconnected node `D` returns `{ code: 'ORPHAN_NODE' }` warning/error.
- `VAL-03`: Sync `webhook_trigger` missing `respond_webhook` on `validate_schema` `output(1)` error branch flags `MISSING_ERROR_RESPONDER`.
- `EXPR-01`: `{{trigger.body.email | lower | trim}}` with `"  USER@Acme.IO "` resolves to `"user@acme.io"`.
- `EXPR-02`: Injection attempt `{{process.exit(1)}}` or `{{__proto__.polluted}}` safely evaluates to `undefined` without executing JS or mutating prototypes.

### 2.2 Crypto Vault & SSRF Security
- `SEC-01`: `CryptoService.encrypt()` produces distinct IVs per call and `decrypt()` restores exact secret; `GET /api/v1/credentials` only exposes `maskedPreview`.
- `SEC-02`: In `NODE_ENV=production`, `http_request` targeting `http://169.254.169.254/latest/meta-data` is blocked with `SSRF_BLOCKED`.

### 2.3 Execution Engine, Retries, Error Branches & Approvals
- `ENG-01 (Schema 400)`: Webhook receives `{ email: "bad-email" }` -> `validate_schema` routes `output(1)` -> `respond_webhook` returns HTTP `400` with `{ error: "validation_error", details: [...] }` and **zero** AI tokens consumed.
- `ENG-02 (Transient Retry)`: Mock HTTP endpoint returns `502` twice then `200` on attempt 3 -> `http_request` (`retryOnFail: true, maxTries: 3`) succeeds with `attemptNumber = 3`.
- `ENG-03 (Error Branch + Step Replay)`: Mock HTTP returns `500` on all 3 tries -> step logs `FAILED`, routes to error handler; after fixing mock endpoint, `POST /executions/:id/retry` skips steps 1–2 (reuses cached `outputData`) and succeeds from step 3 onward!
- `ENG-04 (Human Approval Pause/Resume)`: Workflow with `ai_classify_draft` (`requireHumanApproval: true`) pauses at `WAITING_APPROVAL` -> `POST /approvals/:id/decision` (`APPROVE`) resumes downstream `crm_lead_action` and creates `CrmLead` row.
- `ENG-05 (Error Workflow Guard)`: Unhandled crash in `PUBLISHED` workflow triggers assigned `errorWorkflowId`; if error workflow itself fails, `maxErrorDepth = 1` prevents infinite recursion.

### 2.4 n8n JSON Export / Import Roundtrip
- `N8N-01`: Export a 6-node lead pipeline -> verify JSON contains standard `nodes[]` (`n8n-nodes-base.webhook`, `n8n-nodes-base.if`, `n8n-nodes-base.httpRequest`), `connections` object, `onError: "continueErrorOutput"`, and `retryOnFail: true` -> re-import into new workflow -> assert identical node count and edge wiring.

---

## 3. Playwright End-to-End Scenarios (Headless Chromium)

1. **`e2e-01-template-validate-publish.spec.ts`:**
   - User logs in -> clones `"Website Lead Intake -> AI Qualify"` template -> opens `/workflows/[id]` -> verifies React Flow nodes render -> clicks **Validate** (0 errors) -> clicks **Publish** -> status updates to `PUBLISHED`.
2. **`e2e-02-webhook-approval-to-crm.spec.ts`:**
   - Send real `POST /api/v1/webhooks/:slug/lead-intake` payload via API request context -> navigate to `/approvals` -> inspect AI summary & drafted email -> click **Approve & Resume** -> navigate to `/leads` -> verify new `QUALIFIED` lead with score >= 75 exists!
3. **`e2e-03-canvas-add-node-and-test.spec.ts`:**
   - On `/workflows/[id]`, add a node via keyboard-accessible `+ Add Node` menu, configure `pinnedTestData`, click **Test Run**, and confirm SSE live execution strip turns `SUCCEEDED`.
4. **`e2e-04-execution-failure-and-retry.spec.ts`:**
   - Trigger workflow pointing at failing local test endpoint -> open `/executions/[id]` -> inspect red step error JSON -> fix URL / test mode -> click **Retry from Failed Step** -> verify new `SUCCEEDED` execution.
5. **`e2e-05-n8n-export-import-and-analytics.spec.ts`:**
   - Click **Export n8n JSON**, verify valid JSON download payload, re-import via Import modal, then open `/analytics` and confirm Recharts charts and AI cost totals render without horizontal overflow on desktop (`1440px`) and mobile (`390px`).

---

## 4. Pre-Release Verification Gate

1. `cd backend && npx tsc --noEmit && npm test && npm run test:ai-eval`
2. `cd web && npx tsc --noEmit && npm run build`
3. Boot backend (`:4004`) + frontend (`:3004`) with seeded PGlite -> execute `npx playwright test` -> 100% passing.
