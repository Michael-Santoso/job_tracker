"use client";

import { useEffect, useRef, useState, useCallback, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Navbar from "@/components/Navbar";
import {
  createConversation,
  listConversations,
  deleteConversation,
  getConversationMessages,
  sendChatMessage,
  type ChatAction,
  type ChatMessageItem,
  type ConversationItem,
} from "@/lib/api";

// ── Suggested prompts ──────────────────────────────────────────────────────

const SUGGESTED_PROMPTS = [
  "What should I work on today?",
  "Sync my Gmail and update my applications",
  "Show me all my interview-stage applications",
  "Which applications have I not touched in a week?",
  "Generate a cover letter for my latest saved job",
];

// ── Status badge colours ───────────────────────────────────────────────────

const STATUS_COLOURS: Record<string, string> = {
  saved: "bg-gray-100 text-gray-700",
  applied: "bg-blue-100 text-blue-700",
  interview: "bg-yellow-100 text-yellow-800",
  offer: "bg-green-100 text-green-700",
  closed: "bg-red-100 text-red-600",
};

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${STATUS_COLOURS[status] ?? "bg-gray-100 text-gray-600"}`}>
      {status}
    </span>
  );
}

// ── Action cards ───────────────────────────────────────────────────────────

function ActionCard({ action }: { action: ChatAction }) {
  if (action.type === "status_updated") {
    return (
      <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm">
        <svg className="shrink-0 text-brand-600" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="9 11 12 14 22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
        </svg>
        <span className="font-medium text-gray-800">{action.company}</span>
        <span className="text-gray-300">·</span>
        <StatusBadge status={action.old_status ?? ""} />
        <svg className="text-gray-400" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6"/></svg>
        <StatusBadge status={action.new_status ?? ""} />
        {action.source === "email" && action.email_subject && (
          <span className="ml-1 truncate max-w-[180px] text-xs text-gray-400">via "{action.email_subject}"</span>
        )}
      </div>
    );
  }

  if (action.type === "calendar_event_created") {
    const date = action.scheduled_at
      ? new Date(action.scheduled_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
      : "";
    return (
      <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm">
        <svg className="shrink-0 text-brand-600" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
        </svg>
        <span className="text-gray-700">{action.title}</span>
        {date && <span className="text-gray-400">· {date}</span>}
      </div>
    );
  }

  if (action.type === "cover_letter_generated") {
    return (
      <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm">
        <svg className="shrink-0 text-brand-600" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>
        </svg>
        <span className="text-gray-700">Cover letter generated for <span className="font-medium">{action.title}</span> at {action.company}</span>
      </div>
    );
  }

  return null;
}

// ── Message bubble ─────────────────────────────────────────────────────────

function MessageBubble({ msg }: { msg: ChatMessageItem }) {
  const isUser = msg.role === "user";
  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[75%] flex flex-col ${isUser ? "items-end" : "items-start"}`}>
        {!isUser && (
          <div className="mb-1 flex items-center gap-1.5">
            <div className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-600">
              <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3"/><path d="M12 1v4M12 19v4M4.22 4.22l2.83 2.83M16.95 16.95l2.83 2.83M1 12h4M19 12h4M4.22 19.78l2.83-2.83M16.95 7.05l2.83-2.83"/>
              </svg>
            </div>
            <span className="text-xs font-medium text-gray-400">ApplyPilot</span>
          </div>
        )}
        <div className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
          isUser
            ? "bg-brand-600 text-white rounded-br-sm"
            : "bg-white border border-gray-200 text-gray-800 rounded-bl-sm shadow-sm"
        }`}>
          {msg.content}
        </div>
        {!isUser && msg.actions && msg.actions.length > 0 && (
          <div className="mt-1 w-full">
            {msg.actions.map((action, i) => <ActionCard key={i} action={action} />)}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Conversation sidebar ───────────────────────────────────────────────────

function ConversationSidebar({
  conversations,
  activeId,
  onSelect,
  onNew,
  onDelete,
}: {
  conversations: ConversationItem[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
}) {
  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-gray-200 bg-gray-50">
      <div className="p-3">
        <button
          onClick={onNew}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 shadow-sm transition-colors hover:border-brand-300 hover:text-brand-700"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
          </svg>
          New Chat
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5">
        {conversations.length === 0 && (
          <p className="px-2 py-4 text-center text-xs text-gray-400">No conversations yet</p>
        )}
        {conversations.map((conv) => (
          <div
            key={conv.id}
            className={`group relative flex cursor-pointer rounded-lg px-3 py-2.5 transition-colors ${
              conv.id === activeId ? "bg-white shadow-sm border border-gray-200" : "hover:bg-white"
            }`}
            onClick={() => onSelect(conv.id)}
          >
            <div className="min-w-0 flex-1 pr-5">
              <p className={`truncate text-sm ${conv.id === activeId ? "font-medium text-gray-900" : "text-gray-700"}`}>
                {conv.title}
              </p>
              {conv.last_message && (
                <p className="mt-0.5 truncate text-xs text-gray-400">{conv.last_message}</p>
              )}
            </div>
            <button
              onClick={(e) => { e.stopPropagation(); onDelete(conv.id); }}
              className="absolute right-2 top-2.5 hidden rounded p-0.5 text-gray-300 hover:bg-gray-100 hover:text-gray-500 group-hover:block"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
              </svg>
            </button>
          </div>
        ))}
      </div>
    </aside>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────

function AssistantInner() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [initialised, setInitialised] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Load conversation list on mount
  useEffect(() => {
    listConversations().then((convs) => {
      setConversations(convs);
      // Use ?conversation= param if provided (from kanban widget link)
      const paramId = searchParams.get("conversation");
      if (paramId && convs.find((c) => c.id === paramId)) {
        setActiveId(paramId);
      } else if (convs.length > 0) {
        setActiveId(convs[0].id);
      }
      setInitialised(true);
    }).catch(() => setInitialised(true));
  }, []);

  // Load messages when active conversation changes
  useEffect(() => {
    if (!activeId) { setMessages([]); return; }
    getConversationMessages(activeId).then(setMessages).catch(() => setMessages([]));
  }, [activeId]);

  // Scroll to bottom when messages update
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleNewChat = useCallback(async () => {
    const conv = await createConversation();
    setConversations((prev) => [conv, ...prev]);
    setActiveId(conv.id);
    setMessages([]);
    // Update URL without navigation
    router.replace(`/assistant?conversation=${conv.id}`);
  }, [router]);

  const handleSelectConversation = useCallback((id: string) => {
    setActiveId(id);
    router.replace(`/assistant?conversation=${id}`);
  }, [router]);

  const handleDeleteConversation = useCallback(async (id: string) => {
    await deleteConversation(id);
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeId === id) {
      const remaining = conversations.filter((c) => c.id !== id);
      if (remaining.length > 0) {
        setActiveId(remaining[0].id);
      } else {
        setActiveId(null);
        setMessages([]);
      }
    }
  }, [activeId, conversations]);

  async function handleSend(text?: string) {
    const msg = (text ?? input).trim();
    if (!msg || loading) return;

    // Create a conversation automatically if none exists
    let convId = activeId;
    if (!convId) {
      const conv = await createConversation();
      setConversations((prev) => [conv, ...prev]);
      setActiveId(conv.id);
      convId = conv.id;
    }

    setInput("");

    const tempUser: ChatMessageItem = {
      id: crypto.randomUUID(),
      role: "user",
      content: msg,
      actions: null,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUser]);
    setLoading(true);

    try {
      const result = await sendChatMessage(convId, msg);
      const assistantMsg: ChatMessageItem = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: result.reply,
        actions: result.actions,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);

      // Refresh sidebar to update title + last_message preview
      listConversations().then(setConversations).catch(() => {});
    } catch {
      setMessages((prev) => [
        ...prev,
        { id: crypto.randomUUID(), role: "assistant", content: "Sorry, something went wrong. Please try again.", actions: null, created_at: new Date().toISOString() },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  const isEmpty = messages.length === 0;

  return (
    <div className="flex h-screen flex-col bg-gray-50 overflow-hidden">
      <Navbar />

      <div className="flex flex-1 overflow-hidden">
        {/* Conversation sidebar */}
        <ConversationSidebar
          conversations={conversations}
          activeId={activeId}
          onSelect={handleSelectConversation}
          onNew={handleNewChat}
          onDelete={handleDeleteConversation}
        />

        {/* Chat pane */}
        <div className="flex flex-1 flex-col overflow-hidden bg-white">

          {/* Thread */}
          <div className="flex-1 overflow-y-auto px-6 py-6 space-y-4">
            {isEmpty ? (
              <div className="flex h-full flex-col items-center justify-center gap-6 text-center py-16">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-600 shadow-md">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="3"/><path d="M12 1v4M12 19v4M4.22 4.22l2.83 2.83M16.95 16.95l2.83 2.83M1 12h4M19 12h4M4.22 19.78l2.83-2.83M16.95 7.05l2.83-2.83"/>
                  </svg>
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-gray-900">ApplyPilot Assistant</h2>
                  <p className="mt-1 max-w-sm text-sm text-gray-500">
                    Your AI-powered job search assistant. Ask me anything or tell me what happened in your search.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 max-w-lg">
                  {SUGGESTED_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      onClick={() => handleSend(prompt)}
                      className="rounded-full border border-gray-200 bg-gray-50 px-4 py-2 text-sm text-gray-700 transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => <MessageBubble key={msg.id} msg={msg} />)
            )}

            {loading && (
              <div className="flex justify-start">
                <div className="flex items-center gap-2 rounded-2xl rounded-bl-sm border border-gray-200 bg-white px-4 py-3 shadow-sm">
                  <div className="flex gap-1">
                    <span className="h-2 w-2 rounded-full bg-gray-300 animate-bounce" style={{ animationDelay: "0ms" }} />
                    <span className="h-2 w-2 rounded-full bg-gray-300 animate-bounce" style={{ animationDelay: "150ms" }} />
                    <span className="h-2 w-2 rounded-full bg-gray-300 animate-bounce" style={{ animationDelay: "300ms" }} />
                  </div>
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <div className="border-t border-gray-100 px-4 py-3">
            <div className="flex items-end gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 focus-within:border-brand-400 focus-within:ring-2 focus-within:ring-brand-100 transition-all">
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask anything about your job search…"
                disabled={loading}
                className="flex-1 resize-none bg-transparent text-sm text-gray-800 placeholder-gray-400 outline-none"
                style={{ maxHeight: "120px" }}
              />
              <button
                onClick={() => handleSend()}
                disabled={!input.trim() || loading}
                className="mb-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white transition-colors hover:bg-brand-700 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>
                </svg>
              </button>
            </div>
            <p className="mt-1.5 text-center text-xs text-gray-400">
              Enter to send · Shift+Enter for new line · ApplyPilot never sends emails on your behalf
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AssistantPage() {
  return (
    <Suspense>
      <AssistantInner />
    </Suspense>
  );
}
