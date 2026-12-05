"use client";

import React, { useEffect, useState } from "react";
import { KeyRound, Plus, Trash2 } from "lucide-react";
import StudioShell from "@/components/StudioShell";
import { apiFetch } from "@/lib/api";

export default function CredentialsPage() {
  const [creds, setCreds] = useState<any[]>([]);
  const [name, setName] = useState("");
  const [providerType, setProviderType] = useState("SLACK_WEBHOOK");
  const [secretValue, setSecretValue] = useState("");

  const load = () => apiFetch<any[]>("/credentials").then(setCreds);
  useEffect(() => {
    load();
  }, []);

  const addCred = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/credentials", {
      method: "POST",
      body: JSON.stringify({ name, providerType, secretValue }),
    });
    setName("");
    setSecretValue("");
    await load();
  };

  return (
    <StudioShell>
      <div className="mx-auto max-w-5xl space-y-6 p-6 lg:p-8">
        <header>
          <h1 className="font-heading text-2xl font-semibold">AES-256-GCM Credential Vault</h1>
          <p className="mt-1 text-sm text-slate-500">
            Secrets are encrypted before storage and never returned in plaintext over REST responses.
          </p>
        </header>

        <form onSubmit={addCred} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 md:grid-cols-4">
          <input
            type="text"
            required
            placeholder="Credential Label"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <select
            value={providerType}
            onChange={(e) => setProviderType(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          >
            <option value="SLACK_WEBHOOK">SLACK_WEBHOOK</option>
            <option value="RESEND">RESEND</option>
            <option value="GEMINI">GEMINI</option>
            <option value="HTTP_BEARER">HTTP_BEARER</option>
          </select>
          <input
            type="password"
            required
            placeholder="Secret Token / API Key"
            value={secretValue}
            onChange={(e) => setSecretValue(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0EA5E9] px-4 py-2 text-xs font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            Encrypt &amp; Save
          </button>
        </form>

        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {creds.map((c) => (
            <div key={c.id} className="flex items-center justify-between px-5 py-3.5 text-xs">
              <div className="flex items-center gap-3">
                <KeyRound className="h-4 w-4 text-sky-600" />
                <div>
                  <p className="font-semibold text-slate-900">{c.name}</p>
                  <p className="font-mono-metrics text-[11px] text-slate-500">
                    {c.providerType} &bull; {c.maskedPreview}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/credentials/${c.id}`, { method: "DELETE" });
                  await load();
                }}
                className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </StudioShell>
  );
}
