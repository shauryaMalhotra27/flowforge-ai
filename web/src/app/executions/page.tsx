"use client";

import React, { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import StudioShell from "@/components/StudioShell";
import { apiFetch } from "@/lib/api";

export default function ExecutionsPage() {
  const [runs, setRuns] = useState<any[]>([]);

  const load = () => apiFetch<any[]>("/executions").then(setRuns);
  useEffect(() => {
    load();
  }, []);

  const retry = async (id: string) => {
    await apiFetch(`/executions/${id}/retry`, { method: "POST" });
    await load();
  };

  return (
    <StudioShell>
      <div className="mx-auto max-w-6xl space-y-6 p-6 lg:p-8">
        <header>
          <h1 className="font-heading text-2xl font-semibold">Execution Audit Log</h1>
          <p className="mt-1 text-sm text-slate-500">
            Step-by-step DAG runs with trigger metadata, latency, AI token totals, and retry-from-failed recovery.
          </p>
        </header>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Workflow</th>
                <th className="px-4 py-3">Trigger</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Duration</th>
                <th className="px-4 py-3">Tokens</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {runs.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {r.workflow?.name || r.workflowId}
                  </td>
                  <td className="font-mono-metrics px-4 py-3 text-slate-600">{r.triggerType}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-800">
                      {r.status}
                    </span>
                  </td>
                  <td className="font-mono-metrics px-4 py-3 text-slate-600">
                    {r.durationMs ? `${r.durationMs}ms` : "-"}
                  </td>
                  <td className="font-mono-metrics px-4 py-3 text-slate-600">{r.totalAiTokens}</td>
                  <td className="px-4 py-3 text-right">
                    {r.status === "FAILED" && (
                      <button
                        type="button"
                        onClick={() => retry(r.id)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] hover:bg-slate-50"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Retry Failed
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </StudioShell>
  );
}
