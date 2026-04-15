"use client";

import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { signOut } from "@/lib/auth";
import { useUser } from "@/lib/useUser";
import { fetchCycles } from "@/lib/api";
import { useCycle } from "@/context/CycleContext";
import type { JobCycle } from "@/types";
import NotificationBell from "@/components/NotificationBell";

function CyclePill() {
  const { activeCycle, setActiveCycle } = useCycle();
  const { data: cycles = [] } = useSWR("cycles", fetchCycles);
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
          activeCycle
            ? "border-brand-200 bg-brand-50 text-brand-700 hover:bg-brand-100"
            : "border-gray-200 bg-gray-50 text-gray-500 hover:bg-gray-100"
        }`}
      >
        <svg
          width="11"
          height="11"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
        {activeCycle ? activeCycle.name : "All Time"}
        <svg
          width="10"
          height="10"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full z-40 mt-1.5 w-56 rounded-xl border border-gray-200 bg-white py-1 shadow-lg">
            <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
              Job Cycle
            </div>
            <button
              onClick={() => {
                setActiveCycle(null);
                setOpen(false);
              }}
              className={`flex w-full items-center gap-2 px-3 py-2 text-xs transition-colors hover:bg-gray-50 ${!activeCycle ? "font-semibold text-brand-700" : "text-gray-700"}`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${!activeCycle ? "bg-brand-500" : "bg-transparent"}`}
              />
              All Time
            </button>
            {cycles.map((c: JobCycle) => (
              <button
                key={c.id}
                onClick={() => {
                  setActiveCycle(c);
                  setOpen(false);
                }}
                className={`flex w-full items-center gap-2 px-3 py-2 text-xs transition-colors hover:bg-gray-50 ${activeCycle?.id === c.id ? "font-semibold text-brand-700" : "text-gray-700"}`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${activeCycle?.id === c.id ? "bg-brand-500" : "bg-transparent"}`}
                />
                <span className="flex-1 text-left truncate">{c.name}</span>
                <span className="text-[10px] text-gray-400">
                  {new Date(c.start_date).getFullYear()} –{" "}
                  {new Date(c.end_date).getFullYear()}
                </span>
              </button>
            ))}
            <div className="mx-3 my-1 border-t border-gray-100" />
            <a
              href="/settings#cycles"
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-2 px-3 py-2 text-xs text-gray-400 hover:bg-gray-50 hover:text-gray-600 transition-colors"
            >
              Manage cycles →
            </a>
          </div>
        </>
      )}
    </div>
  );
}

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const user = useUser();

  async function handleSignOut() {
    await signOut();
    router.push("/login");
  }

  const navLinks = [
    { href: "/", label: "Dashboard" },
    { href: "/assistant", label: "Assistant" },
    { href: "/timeline", label: "Timeline" },
    { href: "/insights", label: "Insights" },
    { href: "/settings", label: "Settings" },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-gray-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-screen-2xl items-center justify-between px-4">
        {/* Logo */}
        <Link href="/" className="group flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 shadow-sm transition-colors group-hover:bg-brand-700">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="white"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="2" y="7" width="20" height="14" rx="2" />
              <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
            </svg>
          </div>
          <span className="text-base font-bold text-gray-900">ApplyPilot</span>
        </Link>

        {/* Nav */}
        <nav className="flex items-center gap-1">
          {navLinks.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${
                pathname === href
                  ? "bg-gray-100 font-medium text-gray-900"
                  : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
              }`}
            >
              {label}
            </Link>
          ))}

          <div className="mx-1" />
          <CyclePill />

          <div className="mx-2 h-4 w-px bg-gray-200" />

          <NotificationBell />

          {/* User avatar */}
          {user && (
            <div className="mr-1 flex items-center gap-2">
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.name}
                  className="h-7 w-7 rounded-full ring-1 ring-gray-200"
                />
              ) : (
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-100 ring-1 ring-brand-200">
                  <span className="text-xs font-semibold text-brand-700">
                    {user.initials}
                  </span>
                </div>
              )}
            </div>
          )}

          <button
            onClick={handleSignOut}
            className="rounded-lg px-3 py-1.5 text-sm text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900"
          >
            Sign out
          </button>
        </nav>
      </div>
    </header>
  );
}
