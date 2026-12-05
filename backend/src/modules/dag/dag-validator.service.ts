import { Injectable } from '@nestjs/common';

export interface FlowNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: Record<string, any>;
}

export interface FlowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
}

export interface ValidationIssue {
  level: 'ERROR' | 'WARNING';
  nodeId?: string;
  code: string;
  message: string;
}

@Injectable()
export class DagValidatorService {
  validate(
    nodes: FlowNode[],
    edges: FlowEdge[],
    errorWorkflowId?: string | null,
  ): { valid: boolean; status: 'VALID' | 'INVALID' | 'WARNING'; issues: ValidationIssue[] } {
    const issues: ValidationIssue[] = [];
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));

    if (nodes.length === 0) {
      issues.push({
        level: 'ERROR',
        code: 'EMPTY_WORKFLOW',
        message: 'Workflow must contain at least one trigger and action node.',
      });
      return { valid: false, status: 'INVALID', issues };
    }

    const triggers = nodes.filter((n) => n.type.endsWith('_trigger'));
    if (triggers.length === 0) {
      issues.push({
        level: 'ERROR',
        code: 'MISSING_TRIGGER',
        message: 'Add a Webhook, Cron Schedule, or Manual trigger node to start execution.',
      });
    }

    // Kahn's topological sort to detect cycles strictly
    const inDegree = new Map<string, number>();
    const adj = new Map<string, string[]>();
    for (const n of nodes) {
      inDegree.set(n.id, 0);
      adj.set(n.id, []);
    }
    for (const e of edges) {
      if (!nodeMap.has(e.source) || !nodeMap.has(e.target)) continue;
      adj.get(e.source)!.push(e.target);
      inDegree.set(e.target, (inDegree.get(e.target) || 0) + 1);
    }

    const queue = nodes.filter((n) => (inDegree.get(n.id) || 0) === 0).map((n) => n.id);
    let visited = 0;
    while (queue.length > 0) {
      const cur = queue.shift()!;
      visited += 1;
      for (const nxt of adj.get(cur) || []) {
        const nextDeg = (inDegree.get(nxt) || 1) - 1;
        inDegree.set(nxt, nextDeg);
        if (nextDeg === 0) queue.push(nxt);
      }
    }

    if (visited < nodes.length) {
      issues.push({
        level: 'ERROR',
        code: 'CYCLE_DETECTED',
        message: 'Workflow validation failed: Cycle detected in graph edges. FlowForge workflows must form a valid DAG.',
      });
    }

    // Reachability check from triggers
    const reachable = new Set<string>();
    const bfs = triggers.map((t) => t.id);
    while (bfs.length > 0) {
      const cur = bfs.shift()!;
      if (reachable.has(cur)) continue;
      reachable.add(cur);
      for (const nxt of adj.get(cur) || []) bfs.push(nxt);
    }
    for (const n of nodes) {
      if (!reachable.has(n.id) && !n.type.endsWith('_trigger')) {
        issues.push({
          level: 'WARNING',
          nodeId: n.id,
          code: 'ORPHAN_NODE',
          message: `Node '${n.data?.label || n.id}' is not reachable from any workflow trigger.`,
        });
      }
    }

    // Fallible node error handling check (matches n8n-error-handling skill!)
    const isWebhookFlow = nodes.some((n) => n.type === 'webhook_trigger');
    for (const n of nodes) {
      if (n.type === 'http_request') {
        const hasErrEdge = edges.some((e) => e.source === n.id && e.sourceHandle === 'err');
        const hasRetry = Boolean(n.data?.retryOnFail);
        if (!hasErrEdge && !hasRetry && isWebhookFlow) {
          issues.push({
            level: 'ERROR',
            nodeId: n.id,
            code: 'MISSING_ERROR_BRANCH',
            message: `Fallible HTTP node '${n.data?.label || n.id}' in a webhook flow must wire its 'err' handle or enable retryOnFail.`,
          });
        }
      }
    }

    if (!errorWorkflowId) {
      issues.push({
        level: 'WARNING',
        code: 'NO_ERROR_WORKFLOW',
        message: 'Assign a fallback Error Workflow before publishing unattended automations.',
      });
    }

    const hasError = issues.some((i) => i.level === 'ERROR');
    const hasWarn = issues.some((i) => i.level === 'WARNING');
    return {
      valid: !hasError,
      status: hasError ? 'INVALID' : hasWarn ? 'WARNING' : 'VALID',
      issues,
    };
  }
}
