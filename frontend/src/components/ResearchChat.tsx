"use client";

import { useState, useRef, useEffect } from "react";
import useSWR, { mutate as globalMutate } from "swr";
import {
  fetchResearchMessages,
  queryResearch,
  tagResearchMessage,
  fetchJobs,
} from "@/lib/api";
import type { ResearchMessage, JobApplication } from "@/types";

// ── Tag popover (general chat only) ──────────────────────────────────────────

function TagPopover({
  messageId,
  onTagged,
}: {
  messageId: string;
  onTagged: (msg: ResearchMessage) => void;
}) {
  const [open, setOpen] = useState(false);
  const [tagging, setTagging] = useState(false);
  const { data: jobs = [] } = useSWR<JobApplication[]>("jobs", fetchJobs);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  async function tag(jobId: string) {
    setTagging(true);
    try {
      const updated = await tagResearchMessage(messageId, jobId);
      onTagged(updated);
      globalMutate(`research-general`);
      globalMutate(`research-${jobId}`);
    } finally {
      setTagging(false);
      setOpen(false);
    }
  }

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        disabled={tagging}
        className="flex items-center gap-1 rounded px-2 py-1 text-xs text-gray-400 hover:bg-gray-100 hover:text-gray-600"
      >
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z" />
          <line x1="7" y1="7" x2="7.01" y2="7" />
        </svg>
        {tagging ? "Tagging…" : "Tag to job"}
      </button>

      {open && (
        <div className="absolute left-0 top-7 z-20 w-64 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg">
          <p className="border-b border-gray-100 px-3 py-2 text-xs font-medium text-gray-500">
            Tag to a job
          </p>
          <div className="max-h-48 overflow-y-auto">
            {jobs.length === 0 ? (
              <p className="px-3 py-3 text-xs text-gray-400">No jobs yet.</p>
            ) : (
              jobs.map((j) => (
                <button
                  key={j.id}
                  onClick={() => tag(j.id)}
                  className="flex w-full flex-col items-start px-3 py-2 text-left hover:bg-gray-50"
                >
                  <span className="text-xs font-medium text-gray-800">{j.title}</span>
                  <span className="text-xs text-gray-400">{j.company}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Message bubble ────────────────────────────────────────────────────────────


function MessageBubble({
  msg,
  showTag,
  onTagged,
}: {
  msg: ResearchMessage;
  showTag: boolean;
  onTagged?: (m: ResearchMessage) => void;
}) {
  return (
    <div className="space-y-2">
      {/* Question */}
      <div className="flex justify-end">
        <div className="max-w-[80%] rounded-2xl rounded-tr-sm bg-brand-600 px-4 py-2.5">
          <p className="text-sm text-white">{msg.question}</p>
        </div>
      </div>

      {/* Answer */}
      <div className="flex items-end gap-2">
        <div className="flex-1 rounded-2xl rounded-tl-sm border border-gray-100 bg-gray-50 px-4 py-3">
          <p className="whitespace-pre-wrap text-sm text-gray-800">{msg.answer}</p>
          <div className="mt-2">
            <span className="text-[10px] text-gray-300">
              {new Date(msg.created_at).toLocaleString()}
            </span>
          </div>
        </div>
        {showTag && onTagged && (
          <TagPopover messageId={msg.id} onTagged={onTagged} />
        )}
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

interface Props {
  /** If provided, chat is scoped to this job. Otherwise it's the general chat. */
  jobId?: string;
  jobTitle?: string;
  jobCompany?: string;
}

export default function ResearchChat({ jobId, jobTitle, jobCompany }: Props) {
  const swrKey = jobId ? `research-${jobId}` : "research-general";
  const { data: messages = [], mutate } = useSWR<ResearchMessage[]>(
    swrKey,
    () => fetchResearchMessages(jobId)
  );

  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  async function send() {
    const q = question.trim();
    if (!q || loading) return;
    setLoading(true);
    setError("");
    setQuestion("");
    try {
      const newMsg = await queryResearch(q, "both", jobId);
      await mutate([...messages, newMsg], false);
    } catch {
      setError("Query failed. Check that the backend and Ollama are running.");
      setQuestion(q); // restore so user doesn't lose their question
    } finally {
      setLoading(false);
    }
  }

  function handleTagged(updated: ResearchMessage) {
    // Remove the message from general chat after tagging
    mutate(messages.filter((m) => m.id !== updated.id), false);
  }

  function handleKey(e: React.KeyboardEvent) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  }

  const isGeneral = !jobId;
  const placeholder = isGeneral
    ? "Ask anything about a company, role, or industry…"
    : `Ask about ${jobCompany ?? "this company"} or this role…`;

  return (
    <div className="flex h-full flex-col">
      {/* Context badge for job-scoped chat */}
      {jobId && (
        <div className="mb-3 flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-2">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-brand-600">
            <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <p className="text-xs text-brand-700">
            Research for <span className="font-semibold">{jobTitle}</span> at <span className="font-semibold">{jobCompany}</span>. The AI has context about this job.
          </p>
        </div>
      )}

      {/* Message history */}
      <div className="flex-1 space-y-4 overflow-y-auto py-1">
        {messages.length === 0 && !loading && (
          <div className="flex h-40 flex-col items-center justify-center gap-2 text-center text-gray-400">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
            </svg>
            <p className="text-sm">No research yet. Ask your first question below.</p>
          </div>
        )}

        {messages.map((msg) => (
          <MessageBubble
            key={msg.id}
            msg={msg}
            showTag={isGeneral}
            onTagged={handleTagged}
          />
        ))}

        {loading && (
          <div className="flex items-center gap-2 text-sm text-gray-400">
            <span className="inline-flex gap-1">
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400" style={{ animationDelay: "0ms" }} />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400" style={{ animationDelay: "150ms" }} />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-gray-400" style={{ animationDelay: "300ms" }} />
            </span>
            Researching…
          </div>
        )}

        {error && <p className="text-xs text-red-500">{error}</p>}
        <div ref={bottomRef} />
      </div>

      {/* Input area */}
      <div className="mt-4 space-y-2 border-t border-gray-100 pt-4">
        {/* Input + send */}
        <div className="flex gap-2">
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={handleKey}
            placeholder={placeholder}
            rows={2}
            className="flex-1 resize-none rounded-xl border border-gray-200 px-3 py-2.5 text-sm focus:border-brand-400 focus:outline-none focus:ring-1 focus:ring-brand-400"
          />
          <button
            onClick={send}
            disabled={!question.trim() || loading}
            className="self-end rounded-xl bg-brand-600 p-2.5 text-white transition-colors hover:bg-brand-700 disabled:opacity-40"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          </button>
        </div>
        <p className="text-[10px] text-gray-300">Enter to send · Shift+Enter for new line</p>
      </div>
    </div>
  );
}
