# FlowForge AI — Feature Catalog

1. **Multi-Node DAG Engine**: Executes `webhook_trigger`, `manual_trigger`, `validate_schema`, `condition_branch`, `ai_classify_draft`, `crm_lead_action`, `http_request` (`retryOnFail` + `continueErrorOutput`), `notify_email_slack`, and `respond_webhook` with `{{trigger.body.*}}` expression resolution.
2. **Pre-Publish Validation & Version Snapshots**: Runs topological cycle detection and error-handling validation before locking immutable `WorkflowVersion` snapshots for production webhooks.
3. **Human Approval Inbox (`/approvals`)**: Inspect AI lead qualification score & drafted email payload and resume downstream steps or cancel execution safely.
4. **Encrypted Credential Vault (`/credentials`)**: AES-256-GCM cipher with per-secret random 12-byte IV + authentication tag.
5. **Template Blueprints & n8n Interoperability**: One-click template cloning plus lossless n8n JSON export/import.
6. **CRM Lead Pipeline & FinOps Telemetry**: Tracks captured leads with score/stage attribution back to the originating execution run.
