"use client";

import { useState } from "react";
import { ResponsiveSankey } from "@nivo/sankey";
import Navbar from "@/components/Navbar";
import { fetchStatusFlow, type StatusTransition } from "@/lib/api";

// ── Config ────────────────────────────────────────────────────────────────────

const STATUS_LABEL: Record<string, string> = {
  saved: "Bookmarked",
  applied: "Applied",
  interview: "Interviewing",
  offer: "Offer Received",
  closed: "Closed",
};

const STATUS_COLOR: Record<string, string> = {
  Applications: "#6366f1",
  Bookmarked: "#94a3b8",
  Applied: "#3b82f6",
  Interviewing: "#f97316",
  "Offer Received": "#22c55e",
  Closed: "#ef4444",
};

const STATUS_ORDER: Record<string, number> = {
  saved: 0, applied: 1, interview: 2, offer: 3, closed: 99,
};

const LEGEND = Object.entries(STATUS_COLOR).filter(([id]) => id !== "Applications");

// ── Helpers ───────────────────────────────────────────────────────────────────

function nodeLabel(status: string | null): string {
  if (status === null) return "Applications";
  return STATUS_LABEL[status] ?? status;
}

function buildSankey(transitions: StatusTransition[]) {
  const filtered = transitions.filter(({ from_status, to_status, count }) => {
    if (count === 0) return false;
    if (from_status === null) return true;
    if (to_status === "closed") return true;
    return (STATUS_ORDER[to_status] ?? -1) > (STATUS_ORDER[from_status] ?? -1);
  });
  if (filtered.length === 0) return null;

  const nodeSet = new Set<string>();
  const links: { source: string; target: string; value: number }[] = [];

  for (const t of filtered) {
    const src = nodeLabel(t.from_status);
    const tgt = nodeLabel(t.to_status);
    nodeSet.add(src);
    nodeSet.add(tgt);
    links.push({ source: src, target: tgt, value: t.count });
  }

  return { nodes: Array.from(nodeSet).map((id) => ({ id })), links };
}

function computeStats(transitions: StatusTransition[]) {
  let total = 0, interviews = 0, offers = 0, closed = 0;
  for (const t of transitions) {
    if (t.from_status === null) total += t.count;
    if (t.to_status === "interview") interviews += t.count;
    if (t.to_status === "offer") offers += t.count;
    if (t.to_status === "closed") closed += t.count;
  }
  const submitted =
    transitions.filter((t) => t.from_status === "saved" && t.to_status === "applied").reduce((s, t) => s + t.count, 0) +
    transitions.filter((t) => t.from_status === null && t.to_status === "applied").reduce((s, t) => s + t.count, 0);
  const interviewRate = submitted > 0 ? Math.round((interviews / submitted) * 100) : 0;
  const offerRate = interviews > 0 ? Math.round((offers / interviews) * 100) : 0;
  return { total, interviews, offers, closed, interviewRate, offerRate };
}

// ── Stat card ─────────────────────────────────────────────────────────────────

function StatCard({ label, value, sub, color }: { label: string; value: string | number; sub?: string; color: string }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-gray-400">{label}</p>
      <p className={`mt-1 text-3xl font-bold ${color}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-gray-400">{sub}</p>}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function InsightsPage() {
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [transitions, setTransitions] = useState<StatusTransition[] | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  async function generate() {
    setState("loading");
    try {
      const data = await fetchStatusFlow();
      setTransitions(data.transitions);
      setState("done");
    } catch {
      setErrorMsg("Failed to load insights. Make sure the backend is running.");
      setState("error");
    }
  }

  const sankeyData = transitions ? buildSankey(transitions) : null;
  const stats = transitions ? computeStats(transitions) : null;

  return (
    <div className="min-h-screen bg-gray-50">
      <Navbar />
      <main className="mx-auto max-w-screen-2xl px-4 py-8">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-900">Insights</h1>
            <p className="text-sm text-gray-500">
              Your application pipeline, visualised from status change history
            </p>
          </div>
          <button
            onClick={generate}
            disabled={state === "loading"}
            className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:opacity-60"
          >
            {state === "loading" ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                Generating...
              </>
            ) : state === "done" ? (
              <>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="23 4 23 10 17 10" /><polyline points="1 20 1 14 7 14" />
                  <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
                </svg>
                Refresh
              </>
            ) : (
              <>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="5 3 19 12 5 21 5 3" />
                </svg>
                Generate Insights
              </>
            )}
          </button>
        </div>

        {/* Idle state */}
        {state === "idle" && (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-gray-300 bg-white py-24 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-indigo-50">
              <svg className="h-7 w-7 text-indigo-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
              </svg>
            </div>
            <p className="text-sm font-semibold text-gray-700">No insights generated yet</p>
            <p className="mt-1 text-xs text-gray-400">
              Click <span className="font-medium text-indigo-600">Generate Insights</span> to visualise your pipeline flow
            </p>
          </div>
        )}

        {/* Loading */}
        {state === "loading" && (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-gray-200 bg-white py-24">
            <div className="h-9 w-9 animate-spin rounded-full border-4 border-indigo-200 border-t-indigo-500" />
            <p className="mt-4 text-sm text-gray-400">Generating insights...</p>
          </div>
        )}

        {/* Error */}
        {state === "error" && (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-red-100 bg-red-50 py-24 text-center">
            <p className="text-sm font-medium text-red-600">{errorMsg}</p>
            <button onClick={generate} className="mt-4 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700">
              Try again
            </button>
          </div>
        )}

        {/* Results */}
        {state === "done" && stats && (
          <div className="space-y-6">
            {/* Stats */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <StatCard label="Total Tracked" value={stats.total} color="text-indigo-600" />
              <StatCard label="Interviews" value={stats.interviews} sub="status changes to interview" color="text-orange-500" />
              <StatCard label="Interview Rate" value={`${stats.interviewRate}%`} sub="of submitted apps" color="text-amber-600" />
              <StatCard label="Offers" value={stats.offers} sub={`${stats.offerRate}% of interviews`} color="text-green-600" />
            </div>

            {/* Sankey */}
            <div className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
              <h2 className="mb-1 text-sm font-semibold text-gray-900">Application Flow</h2>
              <p className="mb-6 text-xs text-gray-400">
                How your applications have moved through the pipeline over time
              </p>

              {sankeyData ? (
                <>
                  <div style={{ height: 420 }}>
                    <ResponsiveSankey
                      data={sankeyData}
                      margin={{ top: 20, right: 200, bottom: 20, left: 60 }}
                      align="justify"
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      colors={(node: any) => STATUS_COLOR[node.id as string] ?? "#6366f1"}
                      nodeOpacity={1}
                      nodeThickness={24}
                      nodeInnerPadding={4}
                      nodeBorderRadius={4}
                      nodeBorderWidth={0}
                      linkOpacity={0.35}
                      linkHoverOthersOpacity={0.08}
                      enableLinkGradient={true}
                      labelPosition="outside"
                      labelOrientation="horizontal"
                      labelPadding={20}
                      labelTextColor="#374151"
                    />
                  </div>

                  <div className="mt-4 flex flex-wrap gap-4">
                    {LEGEND.filter(([id]) => sankeyData.nodes.some((n) => n.id === id)).map(([id, color]) => (
                      <div key={id} className="flex items-center gap-1.5">
                        <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} />
                        <span className="text-xs text-gray-500">{id}</span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="flex h-48 flex-col items-center justify-center gap-2 text-center">
                  <p className="text-sm font-medium text-gray-400">Not enough history yet</p>
                  <p className="text-xs text-gray-300">
                    Status changes will appear here as you move jobs through the pipeline.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
