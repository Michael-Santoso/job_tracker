"use client";

import { useState } from "react";
import { updateDraft, regenerateCoverLetter } from "@/lib/api";
import type { AiDraft } from "@/types";

interface Props {
  draft: AiDraft;
  jobId: string;
  onSave?: (updated: AiDraft) => void;
}

export default function CoverLetterEditor({ draft, jobId, onSave }: Props) {
  const [content, setContent] = useState(draft.content);
  const [saving, setSaving] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [copied, setCopied] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      const updated = await updateDraft(draft.id, content);
      onSave?.(updated);
    } finally {
      setSaving(false);
    }
  }

  async function handleRegenerate() {
    if (!confirm("Regenerate the cover letter? The current version will be replaced.")) return;
    setRegenerating(true);
    try {
      const updated = await regenerateCoverLetter(jobId);
      setContent(updated.content);
      onSave?.(updated);
    } catch (e: unknown) {
      alert(e instanceof Error ? e.message : "Regeneration failed");
    } finally {
      setRegenerating(false);
    }
  }

  async function handleCopy() {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-gray-900">Cover Letter</h3>
        <div className="flex gap-2">
          <button
            onClick={handleRegenerate}
            disabled={regenerating || saving}
            className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/>
              <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/>
            </svg>
            {regenerating ? "Regenerating…" : "Regenerate"}
          </button>
          <button onClick={handleCopy} className="btn-secondary text-xs px-3 py-1.5">
            {copied ? "Copied!" : "Copy"}
          </button>
          <button onClick={handleSave} disabled={saving} className="btn-primary text-xs px-3 py-1.5">
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
      <textarea
        value={content}
        onChange={(e) => setContent(e.target.value)}
        rows={18}
        className="w-full rounded-lg border border-gray-300 p-3 text-sm font-mono leading-relaxed outline-none focus:border-brand-500 focus:ring-1 focus:ring-brand-500 resize-y"
      />
      <p className="text-xs text-gray-400">
        Last updated {new Date(draft.updated_at).toLocaleString()}
      </p>
    </div>
  );
}
