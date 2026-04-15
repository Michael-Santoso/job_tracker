"use client";

import { useState } from "react";
import { patchJob, type PatchJobBody } from "@/lib/api";
import type { JobApplication } from "@/types";
import { KANBAN_COLUMNS } from "@/types";

interface Props {
  job: JobApplication;
  onClose: () => void;
  onSaved: () => void;
}

export default function EditJobModal({ job, onClose, onSaved }: Props) {
  const [form, setForm] = useState({
    title: job.title ?? "",
    company: job.company ?? "",
    location: job.location ?? "",
    job_url: job.job_url ?? "",
    salary_min: job.salary_min?.toString() ?? "",
    salary_max: job.salary_max?.toString() ?? "",
    salary_currency: job.salary_currency ?? "USD",
    deadline: job.deadline ? job.deadline.slice(0, 10) : "",
    status: job.status,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set(field: string, value: string) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const body: PatchJobBody = {
        title: form.title || undefined,
        company: form.company || undefined,
        location: form.location || undefined,
        job_url: form.job_url || undefined,
        salary_min: form.salary_min ? parseInt(form.salary_min) : null,
        salary_max: form.salary_max ? parseInt(form.salary_max) : null,
        salary_currency: form.salary_currency || undefined,
        deadline: form.deadline ? new Date(form.deadline).toISOString() : null,
        status: form.status,
      };
      await patchJob(job.id, body);
      onSaved();
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-lg rounded-xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h2 className="text-lg font-semibold text-gray-900">Edit Job</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
        </div>

        <div className="space-y-4 px-6 py-5">
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="label">Job Title</label>
              <input className="input" value={form.title} onChange={(e) => set("title", e.target.value)} />
            </div>
            <div className="col-span-2">
              <label className="label">Company</label>
              <input className="input" value={form.company} onChange={(e) => set("company", e.target.value)} />
            </div>
            <div className="col-span-2">
              <label className="label">Location</label>
              <input className="input" value={form.location} onChange={(e) => set("location", e.target.value)} />
            </div>
            <div className="col-span-2">
              <label className="label">Job URL</label>
              <input className="input" type="url" value={form.job_url} onChange={(e) => set("job_url", e.target.value)} />
            </div>
            <div>
              <label className="label">Salary Min</label>
              <input className="input" type="number" value={form.salary_min} onChange={(e) => set("salary_min", e.target.value)} />
            </div>
            <div>
              <label className="label">Salary Max</label>
              <input className="input" type="number" value={form.salary_max} onChange={(e) => set("salary_max", e.target.value)} />
            </div>
            <div>
              <label className="label">Currency</label>
              <input className="input" value={form.salary_currency} onChange={(e) => set("salary_currency", e.target.value)} maxLength={3} />
            </div>
            <div>
              <label className="label">Deadline</label>
              <input className="input" type="date" value={form.deadline} onChange={(e) => set("deadline", e.target.value)} />
            </div>
            <div className="col-span-2">
              <label className="label">Status</label>
              <select className="input" value={form.status} onChange={(e) => set("status", e.target.value)}>
                {KANBAN_COLUMNS.map((col) => (
                  <option key={col.id} value={col.id}>{col.label}</option>
                ))}
              </select>
            </div>
          </div>

          {error && <p className="text-sm text-red-500">{error}</p>}
        </div>

        <div className="flex justify-end gap-3 border-t border-gray-100 px-6 py-4">
          <button onClick={onClose} className="btn-secondary">Cancel</button>
          <button onClick={handleSave} disabled={saving} className="btn-primary">
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
