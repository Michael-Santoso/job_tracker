"use client";

import { useState, useRef, useEffect } from "react";
import useSWR, { mutate } from "swr";
import {
  fetchNotifications,
  fetchUnreadCount,
  markNotificationRead,
  markAllNotificationsRead,
  type AppNotification,
} from "@/lib/api";

const TYPE_ICON: Record<string, string> = {
  interview_scheduled: "📅",
  interview_request: "📨",
  assessment: "📝",
  offer: "🎉",
  applied: "✅",
};

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const { data: count = 0, mutate: mutateCount } = useSWR(
    "notifications-count",
    fetchUnreadCount,
    { refreshInterval: 30000 }
  );

  const { data: notifications = [], mutate: mutateList } = useSWR<AppNotification[]>(
    open ? "notifications-list" : null,
    fetchNotifications
  );

  // Close dropdown on outside click
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  async function handleOpen() {
    setOpen((v) => !v);
  }

  async function handleRead(id: string) {
    await markNotificationRead(id);
    mutateList();
    mutateCount();
    mutate("notifications-count");
  }

  async function handleReadAll() {
    await markAllNotificationsRead();
    mutateList();
    mutateCount();
    mutate("notifications-count");
  }

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={handleOpen}
        className="relative flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900"
        aria-label="Notifications"
      >
        {/* Bell icon */}
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {count > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full z-40 mt-1.5 w-80 rounded-xl border border-gray-200 bg-white shadow-lg">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-gray-100 px-4 py-2.5">
              <span className="text-sm font-semibold text-gray-900">Notifications</span>
              {count > 0 && (
                <button
                  onClick={handleReadAll}
                  className="text-xs text-brand-600 hover:text-brand-800 transition-colors"
                >
                  Mark all read
                </button>
              )}
            </div>

            {/* List */}
            <div className="max-h-96 overflow-y-auto">
              {notifications.length === 0 ? (
                <div className="px-4 py-8 text-center text-sm text-gray-400">
                  No notifications yet
                </div>
              ) : (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    onClick={() => !n.read && handleRead(n.id)}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-gray-50 ${
                      !n.read ? "bg-red-50" : ""
                    }`}
                  >
                    {/* Unread dot */}
                    <span className="mt-1 flex-shrink-0">
                      {!n.read ? (
                        <span className="block h-2 w-2 rounded-full bg-red-500" />
                      ) : (
                        <span className="block h-2 w-2 rounded-full bg-transparent" />
                      )}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm">{TYPE_ICON[n.type] ?? "🔔"}</span>
                        <span className={`text-sm ${!n.read ? "font-semibold text-gray-900" : "font-medium text-gray-700"}`}>
                          {n.title}
                        </span>
                      </div>
                      {n.body && (
                        <p className="mt-0.5 truncate text-xs text-gray-500">{n.body}</p>
                      )}
                      <p className="mt-0.5 text-[10px] text-gray-400">{timeAgo(n.created_at)}</p>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
