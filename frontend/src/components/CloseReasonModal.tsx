"use client";

interface Props {
  jobTitle: string;
  company: string;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}

export const CLOSE_REASONS = [
  { value: "rejected",      label: "Rejected by company" },
  { value: "ghosted",       label: "No response / Ghosted" },
  { value: "withdrew",      label: "Withdrew my application" },
  { value: "declined_offer", label: "Declined their offer" },
  { value: "other",         label: "Other" },
];

export function closeReasonLabel(value: string): string {
  return CLOSE_REASONS.find((r) => r.value === value)?.label ?? value;
}

export default function CloseReasonModal({ jobTitle, company, onConfirm, onCancel }: Props) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onCancel} />

      <div className="relative z-10 mx-4 w-full max-w-sm rounded-2xl bg-white shadow-2xl">
        <div className="border-b border-gray-100 px-5 py-4">
          <h2 className="text-sm font-bold text-gray-900">Why are you closing this?</h2>
          <p className="mt-0.5 truncate text-xs text-gray-400">
            {jobTitle} · {company}
          </p>
        </div>

        <div className="p-3">
          {CLOSE_REASONS.map((r) => (
            <button
              key={r.value}
              onClick={() => onConfirm(r.value)}
              className="flex w-full items-center rounded-xl px-4 py-3 text-left text-sm text-gray-700 transition-colors hover:bg-gray-50 hover:text-gray-900"
            >
              {r.label}
            </button>
          ))}
        </div>

        <div className="border-t border-gray-100 px-5 py-3">
          <button
            onClick={onCancel}
            className="w-full rounded-lg py-1.5 text-xs text-gray-400 hover:text-gray-600"
          >
            Cancel — keep current status
          </button>
        </div>
      </div>
    </div>
  );
}
