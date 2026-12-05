# FlowForge AI — Deployment Guide

1. Configure PostgreSQL 16 DSN in `DATABASE_URL` and a 32+ character `CREDENTIAL_MASTER_KEY` for AES-256-GCM encryption.
2. Run `npx prisma migrate deploy` and start the API (`node dist/src/main.js`).
3. Deploy `web/` behind HTTPS with `NEXT_PUBLIC_API_URL` configured.
