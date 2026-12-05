"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy } from "lucide-react";
import StudioShell from "@/components/StudioShell";
import { apiFetch } from "@/lib/api";

export default function TemplatesPage() {
  const router = useRouter();
  const [templates, setTemplates] = useState<any[]>([]);

  useEffect(() => {
    apiFetch<any[]>("/templates").then(setTemplates);
  }, []);

  const clone = async (slug: string) => {
    const wf = await apiFetch<any>(`/templates/${slug}/clone`, { method: "POST" });
    router.push(`/workflows/${wf.id}`);
  };

  return (
    <StudioShell>
      <div className="mx-auto max-w-5xl space-y-6 p-6 lg:p-8">
        <header>
          <h1 className="font-heading text-2xl font-semibold">Workflow Blueprints</h1>
          <p className="mt-1 text-sm text-slate-500">
            Production-ready automation templates with pre-wired validation &amp; error branches.
          </p>
        </header>

        <div className="grid gap-4 md:grid-cols-2">
          {templates.map((t) => (
            <div key={t.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <span className="rounded bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
                {t.category}
              </span>
              <h2 className="font-heading mt-2 text-base font-semibold">{t.name}</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{t.description}</p>
              <button
                type="button"
                onClick={() => clone(t.slug)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#0EA5E9] px-3.5 py-2 text-xs font-semibold text-white hover:bg-sky-600"
              >
                <Copy className="h-3.5 w-3.5" />
                Use Blueprint
              </button>
            </div>
          ))}
        </div>
      </div>
    </StudioShell>
  );
}
