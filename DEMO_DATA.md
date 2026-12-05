# FlowForge AI — Seed Workspace & Test Data

- **Workspace:** Acme Revenue Operations (`acme-ops`)
- **Accounts (Password: `DemoUser123!`):** `owner@acme-ops.flowforge.io` (`OWNER`), `builder@acme-ops.flowforge.io` (`BUILDER`)
- **Public Webhook Endpoint:** `POST http://localhost:4004/api/v1/webhooks/acme-ops/lead-intake`
- **Seeded Workflows:** `Qualify inbound website leads` (`PUBLISHED`), `Notify Ops on Workflow Failure` (`PUBLISHED` error handler)
- **Seeded Approval Gate:** Waiting AI draft & enterprise score (`92`) for `elena.rostova@northstar.io` (Northstar Logistics) ready to approve and resume into `/leads`.
