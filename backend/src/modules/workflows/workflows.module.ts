import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuthGuard, Roles, RolesGuard, WorkspaceUser } from '../auth/auth.module';
import { DagRunnerService } from '../dag/dag-runner.service';
import { DagValidatorService, type FlowEdge, type FlowNode } from '../dag/dag-validator.service';
import { N8nBridgeService } from '../dag/n8n-bridge.service';

const CreateWorkflowSchema = z.object({
  name: z.string().min(2).max(140),
  description: z.string().max(500).default('Automated workflow'),
  tags: z.array(z.string()).default([]),
  nodesJson: z.array(z.any()).default([]),
  edgesJson: z.array(z.any()).default([]),
  webhookPath: z.string().optional(),
  cronExpression: z.string().optional(),
});

const PatchWorkflowSchema = CreateWorkflowSchema.partial().extend({
  pinnedTestData: z.record(z.any()).optional(),
  errorWorkflowId: z.string().nullable().optional(),
});

@Controller()
export class WorkflowsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly validator: DagValidatorService,
    private readonly runner: DagRunnerService,
    private readonly n8nBridge: N8nBridgeService,
  ) {}

  @Get('health')
  async health() {
    await this.prisma.$queryRaw`SELECT 1`;
    return {
      status: 'ok',
      service: 'FlowForge AI Orchestrator',
      dbEngine: (process.env.DATABASE_URL || '').startsWith('postgresql') ? 'postgresql' : 'pglite',
      aiMode: process.env.GEMINI_API_KEY ? 'live-gemini' : 'sandbox-classifier',
    };
  }

  @UseGuards(AuthGuard)
  @Get('templates')
  listTemplates() {
    return this.prisma.workflowTemplate.findMany();
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('OWNER', 'ADMIN', 'BUILDER')
  @Post('templates/:slug/clone')
  async cloneTemplate(@Req() req: { user: WorkspaceUser }, @Param('slug') slug: string) {
    const tpl = await this.prisma.workflowTemplate.findUnique({ where: { slug } });
    if (!tpl) throw new NotFoundException('Template not found');

    const wfSlug = `${tpl.slug}-${Date.now().toString(36)}`;
    const wf = await this.prisma.workflow.create({
      data: {
        workspaceId: req.user.workspaceId,
        name: tpl.name,
        slug: wfSlug,
        description: tpl.description,
        tags: [tpl.category.toLowerCase()],
        status: 'DRAFT',
        webhookPath: `${wfSlug}`,
        createdById: req.user.sub,
      },
    });
    const ver = await this.prisma.workflowVersion.create({
      data: {
        workflowId: wf.id,
        versionNumber: 1,
        nodesJson: tpl.nodesJson as any,
        edgesJson: tpl.edgesJson as any,
        pinnedTestData: tpl.samplePayload as any,
        createdById: req.user.sub,
      },
    });
    return this.prisma.workflow.update({
      where: { id: wf.id },
      data: { draftVersionId: ver.id },
      include: { versions: true },
    });
  }

  @UseGuards(AuthGuard)
  @Get('workflows')
  async listWorkflows(@Req() req: { user: WorkspaceUser }) {
    const list = await this.prisma.workflow.findMany({
      where: { workspaceId: req.user.workspaceId },
      include: {
        versions: { orderBy: { versionNumber: 'desc' }, take: 1 },
        _count: { select: { executions: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
    return list;
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('OWNER', 'ADMIN', 'BUILDER')
  @Post('workflows')
  async createWorkflow(
    @Req() req: { user: WorkspaceUser },
    @Body(new ZodValidationPipe(CreateWorkflowSchema)) b: z.infer<typeof CreateWorkflowSchema>,
  ) {
    const slug = `${b.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
    const wf = await this.prisma.workflow.create({
      data: {
        workspaceId: req.user.workspaceId,
        name: b.name,
        slug,
        description: b.description,
        tags: b.tags,
        webhookPath: b.webhookPath || slug,
        cronExpression: b.cronExpression || null,
        createdById: req.user.sub,
      },
    });
    const ver = await this.prisma.workflowVersion.create({
      data: {
        workflowId: wf.id,
        versionNumber: 1,
        nodesJson: b.nodesJson,
        edgesJson: b.edgesJson,
        createdById: req.user.sub,
      },
    });
    return this.prisma.workflow.update({
      where: { id: wf.id },
      data: { draftVersionId: ver.id },
    });
  }

  @UseGuards(AuthGuard)
  @Get('workflows/:id')
  async getWorkflow(@Req() req: { user: WorkspaceUser }, @Param('id') id: string) {
    const wf = await this.prisma.workflow.findFirst({
      where: { id, workspaceId: req.user.workspaceId },
      include: {
        versions: { orderBy: { versionNumber: 'desc' } },
      },
    });
    if (!wf) throw new NotFoundException('Workflow not found');
    const draft =
      wf.versions.find((v) => v.id === wf.draftVersionId) || wf.versions[0] || null;
    return { ...wf, draftVersion: draft };
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('OWNER', 'ADMIN', 'BUILDER')
  @Patch('workflows/:id')
  async updateWorkflow(
    @Req() req: { user: WorkspaceUser },
    @Param('id') id: string,
    @Body(new ZodValidationPipe(PatchWorkflowSchema)) b: z.infer<typeof PatchWorkflowSchema>,
  ) {
    const wf = await this.prisma.workflow.findFirst({ where: { id, workspaceId: req.user.workspaceId } });
    if (!wf) throw new NotFoundException('Workflow not found');

    if (wf.draftVersionId && (b.nodesJson || b.edgesJson || b.pinnedTestData)) {
      await this.prisma.workflowVersion.update({
        where: { id: wf.draftVersionId },
        data: {
          ...(b.nodesJson ? { nodesJson: b.nodesJson } : {}),
          ...(b.edgesJson ? { edgesJson: b.edgesJson } : {}),
          ...(b.pinnedTestData ? { pinnedTestData: b.pinnedTestData } : {}),
        },
      });
    }

    await this.prisma.workflow.update({
      where: { id: wf.id },
      data: {
        ...(b.name ? { name: b.name } : {}),
        ...(b.description ? { description: b.description } : {}),
        ...(b.tags ? { tags: b.tags } : {}),
        ...(b.webhookPath !== undefined ? { webhookPath: b.webhookPath } : {}),
        ...(b.errorWorkflowId !== undefined ? { errorWorkflowId: b.errorWorkflowId } : {}),
      },
    });
    return this.getWorkflow(req, id);
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('OWNER', 'ADMIN', 'BUILDER')
  @Post('workflows/:id/validate')
  async validateWorkflow(@Req() req: { user: WorkspaceUser }, @Param('id') id: string) {
    const wf = await this.getWorkflow(req, id);
    if (!wf.draftVersion) throw new BadRequestException('No draft version');
    const result = this.validator.validate(
      wf.draftVersion.nodesJson as unknown as FlowNode[],
      wf.draftVersion.edgesJson as unknown as FlowEdge[],
      wf.errorWorkflowId,
    );
    await this.prisma.workflowVersion.update({
      where: { id: wf.draftVersion.id },
      data: {
        validationStatus: result.status,
        validationIssues: result.issues as any,
      },
    });
    return result;
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('OWNER', 'ADMIN', 'BUILDER')
  @Post('workflows/:id/publish')
  async publishWorkflow(@Req() req: { user: WorkspaceUser }, @Param('id') id: string) {
    const val = await this.validateWorkflow(req, id);
    if (!val.valid) {
      throw new BadRequestException({
        error: 'validation_error',
        message: val.issues[0]?.message || 'Workflow failed pre-publish validation',
        details: val.issues,
      });
    }

    const wf = await this.getWorkflow(req, id);
    const curVer = wf.draftVersion!;
    const snapshot = await this.prisma.workflowVersion.create({
      data: {
        workflowId: wf.id,
        versionNumber: curVer.versionNumber + 1,
        nodesJson: curVer.nodesJson as any,
        edgesJson: curVer.edgesJson as any,
        pinnedTestData: curVer.pinnedTestData as any,
        validationStatus: val.status,
        validationIssues: val.issues as any,
        isPublishedSnapshot: true,
        createdById: req.user.sub,
      },
    });

    return this.prisma.workflow.update({
      where: { id: wf.id },
      data: { status: 'PUBLISHED', activeVersionId: snapshot.id },
    });
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('OWNER', 'ADMIN', 'BUILDER')
  @Post('workflows/:id/pause')
  async pauseWorkflow(@Req() req: { user: WorkspaceUser }, @Param('id') id: string) {
    return this.prisma.workflow.update({
      where: { id, workspaceId: req.user.workspaceId },
      data: { status: 'PAUSED' },
    });
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('OWNER', 'ADMIN', 'BUILDER')
  @Post('workflows/:id/execute')
  async executeManual(
    @Req() req: { user: WorkspaceUser },
    @Param('id') id: string,
    @Body() body: { payload?: Record<string, any>; usePinnedData?: boolean },
  ) {
    const wf = await this.getWorkflow(req, id);
    const version = wf.draftVersion;
    if (!version) throw new BadRequestException('No executable version');
    const payload =
      body?.payload ||
      (body?.usePinnedData !== false ? (version.pinnedTestData as Record<string, any>) : {}) ||
      {};

    return this.runner.startExecution({
      workspaceId: req.user.workspaceId,
      workflowId: wf.id,
      workflowVersionId: version.id,
      triggerType: 'MANUAL',
      triggerPayload: payload,
    });
  }

  @UseGuards(AuthGuard)
  @Get('workflows/:id/export/n8n')
  async exportN8n(@Req() req: { user: WorkspaceUser }, @Param('id') id: string) {
    const wf = await this.getWorkflow(req, id);
    return this.n8nBridge.exportToN8n({
      name: wf.name,
      description: wf.description,
      errorWorkflowId: wf.errorWorkflowId,
      nodes: (wf.draftVersion?.nodesJson as unknown as FlowNode[]) || [],
      edges: (wf.draftVersion?.edgesJson as unknown as FlowEdge[]) || [],
    });
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('OWNER', 'ADMIN', 'BUILDER')
  @Post('workflows/import/n8n')
  async importN8n(@Req() req: { user: WorkspaceUser }, @Body() body: any) {
    const converted = this.n8nBridge.importFromN8n(body);
    const created = await this.createWorkflow(req, {
      name: converted.name,
      description: converted.description,
      tags: ['imported-n8n'],
      nodesJson: converted.nodes,
      edgesJson: converted.edges,
    });
    return { workflow: created, warnings: converted.warnings };
  }

  @Post('webhooks/:workspaceSlug/:webhookPath')
  async triggerPublicWebhook(
    @Param('workspaceSlug') workspaceSlug: string,
    @Param('webhookPath') webhookPath: string,
    @Body() body: Record<string, any>,
    @Res() res: Response,
  ) {
    const ws = await this.prisma.workspace.findUnique({ where: { slug: workspaceSlug } });
    if (!ws) throw new NotFoundException('Workspace not found');
    const wf = await this.prisma.workflow.findFirst({
      where: {
        workspaceId: ws.id,
        webhookPath,
        status: 'PUBLISHED',
      },
    });
    if (!wf || !wf.activeVersionId) {
      throw new NotFoundException('Active published webhook workflow not found');
    }

    const exec = await this.runner.startExecution({
      workspaceId: ws.id,
      workflowId: wf.id,
      workflowVersionId: wf.activeVersionId,
      triggerType: 'WEBHOOK',
      triggerPayload: body || {},
    });

    if (exec.status === 'WAITING_APPROVAL') {
      return res.status(202).json({
        status: 'queued_for_review',
        executionId: exec.id,
        approvalId: exec.approvalRequest?.id,
      });
    }
    const respOutput = (exec.finalOutput as any) || {};
    const statusCode = Number(respOutput.statusCode || (exec.status === 'FAILED' ? 500 : 200));
    return res.status(statusCode).json({
      executionId: exec.id,
      status: exec.status,
      output: respOutput.body ?? respOutput,
    });
  }

  @UseGuards(AuthGuard)
  @Get('executions')
  listExecutions(@Req() req: { user: WorkspaceUser }, @Query('status') status?: string) {
    return this.prisma.workflowExecution.findMany({
      where: {
        workspaceId: req.user.workspaceId,
        ...(status && status !== 'ALL' ? { status: status as any } : {}),
      },
      include: {
        workflow: { select: { name: true, slug: true } },
        approvalRequest: true,
      },
      orderBy: { startedAt: 'desc' },
      take: 50,
    });
  }

  @UseGuards(AuthGuard)
  @Get('executions/:id')
  async getExecution(@Req() req: { user: WorkspaceUser }, @Param('id') id: string) {
    const exec = await this.prisma.workflowExecution.findFirst({
      where: { id, workspaceId: req.user.workspaceId },
      include: {
        workflow: true,
        workflowVersion: true,
        stepLogs: { orderBy: { sequenceOrder: 'asc' } },
        approvalRequest: true,
      },
    });
    if (!exec) throw new NotFoundException('Execution not found');
    return exec;
  }

  @UseGuards(AuthGuard)
  @Get('executions/:id/stream')
  streamExecution(
    @Req() req: { user: WorkspaceUser },
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    res.write(`event: connected\ndata: ${JSON.stringify({ executionId: id })}\n\n`);

    const unsub = this.runner.subscribeToExecution(id, (event, payload) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    });
    (req as any).on('close', unsub);
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('OWNER', 'ADMIN', 'BUILDER')
  @Post('executions/:id/retry')
  retryExecution(@Req() req: { user: WorkspaceUser }, @Param('id') id: string) {
    return this.runner.retryExecution(req.user.workspaceId, id);
  }

  @UseGuards(AuthGuard)
  @Get('approvals')
  listApprovals(@Req() req: { user: WorkspaceUser }) {
    return this.prisma.approvalRequest.findMany({
      where: { workspaceId: req.user.workspaceId },
      include: {
        execution: {
          include: { workflow: { select: { name: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('OWNER', 'ADMIN', 'BUILDER')
  @Post('approvals/:id/decision')
  decideApproval(
    @Req() req: { user: WorkspaceUser },
    @Param('id') id: string,
    @Body()
    body: { decision: 'APPROVE' | 'REJECT'; editedPayload?: Record<string, any>; reviewNote?: string },
  ) {
    return this.runner.decideApproval(req.user.workspaceId, id, req.user.sub, body);
  }

  @UseGuards(AuthGuard)
  @Get('leads')
  listLeads(@Req() req: { user: WorkspaceUser }) {
    return this.prisma.crmLead.findMany({
      where: { workspaceId: req.user.workspaceId },
      orderBy: [{ leadScore: 'desc' }, { updatedAt: 'desc' }],
    });
  }

  @UseGuards(AuthGuard)
  @Get('analytics/overview')
  async analytics(@Req() req: { user: WorkspaceUser }) {
    const wsId = req.user.workspaceId;
    const [workflows, execs, leads, aiLogs] = await Promise.all([
      this.prisma.workflow.count({ where: { workspaceId: wsId } }),
      this.prisma.workflowExecution.findMany({ where: { workspaceId: wsId } }),
      this.prisma.crmLead.count({ where: { workspaceId: wsId } }),
      this.prisma.aiUsageLog.findMany({ where: { workspaceId: wsId } }),
    ]);

    const succeeded = execs.filter((e) => e.status === 'SUCCEEDED').length;
    const successRatePct =
      execs.length > 0 ? Math.round((succeeded / execs.length) * 1000) / 10 : 100;
    const avgDurationMs =
      execs.filter((e) => e.durationMs).length > 0
        ? Math.round(
            execs.reduce((s, e) => s + (e.durationMs || 0), 0) /
              execs.filter((e) => e.durationMs).length,
          )
        : 0;
    const totalTokens = aiLogs.reduce((s, l) => s + l.inputTokens + l.outputTokens, 0);
    const totalCostUsd = Number(aiLogs.reduce((s, l) => s + l.estimatedCostUsd, 0).toFixed(4));

    return {
      workflowsCount: workflows,
      executionsCount: execs.length,
      successRatePct,
      avgDurationMs,
      leadsCaptured: leads,
      totalTokens,
      totalCostUsd,
    };
  }
}

@Module({
  controllers: [WorkflowsController],
  providers: [DagValidatorService, DagRunnerService, N8nBridgeService],
  exports: [DagValidatorService, DagRunnerService, N8nBridgeService],
})
export class WorkflowsModule {}
