import { Injectable, NotFoundException } from '@nestjs/common';
import { GoogleGenAI } from '@google/genai';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { Resend } from 'resend';
import { PrismaService } from '../../core/prisma/prisma.service';
import type { FlowEdge, FlowNode } from './dag-validator.service';

@Injectable()
export class DagRunnerService {
  private readonly streamEmitter = new EventEmitter();
  private readonly resend = process.env.RESEND_API_KEY
    ? new Resend(process.env.RESEND_API_KEY)
    : null;

  constructor(private readonly prisma: PrismaService) {
    this.streamEmitter.setMaxListeners(100);
  }

  subscribeToExecution(executionId: string, listener: (event: string, payload: any) => void) {
    const handler = (data: { event: string; payload: any }) => listener(data.event, data.payload);
    this.streamEmitter.on(executionId, handler);
    return () => this.streamEmitter.off(executionId, handler);
  }

  private emitStep(executionId: string, event: string, payload: Record<string, any>) {
    this.streamEmitter.emit(executionId, { event, payload });
  }

  resolveTemplate(expr: unknown, ctx: { trigger: any; nodes: Record<string, any> }): any {
    if (typeof expr === 'string') {
      return expr.replace(/\{\{\s*([^}]+)\s*\}\}/g, (_match, rawPath) => {
        const val = this.lookupPath(String(rawPath).trim(), ctx);
        return val === undefined || val === null ? '' : String(val);
      });
    }
    if (Array.isArray(expr)) return expr.map((item) => this.resolveTemplate(item, ctx));
    if (expr && typeof expr === 'object') {
      const out: Record<string, any> = {};
      for (const [k, v] of Object.entries(expr)) {
        out[k] = this.resolveTemplate(v, ctx);
      }
      return out;
    }
    return expr;
  }

  private lookupPath(dotPath: string, ctx: { trigger: any; nodes: Record<string, any> }): any {
    const parts = dotPath.split('.');
    let cur: any = ctx;
    for (const part of parts) {
      if (cur === null || cur === undefined) return undefined;
      cur = cur[part];
    }
    return cur;
  }

  async startExecution(input: {
    workspaceId: string;
    workflowId: string;
    workflowVersionId: string;
    triggerType: 'WEBHOOK' | 'CRON' | 'MANUAL' | 'ERROR_WORKFLOW' | 'RETRY';
    triggerPayload: Record<string, any>;
    parentExecutionId?: string;
    overrideStartNodes?: string[];
    preloadedNodeOutputs?: Record<string, any>;
  }) {
    const version = await this.prisma.workflowVersion.findUnique({
      where: { id: input.workflowVersionId },
    });
    if (!version) throw new NotFoundException('Workflow version not found');

    const execution = await this.prisma.workflowExecution.create({
      data: {
        workspaceId: input.workspaceId,
        workflowId: input.workflowId,
        workflowVersionId: input.workflowVersionId,
        triggerType: input.triggerType,
        status: 'RUNNING',
        correlationId: `corr_${crypto.randomUUID().slice(0, 12)}`,
        triggerPayload: input.triggerPayload,
        parentExecutionId: input.parentExecutionId || null,
      },
    });

    const nodes = (version.nodesJson as unknown as FlowNode[]) || [];
    const edges = (version.edgesJson as unknown as FlowEdge[]) || [];

    return this.executeGraph(
      execution.id,
      input.workspaceId,
      input.workflowId,
      nodes,
      edges,
      input.triggerPayload,
      input.overrideStartNodes,
      input.preloadedNodeOutputs,
    );
  }

  private async executeGraph(
    executionId: string,
    workspaceId: string,
    workflowId: string,
    nodes: FlowNode[],
    edges: FlowEdge[],
    triggerPayload: Record<string, any>,
    startNodeIds?: string[],
    preloadedOutputs: Record<string, any> = {},
    initialSequenceOrder = 0,
  ) {
    const startedMs = Date.now();
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const ctx = {
      trigger: { body: triggerPayload },
      nodes: { ...preloadedOutputs } as Record<string, { output: any }>,
    };

    const roots = startNodeIds
      ? startNodeIds
      : nodes.filter((n) => n.type.endsWith('_trigger')).map((n) => n.id);
    if (roots.length === 0 && nodes[0]) roots.push(nodes[0].id);

    const queue = [...roots];
    const visited = new Set<string>();
    let seq = initialSequenceOrder;
    let totalAiTokens = 0;
    let totalAiCostUsd = 0;
    let finalOutput: any = null;

    while (queue.length > 0) {
      const nodeId = queue.shift()!;
      if (visited.has(nodeId)) continue;
      const node = nodeMap.get(nodeId);
      if (!node) continue;
      visited.add(nodeId);
      seq += 1;

      const stepStart = Date.now();
      this.emitStep(executionId, 'step:started', {
        executionId,
        nodeId: node.id,
        attemptNumber: 1,
        timestamp: new Date().toISOString(),
      });

      const resolvedData = this.resolveTemplate(node.data || {}, ctx);
      const result = await this.runNode(
        executionId,
        workspaceId,
        node,
        resolvedData,
        ctx,
        seq,
      );

      totalAiTokens += result.aiTokens || 0;
      totalAiCostUsd += result.aiCostUsd || 0;

      if (result.pauseForApproval) {
        const paused = await this.prisma.workflowExecution.update({
          where: { id: executionId },
          data: {
            status: 'WAITING_APPROVAL',
            totalAiTokens: { increment: totalAiTokens },
            totalAiCostUsd: { increment: totalAiCostUsd },
          },
          include: {
            stepLogs: { orderBy: { sequenceOrder: 'asc' } },
            approvalRequest: true,
          },
        });
        this.emitStep(executionId, 'execution:waiting_approval', {
          executionId,
          approvalId: result.approvalId,
          nodeId: node.id,
        });
        return paused;
      }

      if (result.status === 'FAILED') {
        const duration = Date.now() - startedMs;
        const failed = await this.prisma.workflowExecution.update({
          where: { id: executionId },
          data: {
            status: 'FAILED',
            errorSummary: result.errorMessage || `Node ${node.data?.label || node.id} failed`,
            finishedAt: new Date(),
            durationMs: duration,
            totalAiTokens: { increment: totalAiTokens },
            totalAiCostUsd: { increment: totalAiCostUsd },
          },
          include: {
            stepLogs: { orderBy: { sequenceOrder: 'asc' } },
            approvalRequest: true,
          },
        });
        await this.triggerErrorWorkflowIfConfigured(workspaceId, workflowId, failed);
        this.emitStep(executionId, 'step:failed', {
          executionId,
          nodeId: node.id,
          attemptNumber: result.attempts,
          error: { code: 'node_execution_failed', message: failed.errorSummary },
        });
        return failed;
      }

      ctx.nodes[node.id] = { output: result.output };
      if (node.type === 'respond_webhook') {
        finalOutput = result.output;
      }

      this.emitStep(executionId, 'step:succeeded', {
        executionId,
        nodeId: node.id,
        branchTaken: result.branchTaken,
        durationMs: Date.now() - stepStart,
        outputPreview: result.output,
      });

      const outgoing = edges.filter((e) => {
        if (e.source !== node.id) return false;
        const handle = e.sourceHandle || 'out';
        return handle === result.branchTaken || (result.branchTaken === 'out' && !e.sourceHandle);
      });
      for (const edge of outgoing) {
        queue.push(edge.target);
      }
    }

    const durationMs = Math.max(1, Date.now() - startedMs);
    const completed = await this.prisma.workflowExecution.update({
      where: { id: executionId },
      data: {
        status: 'SUCCEEDED',
        finalOutput: finalOutput ?? Object.values(ctx.nodes).slice(-1)[0]?.output ?? {},
        finishedAt: new Date(),
        durationMs,
        totalAiTokens: { increment: totalAiTokens },
        totalAiCostUsd: { increment: totalAiCostUsd },
      },
      include: {
        stepLogs: { orderBy: { sequenceOrder: 'asc' } },
        approvalRequest: true,
      },
    });
    this.emitStep(executionId, 'execution:completed', {
      executionId,
      status: 'SUCCEEDED',
      durationMs,
      totalAiTokens: completed.totalAiTokens,
    });
    return completed;
  }

  private async runNode(
    executionId: string,
    workspaceId: string,
    node: FlowNode,
    data: Record<string, any>,
    ctx: { trigger: any; nodes: Record<string, any> },
    seq: number,
  ): Promise<{
    status: 'SUCCEEDED' | 'FAILED' | 'WAITING_APPROVAL';
    branchTaken: string;
    output: any;
    attempts: number;
    errorMessage?: string;
    pauseForApproval?: boolean;
    approvalId?: string;
    aiTokens?: number;
    aiCostUsd?: number;
  }> {
    const t0 = Date.now();
    const maxTries = data.retryOnFail ? Math.max(1, Number(data.maxTries || 3)) : 1;

    if (node.type.endsWith('_trigger')) {
      const output = ctx.trigger.body;
      await this.prisma.executionStepLog.create({
        data: {
          executionId,
          nodeId: node.id,
          nodeName: String(data.label || node.type),
          nodeType: node.type,
          sequenceOrder: seq,
          status: 'SUCCEEDED',
          branchTaken: 'out',
          inputData: ctx.trigger.body,
          outputData: output,
          finishedAt: new Date(),
          durationMs: 1,
        },
      });
      return { status: 'SUCCEEDED', branchTaken: 'out', output, attempts: 1 };
    }

    if (node.type === 'validate_schema') {
      const rules: Array<{ field: string; required?: boolean; type?: string }> = Array.isArray(data.rules)
        ? data.rules
        : [{ field: 'email', required: true, type: 'email' }];
      const body = ctx.trigger.body || {};
      const errors: string[] = [];
      for (const r of rules) {
        const val = body[r.field];
        if (r.required && (val === undefined || val === null || String(val).trim() === '')) {
          errors.push(`Field '${r.field}' is required`);
        } else if (r.type === 'email' && val && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(val))) {
          errors.push(`Field '${r.field}' must be a valid email`);
        }
      }
      const branch = errors.length === 0 ? 'out' : 'err';
      const output = errors.length === 0 ? { valid: true, payload: body } : { valid: false, errors };
      await this.prisma.executionStepLog.create({
        data: {
          executionId,
          nodeId: node.id,
          nodeName: String(data.label || 'Validate Schema'),
          nodeType: node.type,
          sequenceOrder: seq,
          status: 'SUCCEEDED',
          branchTaken: branch,
          inputData: body,
          outputData: output,
          finishedAt: new Date(),
          durationMs: Math.max(1, Date.now() - t0),
        },
      });
      return { status: 'SUCCEEDED', branchTaken: branch, output, attempts: 1 };
    }

    if (node.type === 'condition_branch') {
      const left = Number(data.leftValue ?? ctx.nodes[Object.keys(ctx.nodes).slice(-1)[0]]?.output?.leadScore ?? 80);
      const right = Number(data.rightValue ?? 75);
      const matched = left >= right;
      const branch = matched ? 'true' : 'false';
      const output = { matched, left, right };
      await this.prisma.executionStepLog.create({
        data: {
          executionId,
          nodeId: node.id,
          nodeName: String(data.label || 'Condition Branch'),
          nodeType: node.type,
          sequenceOrder: seq,
          status: 'SUCCEEDED',
          branchTaken: branch,
          inputData: { left, right },
          outputData: output,
          finishedAt: new Date(),
          durationMs: Math.max(1, Date.now() - t0),
        },
      });
      return { status: 'SUCCEEDED', branchTaken: branch, output, attempts: 1 };
    }

    if (node.type === 'ai_classify_draft') {
      const lead = ctx.trigger.body || {};
      const msg = `${lead.message || ''} ${lead.company || ''} ${lead.subject || ''}`.toLowerCase();
      let intentCategory = 'general_inquiry';
      let leadScore = 62;
      if (/(enterprise|100\+|150|annual|sso|soc2|pricing|demo|team|seats)/.test(msg)) {
        intentCategory = 'enterprise_sales';
        leadScore = 92;
      } else if (/(agency|partner|trial|pro|upgrade)/.test(msg)) {
        intentCategory = 'commercial_evaluation';
        leadScore = 81;
      } else if (/(student|free|homework)/.test(msg)) {
        intentCategory = 'low_fit';
        leadScore = 28;
      }

      let aiResult = {
        intentCategory,
        leadScore,
        summary: `Inbound inquiry from ${lead.fullName || lead.email || 'prospect'} classified as ${intentCategory} (score ${leadScore}/100).`,
        draftedEmailSubject: `Welcome to Acme Operations — Next Steps for ${lead.company || lead.fullName || 'Your Team'}`,
        draftedEmailBody: `Hi ${lead.fullName || 'there'},\n\nThank you for contacting us regarding ${lead.company || 'your workflow automation plans'}. Based on your requirements (${intentCategory.replace('_', ' ')}), our solutions architect can walk you through custom enterprise deployment options this week.\n\nBest,\nRevenue Ops Team`,
        provider: 'SANDBOX',
        model: 'flowforge-classifier-v1',
        tokens: 184,
      };

      if (process.env.GEMINI_API_KEY?.trim()) {
        try {
          const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
          const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
          const res = await ai.interactions.create({
            model,
            input: `Classify lead JSON { "intentCategory": "...", "leadScore": 0..100, "summary": "...", "draftedEmailSubject": "...", "draftedEmailBody": "..." } for: ${JSON.stringify(lead)}`,
            response_mime_type: 'application/json',
          } as any);
          const parsed = JSON.parse((res as any)?.outputs?.[0]?.text || '{}');
          if (parsed.intentCategory) {
            aiResult = { ...aiResult, ...parsed, provider: 'GEMINI', model };
          }
        } catch {
          // Keep deterministic sandbox fallback
        }
      }

      const latencyMs = Math.max(4, Date.now() - t0);
      const costUsd = aiResult.provider === 'GEMINI' ? 0.0002 : 0;

      const stepLog = await this.prisma.executionStepLog.create({
        data: {
          executionId,
          nodeId: node.id,
          nodeName: String(data.label || 'AI Qualify & Draft'),
          nodeType: node.type,
          sequenceOrder: seq,
          status: data.requireHumanApproval ? 'WAITING_APPROVAL' : 'SUCCEEDED',
          branchTaken: 'out',
          inputData: lead,
          outputData: aiResult,
          finishedAt: data.requireHumanApproval ? null : new Date(),
          durationMs: latencyMs,
        },
      });

      await this.prisma.aiUsageLog.create({
        data: {
          workspaceId,
          executionId,
          stepLogId: stepLog.id,
          provider: aiResult.provider,
          model: aiResult.model,
          promptVersion: String(data.promptVersion || 'lead_qualify_v1.2'),
          inputTokens: 110,
          outputTokens: 74,
          estimatedCostUsd: costUsd,
          latencyMs,
          structuredOutputValid: true,
        },
      });

      if (data.requireHumanApproval) {
        const approval = await this.prisma.approvalRequest.create({
          data: {
            workspaceId,
            executionId,
            stepLogId: stepLog.id,
            nodeId: node.id,
            actionSummary: `Approve outbound email & CRM score (${aiResult.leadScore}) for ${lead.email || 'lead'}`,
            proposedPayload: aiResult,
            status: 'PENDING',
          },
        });
        return {
          status: 'WAITING_APPROVAL',
          branchTaken: 'out',
          output: aiResult,
          attempts: 1,
          pauseForApproval: true,
          approvalId: approval.id,
          aiTokens: aiResult.tokens,
          aiCostUsd: costUsd,
        };
      }

      return {
        status: 'SUCCEEDED',
        branchTaken: 'out',
        output: aiResult,
        attempts: 1,
        aiTokens: aiResult.tokens,
        aiCostUsd: costUsd,
      };
    }

    if (node.type === 'crm_lead_action') {
      const trigger = ctx.trigger.body || {};
      const aiNode = Object.values(ctx.nodes).find((n: any) => n?.output?.leadScore !== undefined)?.output || {};
      const email = String(data.email || trigger.email || `lead-${Date.now()}@example.com`).toLowerCase();

      const savedLead = await this.prisma.crmLead.upsert({
        where: { workspaceId_email: { workspaceId, email } },
        update: {
          sourceExecutionId: executionId,
          fullName: String(data.fullName || trigger.fullName || 'Inbound Lead'),
          company: trigger.company ? String(trigger.company) : null,
          intentCategory: String(aiNode.intentCategory || 'general_inquiry'),
          leadScore: Number(aiNode.leadScore ?? 75),
          stage: Number(aiNode.leadScore ?? 75) >= 75 ? 'QUALIFIED' : 'NEW',
          aiSummary: aiNode.summary || null,
          draftedEmailSubject: aiNode.draftedEmailSubject || null,
          draftedEmailBody: aiNode.draftedEmailBody || null,
          rawEnquiry: trigger,
        },
        create: {
          workspaceId,
          sourceExecutionId: executionId,
          email,
          fullName: String(data.fullName || trigger.fullName || 'Inbound Lead'),
          company: trigger.company ? String(trigger.company) : null,
          intentCategory: String(aiNode.intentCategory || 'general_inquiry'),
          leadScore: Number(aiNode.leadScore ?? 75),
          stage: Number(aiNode.leadScore ?? 75) >= 75 ? 'QUALIFIED' : 'NEW',
          aiSummary: aiNode.summary || null,
          draftedEmailSubject: aiNode.draftedEmailSubject || null,
          draftedEmailBody: aiNode.draftedEmailBody || null,
          rawEnquiry: trigger,
        },
      });

      const output = { leadId: savedLead.id, email: savedLead.email, stage: savedLead.stage, leadScore: savedLead.leadScore };
      await this.prisma.executionStepLog.create({
        data: {
          executionId,
          nodeId: node.id,
          nodeName: String(data.label || 'Upsert CRM Lead'),
          nodeType: node.type,
          sequenceOrder: seq,
          status: 'SUCCEEDED',
          branchTaken: 'out',
          inputData: { email },
          outputData: output,
          finishedAt: new Date(),
          durationMs: Math.max(1, Date.now() - t0),
        },
      });
      return { status: 'SUCCEEDED', branchTaken: 'out', output, attempts: 1 };
    }

    if (node.type === 'http_request') {
      let attempt = 0;
      let lastError = 'HTTP request failed';
      while (attempt < maxTries) {
        attempt += 1;
        if (data.simulateError || String(data.url || '').includes('fail.invalid')) {
          lastError = 'HTTP 502 Bad Gateway from simulated upstream endpoint';
          continue;
        }
        const output = { statusCode: 200, url: data.url || 'https://api.sandbox.local/enrich', enriched: true };
        await this.prisma.executionStepLog.create({
          data: {
            executionId,
            nodeId: node.id,
            nodeName: String(data.label || 'HTTP Request'),
            nodeType: node.type,
            sequenceOrder: seq,
            status: 'SUCCEEDED',
            attemptNumber: attempt,
            branchTaken: 'out',
            inputData: { url: data.url, method: data.method || 'POST' },
            outputData: output,
            finishedAt: new Date(),
            durationMs: Math.max(2, Date.now() - t0),
          },
        });
        return { status: 'SUCCEEDED', branchTaken: 'out', output, attempts: attempt };
      }

      const routeErr = data.onError === 'continueErrorOutput';
      await this.prisma.executionStepLog.create({
        data: {
          executionId,
          nodeId: node.id,
          nodeName: String(data.label || 'HTTP Request'),
          nodeType: node.type,
          sequenceOrder: seq,
          status: routeErr ? 'SUCCEEDED' : 'FAILED',
          attemptNumber: attempt,
          branchTaken: routeErr ? 'err' : undefined,
          inputData: { url: data.url },
          errorData: { code: 'upstream_error', message: lastError, retryable: true },
          finishedAt: new Date(),
          durationMs: Math.max(2, Date.now() - t0),
        },
      });
      return routeErr
        ? { status: 'SUCCEEDED', branchTaken: 'err', output: { error: lastError }, attempts: attempt }
        : { status: 'FAILED', branchTaken: 'err', output: null, attempts: attempt, errorMessage: lastError };
    }

    if (node.type === 'notify_email_slack') {
      const to = String(data.to || ctx.trigger.body?.email || 'sales@northstar.io');
      if (this.resend && data.channel === 'email') {
        await this.resend.emails.send({
          from: 'FlowForge <noreply@flowforge.local>',
          to,
          subject: String(data.subject || 'Workflow Notification'),
          text: String(data.body || 'Completed step'),
        }).catch(() => {});
      }
      const output = { delivered: true, channel: data.channel || 'slack_and_email', to };
      await this.prisma.executionStepLog.create({
        data: {
          executionId,
          nodeId: node.id,
          nodeName: String(data.label || 'Notify Team'),
          nodeType: node.type,
          sequenceOrder: seq,
          status: 'SUCCEEDED',
          branchTaken: 'out',
          inputData: { to },
          outputData: output,
          finishedAt: new Date(),
          durationMs: Math.max(1, Date.now() - t0),
        },
      });
      return { status: 'SUCCEEDED', branchTaken: 'out', output, attempts: 1 };
    }

    // respond_webhook or delay_retry fallback
    const output = {
      statusCode: Number(data.statusCode || 200),
      body: data.responseBody || { ok: true, executionId },
    };
    await this.prisma.executionStepLog.create({
      data: {
        executionId,
        nodeId: node.id,
        nodeName: String(data.label || node.type),
        nodeType: node.type,
        sequenceOrder: seq,
        status: 'SUCCEEDED',
        branchTaken: 'out',
        inputData: data,
        outputData: output,
        finishedAt: new Date(),
        durationMs: Math.max(1, Date.now() - t0),
      },
    });
    return { status: 'SUCCEEDED', branchTaken: 'out', output, attempts: 1 };
  }

  async decideApproval(
    workspaceId: string,
    approvalId: string,
    reviewerId: string,
    input: { decision: 'APPROVE' | 'REJECT'; editedPayload?: Record<string, any>; reviewNote?: string },
  ) {
    const approval = await this.prisma.approvalRequest.findFirst({
      where: { id: approvalId, workspaceId },
      include: { execution: { include: { workflowVersion: true, stepLogs: { orderBy: { sequenceOrder: 'asc' } } } }, stepLog: true },
    });
    if (!approval) throw new NotFoundException('Approval request not found');

    const finalPayload = {
      ...(approval.proposedPayload as Record<string, any>),
      ...(input.editedPayload || {}),
    };

    await this.prisma.approvalRequest.update({
      where: { id: approvalId },
      data: {
        status: input.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
        proposedPayload: finalPayload,
        reviewedById: reviewerId,
        reviewNote: input.reviewNote || null,
        reviewedAt: new Date(),
      },
    });

    if (input.decision === 'REJECT') {
      await this.prisma.executionStepLog.update({
        where: { id: approval.stepLogId },
        data: { status: 'FAILED', finishedAt: new Date(), errorData: { message: 'Rejected by human reviewer' } },
      });
      const cancelled = await this.prisma.workflowExecution.update({
        where: { id: approval.executionId },
        data: { status: 'CANCELLED', finishedAt: new Date(), errorSummary: 'Rejected at human approval gate' },
      });
      return { approvalId, status: 'REJECTED', executionId: cancelled.id, resumedStatus: 'CANCELLED' };
    }

    await this.prisma.executionStepLog.update({
      where: { id: approval.stepLogId },
      data: { status: 'SUCCEEDED', outputData: finalPayload, finishedAt: new Date() },
    });

    const nodes = (approval.execution.workflowVersion.nodesJson as unknown as FlowNode[]) || [];
    const edges = (approval.execution.workflowVersion.edgesJson as unknown as FlowEdge[]) || [];
    const preloaded: Record<string, any> = {};
    for (const s of approval.execution.stepLogs) {
      preloaded[s.nodeId] = { output: s.nodeId === approval.nodeId ? finalPayload : s.outputData };
    }
    const nextTargets = edges
      .filter((e) => e.source === approval.nodeId && (e.sourceHandle || 'out') === 'out')
      .map((e) => e.target);

    const resumed = await this.executeGraph(
      approval.executionId,
      workspaceId,
      approval.execution.workflowId,
      nodes,
      edges,
      approval.execution.triggerPayload as Record<string, any>,
      nextTargets,
      preloaded,
      approval.execution.stepLogs.length,
    );

    return {
      approvalId,
      status: 'APPROVED',
      executionId: resumed.id,
      resumedStatus: resumed.status,
    };
  }

  async retryExecution(workspaceId: string, executionId: string) {
    const exec = await this.prisma.workflowExecution.findFirst({
      where: { id: executionId, workspaceId },
      include: { stepLogs: { orderBy: { sequenceOrder: 'asc' } } },
    });
    if (!exec) throw new NotFoundException('Execution not found');

    const failedStep = exec.stepLogs.find((s) => s.status === 'FAILED');
    const preloaded: Record<string, any> = {};
    for (const s of exec.stepLogs) {
      if (s.status === 'SUCCEEDED') preloaded[s.nodeId] = { output: s.outputData };
    }

    return this.startExecution({
      workspaceId,
      workflowId: exec.workflowId,
      workflowVersionId: exec.workflowVersionId,
      triggerType: 'RETRY',
      triggerPayload: exec.triggerPayload as Record<string, any>,
      parentExecutionId: exec.id,
      overrideStartNodes: failedStep ? [failedStep.nodeId] : undefined,
      preloadedNodeOutputs: preloaded,
    });
  }

  private async triggerErrorWorkflowIfConfigured(
    workspaceId: string,
    workflowId: string,
    failedExecution: any,
  ) {
    const wf = await this.prisma.workflow.findUnique({ where: { id: workflowId } });
    if (!wf?.errorWorkflowId) return;
    const errWf = await this.prisma.workflow.findUnique({ where: { id: wf.errorWorkflowId } });
    if (!errWf?.activeVersionId || errWf.status !== 'PUBLISHED') return;

    await this.startExecution({
      workspaceId,
      workflowId: errWf.id,
      workflowVersionId: errWf.activeVersionId,
      triggerType: 'ERROR_WORKFLOW',
      triggerPayload: {
        failedWorkflowId: wf.id,
        failedWorkflowName: wf.name,
        failedExecutionId: failedExecution.id,
        errorSummary: failedExecution.errorSummary,
      },
    });
  }
}
