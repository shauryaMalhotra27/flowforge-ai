"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  CheckSquare,
  GitBranch,
  History,
  KeyRound,
  Layers,
  LogOut,
  Users,
  Workflow,
} from "lucide-react";
import { clearAuth, getStoredUser, getToken, type StudioUser } from "@/lib/api";

const LINKS = [
  { href: "/workflows", label: "Workflows", icon: Workflow },
  { href: "/approvals", label: "Approvals", icon: CheckSquare },
  { href: "/executions", label: "Executions", icon: History },
  { href: "/leads", label: "CRM Leads", icon: Users },
  { href: "/templates", label: "Templates", icon: Layers },
  { href: "/credentials", label: "Credentials", icon: KeyRound },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
];

export default function StudioShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<StudioUser | null>(null);

  useEffect(() => {
    const u = getStoredUser();
    const t = getToken();
    if (!u || !t) {
      router.replace("/login");
      return;
    }
    setUser(u);
  }, [router]);

  const handleLogout = () => {
    clearAuth();
    router.replace("/login");
  };

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-xs text-slate-400">
        Loading FlowForge Studio...
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-slate-900">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-800 bg-[#0F172A] text-slate-100 lg:flex">
        <div className="flex h-15 items-center gap-2.5 border-b border-slate-800 px-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0EA5E9] text-white">
            <GitBranch className="h-4 w-4" />
          </div>
          <div>
            <p className="font-heading text-sm font-semibold text-white">FlowForge AI</p>
            <p className="text-[11px] text-slate-400">Acme Revenue Ops</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Studio Navigation">
          {LINKS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition ${
                  active
                    ? "bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-4">
          <div className="mb-2 flex items-center justify-between">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-white">{user.fullName}</p>
              <p className="truncate text-[10px] text-slate-400">{user.role}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign Out"
              className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
