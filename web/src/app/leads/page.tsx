"use client";

import React, { useEffect, useState } from "react";
import StudioShell from "@/components/StudioShell";
import { apiFetch } from "@/lib/api";

export default function LeadsPage() {
  const [leads, setLeads] = useState<any[]>([]);
  useEffect(() => {
    apiFetch<any[]>("/leads").then(setLeads);
  }, []);

  return (
    <StudioShell>
      <div className="mx-auto max-w-6xl space-y-6 p-6 lg:p-8">
        <header>
          <h1 className="font-heading text-2xl font-semibold">Automated CRM Leads</h1>
          <p className="mt-1 text-sm text-slate-500">
            Qualified contacts upserted directly by FlowForge DAG lead pipelines.
          </p>
        </header>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Lead</th>
                <th className="px-4 py-3">Company</th>
                <th className="px-4 py-3">Intent</th>
                <th className="px-4 py-3">AI Score</th>
                <th className="px-4 py-3">Stage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {leads.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{l.fullName}</p>
                    <p className="font-mono-metrics text-[11px] text-slate-500">{l.email}</p>
                  </td>
                  <td className="px-4 py-3 text-slate-700">{l.company || "-"}</td>
                  <td className="px-4 py-3 text-slate-700">{l.intentCategory}</td>
                  <td className="font-mono-metrics px-4 py-3 font-semibold text-sky-700">
                    {l.leadScore} / 100
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                      {l.stage}
                    </span>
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
