"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, GitBranch, KeyRound, Sparkles } from "lucide-react";
import { loginStudio } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("owner@acme-ops.flowforge.io");
  const [password, setPassword] = useState("DemoUser123!");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await loginStudio(email, password);
      router.push("/workflows");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <div className="flex flex-1 flex-col justify-between bg-[#0F172A] p-8 text-white lg:p-14">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0EA5E9]">
            <GitBranch className="h-5 w-5 text-white" />
          </div>
          <span className="font-heading text-lg font-semibold">FlowForge AI</span>
        </div>

        <div className="my-10 max-w-xl">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/20 px-3 py-1 text-xs font-medium text-sky-300 ring-1 ring-sky-500/30">
            <Sparkles className="h-3.5 w-3.5" />
            Precision Visual DAG Automation Studio
          </span>
          <h1 className="font-heading mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
            Build, validate, and monitor AI-powered business workflows visually.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-300">
            Orchestrate webhooks, schema validators, error branches, encrypted AES-256-GCM credentials, AI lead scoring with human approval pause gates, and clean n8n JSON export/import.
          </p>
        </div>

        <p className="text-xs text-slate-500">
          Workspace: Acme Revenue Operations (acme-ops) &bull; Webhook Route: /api/v1/webhooks/acme-ops/lead-intake
        </p>
      </div>

      <div className="flex flex-1 items-center justify-center bg-[#F8FAFC] p-6 sm:p-12">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <h2 className="font-heading text-xl font-semibold">Sign in to FlowForge Studio</h2>
          <p className="mt-1 text-xs text-slate-500">Demo Owner prefilled for instant access</p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="email" className="block text-xs font-medium text-slate-700">Email</label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#0EA5E9]"
              />
            </div>
            <div>
              <label htmlFor="password" className="block text-xs font-medium text-slate-700">Password</label>
              <input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#0EA5E9]"
              />
            </div>
            {error && <p className="text-xs text-rose-600">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0EA5E9] px-4 py-2.5 text-sm font-medium text-white hover:bg-sky-600"
            >
              {loading ? "Signing in..." : "Launch Studio"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
            <p className="flex items-center gap-1.5 font-medium text-slate-700">
              <KeyRound className="h-3.5 w-3.5" />
              Demo Accounts (Password: DemoUser123!)
            </p>
            <p className="font-mono-metrics mt-1 text-[11px] text-slate-600">
              owner@acme-ops.flowforge.io &bull; builder@acme-ops.flowforge.io
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
