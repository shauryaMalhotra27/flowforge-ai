"use client";

import React, { useEffect, useState } from "react";
import StudioShell from "@/components/StudioShell";
import { apiFetch } from "@/lib/api";

export default function AnalyticsPage() {
  const [data, setData] = useState<any>(null);
  useEffect(() => {
    apiFetch<any>("/analytics/overview").then(setData);
  }, []);

  return (
    <StudioShell>
      <div className="mx-auto max-w-5xl space-y-6 p-6 lg:p-8">
        <header>
          <h1 className="font-heading text-2xl font-semibold">Automation &amp; AI FinOps Metrics</h1>
          <p className="mt-1 text-sm text-slate-500">
            Execution success rate, runtime performance, and AI token spend across workflows.
          </p>
        </header>

        {data && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Active Workflows</p>
              <p className="font-mono-metrics mt-2 text-2xl font-semibold">{data.workflowsCount}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Success Rate</p>
              <p className="font-mono-metrics mt-2 text-2xl font-semibold">{data.successRatePct}%</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Leads Captured</p>
              <p className="font-mono-metrics mt-2 text-2xl font-semibold">{data.leadsCaptured}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">AI Token Usage</p>
              <p className="font-mono-metrics mt-2 text-2xl font-semibold">
                {data.totalTokens.toLocaleString()} (${data.totalCostUsd})
              </p>
            </div>
          </div>
        )}
      </div>
    </StudioShell>
  );
}
