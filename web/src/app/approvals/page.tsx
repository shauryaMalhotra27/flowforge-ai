"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import StudioShell from "@/components/StudioShell";
import { apiFetch } from "@/lib/api";

interface ApprovalItem {
  id: string;
  actionSummary: string;
  status: string;
  proposedPayload: Record<string, any>;
  execution: { id: string; workflow: { name: string } };
}

export default function ApprovalsPage() {
  const [approvals, setApprovals] = useState<ApprovalItem[]>([]);
  const [feedback, setFeedback] = useState("");

  const load = () => apiFetch<ApprovalItem[]>("/approvals").then(setApprovals);
  useEffect(() => {
    load();
  }, []);

  const decide = async (id: string, decision: "APPROVE" | "REJECT") => {
    const res = await apiFetch<any>(`/approvals/${id}/decision`, {
      method: "POST",
      body: JSON.stringify({ decision, reviewNote: `Studio decision: ${decision}` }),
    });
    setFeedback(`Approval ${id.slice(0, 8)} ${res.status} — Execution resumed (${res.resumedStatus}).`);
    await load();
  };

  return (
    <StudioShell>
      <div className="mx-auto max-w-5xl space-y-6 p-6 lg:p-8">
        <header>
          <h1 className="font-heading text-2xl font-semibold">Human-in-the-Loop Approvals</h1>
          <p className="mt-1 text-sm text-slate-500">
            AI workflow pause gates awaiting approval before CRM updates or customer outreach.
          </p>
        </header>

        {feedback && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
            {feedback}
          </div>
        )}

        <div className="space-y-4">
          {approvals.map((apr) => (
            <div key={apr.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-medium text-sky-700">{apr.execution.workflow.name}</span>
                  <h2 className="font-heading mt-0.5 text-base font-semibold text-slate-900">
                    {apr.actionSummary}
                  </h2>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                    apr.status === "PENDING"
                      ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
                      : "bg-emerald-50 text-emerald-700"
                  }`}
                >
                  {apr.status}
                </span>
              </div>

              <pre className="font-mono-metrics mt-3 max-h-40 overflow-auto rounded-xl bg-slate-900 p-3 text-[11px] text-slate-100">
                {JSON.stringify(apr.proposedPayload, null, 2)}
              </pre>

              {apr.status === "PENDING" && (
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => decide(apr.id, "APPROVE")}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve &amp; Resume Workflow
                  </button>
                  <button
                    type="button"
                    onClick={() => decide(apr.id, "REJECT")}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject &amp; Halt
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </StudioShell>
  );
}
