import 'dotenv/config';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { GlobalExceptionFilter } from '../src/common/http-exception.filter';

describe('FlowForge AI Orchestrator Integration Tests', () => {
  let app: INestApplication;
  let token: string;

  beforeAll(async () => {
    const testDir = './data/test-flowforge-pg';
    fs.rmSync(testDir, { recursive: true, force: true });
    process.env.DATABASE_URL = `pglite://${testDir}`;
    process.env.GEMINI_API_KEY = '';

    execSync('npx tsx prisma/migrate-pglite.ts', { stdio: 'inherit', env: process.env });
    execSync('npx tsx prisma/seed.ts', { stdio: 'inherit', env: process.env });

    const modRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = modRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();

    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'owner@acme-ops.flowforge.io', password: 'DemoUser123!' })
      .expect(201);
    token = loginRes.body.accessToken;
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    fs.rmSync('./data/test-flowforge-pg', { recursive: true, force: true });
  });

  it('encrypts credentials safely, routes invalid webhooks to 400 error branch, pauses valid webhooks for human approval, resumes CRM upsert, and exports n8n JSON', async () => {
    // 1. Credential vault masks secret and never leaks plaintext
    const cred = await request(app.getHttpServer())
      .post('/api/v1/credentials')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Slack Webhook Key',
        providerType: 'SLACK_WEBHOOK',
        secretValue: 'xoxb-super-secret-99881',
      })
      .expect(201);
    expect(cred.body.maskedPreview).toBe('xox****9881');
    expect(cred.body.encryptedPayload).toBeUndefined();

    // 2. Invalid webhook payload takes error branch (output 1) -> Respond 400
    await request(app.getHttpServer())
      .post('/api/v1/webhooks/acme-ops/lead-intake')
      .send({ email: 'not-an-email', fullName: '' })
      .expect(400);

    // 3. Valid enterprise lead pauses at human approval gate -> 202 queued_for_review
    const accepted = await request(app.getHttpServer())
      .post('/api/v1/webhooks/acme-ops/lead-intake')
      .send({
        email: 'jordan.enterprise@globalcorp.io',
        fullName: 'Jordan Global',
        company: 'GlobalCorp',
        message: 'We need enterprise SSO automation pricing for 250 seats urgently.',
      })
      .expect(202);
    expect(accepted.body.status).toBe('queued_for_review');
    expect(accepted.body.approvalId).toBeDefined();

    // 4. Approve pause gate -> resumes DAG execution -> upserts Lead into CRM
    const approved = await request(app.getHttpServer())
      .post(`/api/v1/approvals/${accepted.body.approvalId}/decision`)
      .set('Authorization', `Bearer ${token}`)
      .send({ decision: 'APPROVE', reviewNote: 'Qualified high-fit enterprise account' })
      .expect(201);
    expect(approved.body.resumedStatus).toBe('SUCCEEDED');

    const leads = await request(app.getHttpServer())
      .get('/api/v1/leads')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(leads.body.some((l: any) => l.email === 'jordan.enterprise@globalcorp.io' && l.stage === 'QUALIFIED')).toBe(true);

    // 5. Export n8n JSON
    const wfs = await request(app.getHttpServer())
      .get('/api/v1/workflows')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const n8nJson = await request(app.getHttpServer())
      .get(`/api/v1/workflows/${wfs.body[0].id}/export/n8n`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(n8nJson.body.nodes.length).toBeGreaterThan(0);
    expect(n8nJson.body.meta.exportedFrom).toBe('FlowForge AI v1.0');
  }, 30_000);
});
