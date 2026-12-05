"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  addEdge,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Play,
  Rocket,
  Save,
  ShieldCheck,
} from "lucide-react";
import StudioShell from "@/components/StudioShell";
import { apiFetch } from "@/lib/api";

const CATEGORY_STRIPE: Record<string, string> = {
  webhook_trigger: "bg-amber-500",
  cron_trigger: "bg-amber-500",
  manual_trigger: "bg-amber-500",
  validate_schema: "bg-blue-500",
  condition_branch: "bg-blue-500",
  delay_retry: "bg-blue-500",
  ai_classify_draft: "bg-violet-500",
  crm_lead_action: "bg-emerald-500",
  http_request: "bg-emerald-500",
  notify_email_slack: "bg-emerald-500",
  respond_webhook: "bg-emerald-500",
};

function FlowForgeNode({ data, type, selected }: any) {
  const stripe = CATEGORY_STRIPE[type] || "bg-sky-500";
  const hasErrBranch = type === "validate_schema" || type === "http_request";
  return (
    <div
      className={`w-56 overflow-hidden rounded-xl border bg-[#1E293B] text-white shadow-lg transition ${
        selected ? "border-[#0EA5E9] ring-2 ring-sky-400/40" : "border-slate-700"
      }`}
    >
      <div className={`h-1.5 w-full ${stripe}`} />
      <Handle type="target" position={Position.Left} className="!h-3 !w-3 !bg-sky-400" />
      <div className="p-3">
        <p className="font-mono-metrics text-[10px] uppercase tracking-wider text-slate-400">
          {String(type).replace(/_/g, " ")}
        </p>
        <p className="mt-0.5 text-xs font-semibold text-white">{data?.label || "Step"}</p>
        {data?.requireHumanApproval && (
          <span className="mt-1.5 inline-block rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
            Approval Gate
          </span>
        )}
      </div>
      <Handle
        type="source"
        id="out"
        position={Position.Right}
        style={{ top: hasErrBranch ? "38%" : "50%" }}
        className="!h-3 !w-3 !bg-emerald-400"
      />
      {hasErrBranch && (
        <Handle
          type="source"
          id="err"
          position={Position.Right}
          style={{ top: "74%" }}
          className="!h-3 !w-3 !bg-rose-500"
        />
      )}
    </div>
  );
}

const NODE_TYPES = {
  webhook_trigger: FlowForgeNode,
  cron_trigger: FlowForgeNode,
  manual_trigger: FlowForgeNode,
  validate_schema: FlowForgeNode,
  condition_branch: FlowForgeNode,
  delay_retry: FlowForgeNode,
  ai_classify_draft: FlowForgeNode,
  crm_lead_action: FlowForgeNode,
  http_request: FlowForgeNode,
  notify_email_slack: FlowForgeNode,
  respond_webhook: FlowForgeNode,
};

