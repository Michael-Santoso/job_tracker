"use client";

import { useRouter } from "next/navigation";
import type { JobApplication } from "@/types";
import { closeReasonLabel } from "./CloseReasonModal";

interface Props {
  job: JobApplication;
}

export default function JobCard({ job }: Props) {
  const router = useRouter();

  const salary =
    job.salary_min && job.salary_max
      ? `$${(job.salary_min / 1000).toFixed(0)}k–$${(job.salary_max / 1000).toFixed(0)}k`
      : job.salary_min
      ? `$${(job.salary_min / 1000).toFixed(0)}k+`
      : null;

  // Company initial for the avatar badge
  const initial = job.company?.charAt(0)?.toUpperCase() ?? "?";

  return (
    <div
      onClick={() => router.push(`/jobs/${job.id}`)}
      className="card group cursor-pointer p-3.5 transition-shadow hover:shadow-md"
    >
      {/* Company row */}
      <div className="flex items-center gap-2">
        <div className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md bg-brand-50 text-xs font-bold text-brand-700 ring-1 ring-brand-100">
          {initial}
        </div>
        <p className="truncate text-xs font-medium text-brand-600">{job.company}</p>
      </div>

      {/* Job title */}
      <h3 className="mt-2 font-semibold leading-snug text-gray-900 line-clamp-2">
        {job.title}
      </h3>

      {/* Location */}
      {job.location && (
        <div className="mt-1.5 flex items-center gap-1">
          <svg
            className="h-3 w-3 flex-shrink-0 text-gray-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M17.657 16.657L13.414 20.9a2 2 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
            />
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"
            />
          </svg>
          <p className="truncate text-xs text-gray-500">{job.location}</p>
        </div>
      )}

      {/* Salary */}
      {salary && (
        <p className="mt-1.5 text-xs font-medium text-green-700">{salary}</p>
      )}

      {/* Close reason badge */}
      {job.close_reason && (
        <p className="mt-1.5 truncate rounded-md bg-gray-100 px-1.5 py-0.5 text-xs text-gray-500">
          {closeReasonLabel(job.close_reason)}
        </p>
      )}

      {/* Footer row */}
      <div className="mt-2.5 flex items-center justify-between">
        <p className="text-xs text-gray-400">
          {new Date(job.created_at).toLocaleDateString()}
        </p>
        {job.deadline && (
          <p className="rounded-md bg-red-50 px-1.5 py-0.5 text-xs font-medium text-red-500">
            Due {new Date(job.deadline).toLocaleDateString()}
          </p>
        )}
      </div>
    </div>
  );
}
