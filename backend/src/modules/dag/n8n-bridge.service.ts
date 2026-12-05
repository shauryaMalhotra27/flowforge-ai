import { Injectable } from '@nestjs/common';
import type { FlowEdge, FlowNode } from './dag-validator.service';

const TO_N8N_TYPE: Record<string, string> = {
  webhook_trigger: 'n8n-nodes-base.webhook',
  cron_trigger: 'n8n-nodes-base.scheduleTrigger',
  manual_trigger: 'n8n-nodes-base.manualTrigger',
  validate_schema: 'n8n-nodes-base.set',
  condition_branch: 'n8n-nodes-base.if',
  ai_classify_draft: '@n8n/n8n-nodes-langchain.agent',
  crm_lead_action: 'n8n-nodes-base.httpRequest',
  http_request: 'n8n-nodes-base.httpRequest',
  notify_email_slack: 'n8n-nodes-base.emailSend',
  delay_retry: 'n8n-nodes-base.wait',
  respond_webhook: 'n8n-nodes-base.respondToWebhook',
};

const FROM_N8N_TYPE: Record<string, string> = {
  'n8n-nodes-base.webhook': 'webhook_trigger',
  'n8n-nodes-base.scheduleTrigger': 'cron_trigger',
  'n8n-nodes-base.manualTrigger': 'manual_trigger',
  'n8n-nodes-base.set': 'validate_schema',
  'n8n-nodes-base.if': 'condition_branch',
  '@n8n/n8n-nodes-langchain.agent': 'ai_classify_draft',
  'n8n-nodes-base.httpRequest': 'http_request',
  'n8n-nodes-base.emailSend': 'notify_email_slack',
  'n8n-nodes-base.wait': 'delay_retry',
  'n8n-nodes-base.respondToWebhook': 'respond_webhook',
};

@Injectable()
export class N8nBridgeService {
  exportToN8n(workflow: {
    name: string;
    description: string;
    errorWorkflowId?: string | null;
    nodes: FlowNode[];
    edges: FlowEdge[];
  }) {
    const idToName = new Map(
      workflow.nodes.map((n) => [n.id, String(n.data?.label || n.id)]),
    );

    const n8nNodes = workflow.nodes.map((n) => ({
      id: n.id,
      name: idToName.get(n.id) || n.id,
      type: TO_N8N_TYPE[n.type] || 'n8n-nodes-base.noOp',
      typeVersion: 2,
      position: [Math.round(n.position?.x || 0), Math.round(n.position?.y || 0)],
      ...(n.data?.retryOnFail ? { retryOnFail: true, maxTries: Number(n.data.maxTries || 3) } : {}),
      ...(n.data?.onError ? { onError: n.data.onError } : {}),
      parameters: n.data || {},
    }));

    const connections: Record<string, { main: Array<Array<{ node: string; type: string; index: number }>> }> = {};
    for (const edge of workflow.edges) {
      const srcName = idToName.get(edge.source) || edge.source;
      const dstName = idToName.get(edge.target) || edge.target;
      if (!connections[srcName]) connections[srcName] = { main: [[], []] };
      const outIdx = edge.sourceHandle === 'err' || edge.sourceHandle === 'false' ? 1 : 0;
      connections[srcName].main[outIdx].push({ node: dstName, type: 'main', index: 0 });
    }

    return {
      name: workflow.name,
      nodes: n8nNodes,
      connections,
      settings: {
        executionOrder: 'v1',
        ...(workflow.errorWorkflowId ? { errorWorkflow: workflow.errorWorkflowId } : {}),
      },
      meta: {
        exportedFrom: 'FlowForge AI v1.0',
        description: workflow.description,
      },
    };
  }

  importFromN8n(payload: {
    name?: string;
    nodes?: Array<any>;
    connections?: Record<string, any>;
    meta?: Record<string, any>;
  }) {
    const rawNodes = Array.isArray(payload.nodes) ? payload.nodes : [];
    const nameToId = new Map<string, string>();

    const nodes: FlowNode[] = rawNodes.map((n, idx) => {
      const id = String(n.id || `node_${idx + 1}`);
      nameToId.set(String(n.name || id), id);
      const pos = Array.isArray(n.position) ? n.position : [idx * 260 + 80, 180];
      return {
        id,
        type: FROM_N8N_TYPE[String(n.type)] || 'http_request',
        position: { x: Number(pos[0] || 0), y: Number(pos[1] || 0) },
        data: {
          label: String(n.name || id),
          ...(n.parameters || {}),
          retryOnFail: Boolean(n.retryOnFail),
          maxTries: n.maxTries || 3,
        },
      };
    });

    const edges: FlowEdge[] = [];
    const conn = payload.connections || {};
    let edgeSeq = 1;
    for (const [srcName, cfg] of Object.entries(conn)) {
      const sourceId = nameToId.get(srcName);
      if (!sourceId) continue;
      const mainGroups = Array.isArray(cfg?.main) ? cfg.main : [];
      mainGroups.forEach((group: Array<any>, outputIdx: number) => {
        if (!Array.isArray(group)) return;
        for (const target of group) {
          const targetId = nameToId.get(String(target?.node || ''));
          if (!targetId) continue;
          edges.push({
            id: `e_imp_${edgeSeq++}`,
            source: sourceId,
            target: targetId,
            sourceHandle: outputIdx === 1 ? 'err' : 'out',
          });
        }
      });
    }

    return {
      name: payload.name || 'Imported n8n Workflow',
      description: String(payload.meta?.description || 'Imported from n8n workflow JSON'),
      nodes,
      edges,
      warnings: nodes.length === 0 ? ['No convertible nodes found in imported JSON.'] : [],
    };
  }
}
