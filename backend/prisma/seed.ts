import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PGlite } from '@electric-sql/pglite';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaPGlite } from 'pglite-prisma-adapter';
import { PrismaClient } from '../generated/prisma/client';

async function main() {
  const dbUrl = process.env.DATABASE_URL ?? 'pglite://./data/flowforge-pg';
  let prisma: PrismaClient;
  let pgLite: PGlite | undefined;
  let pgPool: Pool | undefined;

  if (dbUrl.startsWith('pglite://')) {
    const dir = dbUrl.replace('pglite://', '');
    fs.mkdirSync(path.dirname(dir), { recursive: true });
    pgLite = new PGlite(dir);
    await pgLite.waitReady;
    prisma = new PrismaClient({ adapter: new PrismaPGlite(pgLite) as any });
  } else {
    pgPool = new Pool({ connectionString: dbUrl });
    prisma = new PrismaClient({ adapter: new PrismaPg(poolOrFail(pgPool)) as any });
  }

  function poolOrFail(p: Pool | undefined) {
    return p!;
  }

  const existing = await prisma.workspace.findUnique({ where: { slug: 'acme-ops' } });
  if (existing) {
    console.log('Seed skipped: Acme Revenue Operations already seeded');
    await prisma.$disconnect();
    if (pgPool) await pgPool.end();
    if (pgLite) await pgLite.close();
    return;
  }

  const pwHash = await bcrypt.hash('DemoUser123!', 10);

  const ws = await prisma.workspace.create({
    data: {
      name: 'Acme Revenue Operations',
      slug: 'acme-ops',
      webhookSigningSecret: 'whsec_acme_ops_demo_secret_8812a',
      aiMonthlyTokenBudget: 1_500_000,
    },
  });

  const owner = await prisma.user.create({
    data: {
      workspaceId: ws.id,
      email: 'owner@acme-ops.flowforge.io',
      passwordHash: pwHash,
      fullName: 'Nadia Patel',
      role: 'OWNER',
    },
  });

  await prisma.user.create({
    data: {
      workspaceId: ws.id,
      email: 'builder@acme-ops.flowforge.io',
      passwordHash: pwHash,
      fullName: 'Lucas Meyer',
      role: 'BUILDER',
    },
  });

  // AES-256-GCM sample masked credential
  const masterKey = crypto
    .createHash('sha256')
    .update(process.env.CREDENTIAL_MASTER_KEY || 'flowforge-32byte-master-key-dev01')
    .digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', masterKey, iv);
  const enc = Buffer.concat([cipher.update(JSON.stringify({ apiKey: 're_demo_sandbox_9a21' }), 'utf8'), cipher.final()]);
  await prisma.credential.create({
    data: {
      workspaceId: ws.id,
      name: 'Production Resend Mailer',
      providerType: 'RESEND',
      encryptedPayload: enc.toString('base64'),
      iv: iv.toString('base64'),
      authTag: cipher.getAuthTag().toString('base64'),
      maskedPreview: 're_****9a21',
      createdById: owner.id,
    },
  });

  const leadNodes = [
    {
      id: 'trig_1',
      type: 'webhook_trigger',
      position: { x: 60, y: 180 },
      data: { label: 'Website Lead Webhook', webhookPath: 'lead-intake' },
    },
    {
      id: 'val_1',
      type: 'validate_schema',
      position: { x: 320, y: 180 },
      data: {
        label: 'Validate Enquiry Schema',
        rules: [
          { field: 'email', required: true, type: 'email' },
          { field: 'fullName', required: true, type: 'string' },
          { field: 'message', required: true, type: 'string' },
        ],
      },
    },
    {
      id: 'resp_err',
      type: 'respond_webhook',
      position: { x: 320, y: 360 },
      data: { label: 'Respond 400 Invalid', statusCode: 400, responseBody: { error: 'validation_error' } },
    },
    {
      id: 'ai_1',
      type: 'ai_classify_draft',
      position: { x: 600, y: 160 },
      data: { label: 'AI Qualify & Draft Outreach', promptVersion: 'lead_qualify_v1.2', requireHumanApproval: true },
    },
    {
      id: 'crm_1',
      type: 'crm_lead_action',
      position: { x: 880, y: 160 },
      data: { label: 'Upsert CRM Lead', email: '{{trigger.body.email}}', fullName: '{{trigger.body.fullName}}' },
    },
    {
      id: 'resp_ok',
      type: 'respond_webhook',
      position: { x: 1140, y: 160 },
      data: { label: 'Respond 200 Success', statusCode: 200, responseBody: { ok: true, qualified: true } },
    },
  ];

  const leadEdges = [
    { id: 'e1', source: 'trig_1', target: 'val_1', sourceHandle: 'out' },
    { id: 'e2', source: 'val_1', target: 'resp_err', sourceHandle: 'err' },
    { id: 'e3', source: 'val_1', target: 'ai_1', sourceHandle: 'out' },
    { id: 'e4', source: 'ai_1', target: 'crm_1', sourceHandle: 'out' },
    { id: 'e5', source: 'crm_1', target: 'resp_ok', sourceHandle: 'out' },
  ];

  const samplePayload = {
    email: 'elena.rostova@northstar.io',
    fullName: 'Elena Rostova',
    company: 'Northstar Logistics',
    message: 'Looking for enterprise SSO and workflow automation pricing for 150 seats.',
  };

  await prisma.workflowTemplate.createMany({
    data: [
      {
        slug: 'ai-lead-qualification-pipeline',
        name: 'Qualify inbound website leads',
        category: 'Lead Management',
        description: 'Validates form webhooks, scores enterprise intent via AI with human approval pause, and upserts qualified CRM leads.',
        nodesJson: leadNodes,
        edgesJson: leadEdges,
        samplePayload,
      },
      {
        slug: 'resilient-enrichment-sync',
        name: 'Enrich and notify high-fit accounts',
        category: 'CRM Automation',
        description: 'Calls company enrichment API with automatic retries and fallback error branch before Slack notification.',
        nodesJson: [
          { id: 't1', type: 'manual_trigger', position: { x: 80, y: 160 }, data: { label: 'Manual Trigger' } },
          { id: 'h1', type: 'http_request', position: { x: 340, y: 160 }, data: { label: 'Enrich Firmographics', url: 'https://api.sandbox.local/enrich', retryOnFail: true, maxTries: 3, onError: 'continueErrorOutput' } },
          { id: 'n1', type: 'notify_email_slack', position: { x: 620, y: 160 }, data: { label: 'Notify Account Exec', to: 'ae@acme-ops.flowforge.io' } },
        ],
        edgesJson: [
          { id: 'te1', source: 't1', target: 'h1', sourceHandle: 'out' },
          { id: 'te2', source: 'h1', target: 'n1', sourceHandle: 'out' },
        ],
        samplePayload: { company: 'FinPulse Analytics', domain: 'finpulse.co' },
      },
    ],
  });

  // Error Handler Workflow
  const errWf = await prisma.workflow.create({
    data: {
      workspaceId: ws.id,
      name: 'Notify Ops on Workflow Failure',
      slug: 'global-error-alerter',
      description: 'Global unattended Error Workflow sending incident alerts to #ops-alerts.',
      status: 'PUBLISHED',
      tags: ['error-workflow', 'ops'],
      createdById: owner.id,
    },
  });
  const errVer = await prisma.workflowVersion.create({
    data: {
      workflowId: errWf.id,
      versionNumber: 1,
      nodesJson: [
        { id: 'et1', type: 'manual_trigger', position: { x: 80, y: 160 }, data: { label: 'Error Trigger' } },
        { id: 'en1', type: 'notify_email_slack', position: { x: 360, y: 160 }, data: { label: 'Alert Ops Channel', channel: 'slack', to: 'ops@acme-ops.flowforge.io' } },
      ],
      edgesJson: [{ id: 'ee1', source: 'et1', target: 'en1', sourceHandle: 'out' }],
      isPublishedSnapshot: true,
      createdById: owner.id,
    },
  });
  await prisma.workflow.update({
    where: { id: errWf.id },
    data: { activeVersionId: errVer.id, draftVersionId: errVer.id },
  });

  // Main Flagship Lead Intake Workflow
  const leadWf = await prisma.workflow.create({
    data: {
      workspaceId: ws.id,
      name: 'Qualify inbound website leads',
      slug: 'qualify-inbound-leads',
      description: 'Validates form payloads, classifies enterprise intent with AI, pauses for approval, and updates CRM leads.',
      status: 'PUBLISHED',
      tags: ['lead-gen', 'ai', 'webhook'],
      webhookPath: 'lead-intake',
      errorWorkflowId: errWf.id,
      createdById: owner.id,
    },
  });
  const leadVer = await prisma.workflowVersion.create({
    data: {
      workflowId: leadWf.id,
      versionNumber: 1,
      nodesJson: leadNodes,
      edgesJson: leadEdges,
      pinnedTestData: samplePayload,
      isPublishedSnapshot: true,
      createdById: owner.id,
    },
  });
  await prisma.workflow.update({
    where: { id: leadWf.id },
    data: { activeVersionId: leadVer.id, draftVersionId: leadVer.id },
  });

  // Seed one WAITING_APPROVAL execution + approval request + one SUCCEEDED execution & Lead
  const waitingExec = await prisma.workflowExecution.create({
    data: {
      workspaceId: ws.id,
      workflowId: leadWf.id,
      workflowVersionId: leadVer.id,
      triggerType: 'WEBHOOK',
      status: 'WAITING_APPROVAL',
      correlationId: 'corr_seed_apr_01',
      triggerPayload: samplePayload,
      totalAiTokens: 184,
      totalAiCostUsd: 0.0002,
    },
  });
  const aiStep = await prisma.executionStepLog.create({
    data: {
      executionId: waitingExec.id,
      nodeId: 'ai_1',
      nodeName: 'AI Qualify & Draft Outreach',
      nodeType: 'ai_classify_draft',
      sequenceOrder: 3,
      status: 'WAITING_APPROVAL',
      branchTaken: 'out',
      inputData: samplePayload,
      outputData: {
        intentCategory: 'enterprise_sales',
        leadScore: 92,
        summary: 'Enterprise 150-seat SSO automation inquiry from Northstar Logistics.',
        draftedEmailSubject: 'Northstar Logistics — Custom Enterprise FlowForge Plan',
        draftedEmailBody: 'Hi Elena,\n\nThanks for reaching out about 150-seat SSO workflow automation...',
      },
    },
  });
  await prisma.approvalRequest.create({
    data: {
      workspaceId: ws.id,
      executionId: waitingExec.id,
      stepLogId: aiStep.id,
      nodeId: 'ai_1',
      actionSummary: 'Approve outreach email & CRM score (92) for elena.rostova@northstar.io',
      proposedPayload: aiStep.outputData as any,
      status: 'PENDING',
    },
  });

  const okExec = await prisma.workflowExecution.create({
    data: {
      workspaceId: ws.id,
      workflowId: leadWf.id,
      workflowVersionId: leadVer.id,
      triggerType: 'MANUAL',
      status: 'SUCCEEDED',
      correlationId: 'corr_seed_ok_01',
      triggerPayload: {
        email: 'maya@finpulse.co',
        fullName: 'Maya Lin',
        company: 'FinPulse Analytics',
        message: 'Interested in team annual pricing demo.',
      },
      finalOutput: { statusCode: 200, ok: true },
      finishedAt: new Date(),
      durationMs: 412,
      totalAiTokens: 175,
      totalAiCostUsd: 0.0002,
    },
  });

  await prisma.crmLead.create({
    data: {
      workspaceId: ws.id,
      sourceExecutionId: okExec.id,
      email: 'maya@finpulse.co',
      fullName: 'Maya Lin',
      company: 'FinPulse Analytics',
      intentCategory: 'commercial_evaluation',
      leadScore: 84,
      stage: 'QUALIFIED',
      aiSummary: 'Evaluated FinPulse Analytics annual tier upgrade request.',
      draftedEmailSubject: 'FinPulse Analytics — Demo Availability',
      draftedEmailBody: 'Hi Maya, looking forward to reviewing your workflow requirements.',
    },
  });

  await prisma.aiUsageLog.create({
    data: {
      workspaceId: ws.id,
      executionId: waitingExec.id,
      stepLogId: aiStep.id,
      provider: 'SANDBOX',
      model: 'flowforge-classifier-v1',
      promptVersion: 'lead_qualify_v1.2',
      inputTokens: 110,
      outputTokens: 74,
      estimatedCostUsd: 0.0002,
      latencyMs: 36,
      structuredOutputValid: true,
    },
  });

  console.log('Seeded Acme Revenue Operations (owner@acme-ops.flowforge.io / DemoUser123!)');
  await prisma.$disconnect();
  if (pgPool) await pgPool.end();
  if (pgLite) await pgLite.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
