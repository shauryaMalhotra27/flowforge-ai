import { DagValidatorService } from '../src/modules/dag/dag-validator.service';
import { N8nBridgeService } from '../src/modules/dag/n8n-bridge.service';

describe('FlowForge AI DAG Validator & n8n Bridge Unit Tests', () => {
  const validator = new DagValidatorService();
  const bridge = new N8nBridgeService();

  it('detects cycles via Kahn topological check and rejects cyclical graphs', () => {
    const res = validator.validate(
      [
        { id: 't1', type: 'webhook_trigger', position: { x: 0, y: 0 }, data: { label: 'Trigger' } },
        { id: 'a', type: 'condition_branch', position: { x: 200, y: 0 }, data: { label: 'If High Fit' } },
        { id: 'b', type: 'ai_classify_draft', position: { x: 400, y: 0 }, data: { label: 'AI Classify' } },
      ],
      [
        { id: 'e1', source: 't1', target: 'a', sourceHandle: 'out' },
        { id: 'e2', source: 'a', target: 'b', sourceHandle: 'true' },
        { id: 'e3', source: 'b', target: 'a', sourceHandle: 'out' },
      ],
    );
    expect(res.valid).toBe(false);
    expect(res.issues.some((i) => i.code === 'CYCLE_DETECTED')).toBe(true);
  });

  it('requires error handling branch or retryOnFail for http_request inside webhook workflows', () => {
    const res = validator.validate(
      [
        { id: 't1', type: 'webhook_trigger', position: { x: 0, y: 0 }, data: { label: 'Webhook' } },
        { id: 'h1', type: 'http_request', position: { x: 200, y: 0 }, data: { label: 'Enrich API', retryOnFail: false } },
      ],
      [{ id: 'e1', source: 't1', target: 'h1', sourceHandle: 'out' }],
    );
    expect(res.valid).toBe(false);
    expect(res.issues.some((i) => i.code === 'MISSING_ERROR_BRANCH')).toBe(true);
  });

  it('round-trips FlowForge DAG JSON to/from n8n workflow export schema cleanly', () => {
    const exported = bridge.exportToN8n({
      name: 'Lead Qualifier',
      description: 'Test',
      errorWorkflowId: 'err_wf_1',
      nodes: [
        { id: 't1', type: 'webhook_trigger', position: { x: 50, y: 100 }, data: { label: 'Webhook' } },
        { id: 'ai1', type: 'ai_classify_draft', position: { x: 300, y: 100 }, data: { label: 'Classify' } },
      ],
      edges: [{ id: 'e1', source: 't1', target: 'ai1', sourceHandle: 'out' }],
    });
    expect(exported.nodes[0].type).toBe('n8n-nodes-base.webhook');
    expect(exported.settings.errorWorkflow).toBe('err_wf_1');

    const reimported = bridge.importFromN8n(exported);
    expect(reimported.nodes).toHaveLength(2);
    expect(reimported.edges).toHaveLength(1);
    expect(reimported.nodes[1].type).toBe('ai_classify_draft');
  });
});
