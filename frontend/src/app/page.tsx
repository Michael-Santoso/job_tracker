"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Navbar from "@/components/Navbar";
import KanbanBoard from "@/components/KanbanBoard";
import WelcomeBanner from "@/components/WelcomeBanner";
import AddJobModal from "@/components/AddJobModal";
import StaleCycleBanner from "@/components/StaleCycleBanner";
import { fetchLatestMessage, type LatestMessage } from "@/lib/api";

function AssistantWidget() {
  const router = useRouter();
  const [latest, setLatest] = useState<LatestMessage | null>(null);

  useEffect(() => {
    fetchLatestMessage().then(setLatest).catch(() => {});
  }, []);

  const hasMessage = latest?.content && latest.conversation_id;

  return (
    <button
      onClick={() =>
        router.push(
          hasMessage
            ? `/assistant?conversation=${latest!.conversation_id}`
            : "/assistant"
        )
      }
      className="group flex w-full items-start gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 text-left shadow-sm transition-all hover:border-brand-300 hover:shadow-md"
    >
      {/* Icon */}
      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-600 transition-colors group-hover:bg-brand-700">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M12 1v4M12 19v4M4.22 4.22l2.83 2.83M16.95 16.95l2.83 2.83M1 12h4M19 12h4M4.22 19.78l2.83-2.83M16.95 7.05l2.83-2.83" />
        </svg>
      </div>

      {/* Content */}
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-0.5">ApplyPilot Assistant</p>
        {hasMessage ? (
          <p className="truncate text-sm text-gray-700">
            <span className="font-medium text-gray-400 mr-1">{latest!.role === "user" ? "You:" : "Assistant:"}</span>
            {latest!.content}
          </p>
        ) : (
          <p className="text-sm text-gray-400 italic">Ask me anything about your job search…</p>
        )}
      </div>

      {/* Arrow */}
      <svg className="mt-1 shrink-0 text-gray-300 transition-colors group-hover:text-brand-500" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="9 18 15 12 9 6" />
      </svg>
    </button>
  );
}

export default function DashboardPage() {
  const [showAddJob, setShowAddJob] = useState(false);

  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="mx-auto max-w-screen-2xl px-4 py-8">
        <WelcomeBanner />

        <StaleCycleBanner />

        {/* Assistant widget */}
        <div className="mb-5">
          <AssistantWidget />
        </div>

        <div className="mb-5 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-gray-900">Your Pipeline</h2>
            <p className="text-sm text-gray-500">Drag cards between stages to update status</p>
          </div>
          <button
            onClick={() => setShowAddJob(true)}
            className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-700"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Add Job
          </button>
        </div>

        <KanbanBoard />
      </main>

      {showAddJob && <AddJobModal onClose={() => setShowAddJob(false)} />}
    </div>
  );
}