export default function WorkflowStudioPage() {
  const params = useParams<{ id: string }>();
  const [wf, setWf] = useState<any>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedNode, setSelectedNode] = useState<Node | null>(null);
  const [validation, setValidation] = useState<{
    valid: boolean;
    issues: Array<{ level: string; code: string; message: string }>;
  } | null>(null);
  const [lastExec, setLastExec] = useState<any>(null);
  const [n8nExportPreview, setN8nExportPreview] = useState<string>("");
  const [notice, setNotice] = useState("");

  const loadWorkflow = useCallback(async () => {
    const data = await apiFetch<any>(`/workflows/${params.id}`);
    setWf(data);
    const loadedNodes = (data.draftVersion?.nodesJson || []) as Node[];
    const loadedEdges = ((data.draftVersion?.edgesJson || []) as Edge[]).map((e) => ({
      ...e,
      animated: e.sourceHandle === "err" ? false : true,
      style: e.sourceHandle === "err" ? { stroke: "#EF4444", strokeDasharray: "5 5" } : { stroke: "#38BDF8" },
    }));
    setNodes(loadedNodes);
    setEdges(loadedEdges);
    if (loadedNodes[0]) setSelectedNode(loadedNodes[0]);
  }, [params.id, setEdges, setNodes]);

  useEffect(() => {
    loadWorkflow();
  }, [loadWorkflow]);

  const onConnect = useCallback(
    (conn: Connection) => setEdges((eds) => addEdge(conn, eds)),
    [setEdges],
  );

  const handleSave = async () => {
    await apiFetch(`/workflows/${params.id}`, {
      method: "PATCH",
      body: JSON.stringify({ nodesJson: nodes, edgesJson: edges }),
    });
    setNotice("Draft saved cleanly.");
  };

  const handleValidate = async () => {
    const res = await apiFetch<any>(`/workflows/${params.id}/validate`, { method: "POST" });
    setValidation(res);
  };

  const handleExecute = async () => {
    const res = await apiFetch<any>(`/workflows/${params.id}/execute`, {
      method: "POST",
      body: JSON.stringify({ usePinnedData: true }),
    });
    setLastExec(res);
    setNotice(`Test execution finished with status: ${res.status}`);
  };

  const handlePublish = async () => {
    await apiFetch(`/workflows/${params.id}/publish`, { method: "POST" });
    setNotice("Workflow validated & published live!");
    await loadWorkflow();
  };

  const handleExportN8n = async () => {
    const json = await apiFetch<any>(`/workflows/${params.id}/export/n8n`);
    setN8nExportPreview(JSON.stringify(json, null, 2));
  };

  return (
    <StudioShell>
      <div className="flex h-screen flex-col">
        {/* Studio Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#0F172A] px-5 py-3 text-white">
          <div className="flex items-center gap-3">
            <Link href="/workflows" className="text-xs text-slate-400 hover:text-white">
              &larr; Workflows
            </Link>
            <h1 className="font-heading text-sm font-semibold">{wf?.name || "Loading..."}</h1>
            <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
              {wf?.status || "DRAFT"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSave}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-1.5 text-xs hover:bg-slate-800"
            >
              <Save className="h-3.5 w-3.5" />
              Save
            </button>
            <button
              type="button"
              onClick={handleValidate}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-1.5 text-xs hover:bg-slate-800"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-sky-400" />
              Validate DAG
            </button>
            <button
              type="button"
              onClick={handleExecute}
              className="inline-flex items-center gap-1 rounded-lg bg-[#0EA5E9] px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-600"
            >
              <Play className="h-3.5 w-3.5" />
              Test Run
            </button>
            <button
              type="button"
              onClick={handlePublish}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Rocket className="h-3.5 w-3.5" />
              Publish
            </button>
            <button
              type="button"
              onClick={handleExportN8n}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-1.5 text-xs hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              n8n JSON
            </button>
          </div>
        </header>

        {notice && (
          <div className="border-b border-sky-200 bg-sky-50 px-5 py-2 text-xs font-medium text-sky-900">
            {notice}
          </div>
        )}

        <div className="flex min-h-0 flex-1">
          {/* React Flow Dark Canvas */}
          <div className="relative flex-1 bg-[#0F172A]">
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={NODE_TYPES}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeClick={(_e, n) => setSelectedNode(n)}
              fitView
            >
              <Background color="#1E293B" gap={20} />
              <Controls />
            </ReactFlow>
          </div>

          {/* Right Node Inspector & Output Drawer */}
          <aside className="w-80 shrink-0 overflow-y-auto border-l border-slate-200 bg-white p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Node Inspector
            </h2>

            {selectedNode && (
              <div className="mt-3 space-y-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="font-mono-metrics text-[10px] text-sky-700">{selectedNode.type}</p>
                  <p className="text-sm font-semibold text-slate-900">
                    {String(selectedNode.data?.label || selectedNode.id)}
                  </p>
                </div>
                <pre className="font-mono-metrics max-h-48 overflow-auto rounded-xl bg-slate-900 p-3 text-[11px] text-slate-100">
                  {JSON.stringify(selectedNode.data, null, 2)}
                </pre>
              </div>
            )}

            {validation && (
              <div className="mt-4 rounded-xl border border-slate-200 p-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  {validation.valid ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-rose-600" />
                  )}
                  DAG Validation: {validation.valid ? "PASS" : "ISSUES FOUND"}
                </div>
                <ul className="mt-2 space-y-1 text-[11px] text-slate-600">
                  {validation.issues.map((iss, idx) => (
                    <li key={idx}>
                      [{iss.level}] {iss.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {lastExec && (
              <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-xs">
                <p className="font-semibold text-sky-900">
                  Latest Run: {lastExec.status} ({lastExec.stepLogs?.length || 0} steps)
                </p>
                {lastExec.approvalRequest && (
                  <Link
                    href="/approvals"
                    className="mt-2 inline-block font-semibold text-amber-700 hover:underline"
                  >
                    Review Pending Approval Gate &rarr;
                  </Link>
                )}
              </div>
            )}

            {n8nExportPreview && (
              <div className="mt-4">
                <p className="mb-1 text-[11px] font-semibold text-slate-700">n8n Export JSON</p>
                <pre className="font-mono-metrics max-h-48 overflow-auto rounded-xl bg-slate-900 p-3 text-[10px] text-emerald-300">
                  {n8nExportPreview}
                </pre>
              </div>
            )}
          </aside>
        </div>
      </div>
    </StudioShell>
  );
}
