"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Plus, Webhook } from "lucide-react";
import StudioShell from "@/components/StudioShell";
import { apiFetch } from "@/lib/api";

interface WorkflowSummary {
  id: string;
  name: string;
  slug: string;
  description: string;
  status: string;
  tags: string[];
  webhookPath: string | null;
  _count: { executions: number };
}

export default function WorkflowsPage() {
  const router = useRouter();
  const [workflows, setWorkflows] = useState<WorkflowSummary[]>([]);

  useEffect(() => {
    apiFetch<WorkflowSummary[]>("/workflows").then(setWorkflows);
  }, []);

  const handleCreateBlank = async () => {
    const created = await apiFetch<WorkflowSummary>("/workflows", {
      method: "POST",
      body: JSON.stringify({
        name: "Automate customer onboarding alerts",
        description: "Validates signup payload and notifies onboarding team.",
        tags: ["onboarding", "automation"],
        nodesJson: [
          {
            id: "t1",
            type: "manual_trigger",
            position: { x: 80, y: 160 },
            data: { label: "Manual Trigger" },
          },
          {
            id: "ai1",
            type: "ai_classify_draft",
            position: { x: 360, y: 160 },
            data: { label: "AI Qualify & Draft", requireHumanApproval: false },
          },
        ],
        edgesJson: [{ id: "e1", source: "t1", target: "ai1", sourceHandle: "out" }],
      }),
    });
    router.push(`/workflows/${created.id}`);
  };

  return (
    <StudioShell>
      <div className="mx-auto max-w-6xl space-y-6 p-6 lg:p-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-heading text-2xl font-semibold">Workflow Automations</h1>
            <p className="mt-1 text-sm text-slate-500">
              Visual DAG graphs, live webhook pipelines, and unattended Error Workflows.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCreateBlank}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0EA5E9] px-4 py-2 text-xs font-semibold text-white hover:bg-sky-600"
          >
            <Plus className="h-4 w-4" />
            New Workflow
          </button>
        </header>

        <div className="grid gap-4 md:grid-cols-2">
          {workflows.map((wf) => (
            <Link
              key={wf.id}
              href={`/workflows/${wf.id}`}
              className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-sky-400"
            >
              <div className="flex items-center justify-between">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                    wf.status === "PUBLISHED"
                      ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {wf.status}
                </span>
                <ArrowUpRight className="h-4 w-4 text-slate-400 group-hover:text-sky-600" />
              </div>
              <h2 className="font-heading mt-2.5 text-base font-semibold text-slate-900">
                {wf.name}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{wf.description}</p>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                <span className="font-mono-metrics inline-flex items-center gap-1 text-[11px]">
                  <Webhook className="h-3.5 w-3.5 text-amber-500" />
                  {wf.webhookPath ? `/webhooks/acme-ops/${wf.webhookPath}` : "Manual / Trigger"}
                </span>
                <span className="font-mono-metrics text-[11px] font-medium text-slate-700">
                  {wf._count.executions} executions
                </span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </StudioShell>
  );
}
