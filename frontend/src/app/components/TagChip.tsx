"use client";

import { Tag } from "@/app/lib/api";

interface TagChipProps {
  label: string;
  onRemove?: () => void;
}

export default function TagChip({ label, onRemove }: TagChipProps) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-tertiary-container rounded-full">
      <span className="text-[11px] font-semibold text-on-tertiary-container">
        {label}
      </span>
      {onRemove && (
        <button
          onClick={onRemove}
          className="text-on-tertiary-container hover:text-error ml-0.5"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            className="w-3 h-3"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M6 18L18 6M6 6l12 12"
            />
          </svg>
        </button>
      )}
    </span>
  );
}