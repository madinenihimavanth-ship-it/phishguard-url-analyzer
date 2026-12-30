"use client";

import { useState } from "react";
import type { ScanRecord } from "@/lib/types";
import RiskBadge from "./RiskBadge";

interface HistoryListProps {
  scans: ScanRecord[];
  loading: boolean;
  error: string | null;
  onDelete: (id: string) => void | Promise<void>;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function HistoryList({ scans, loading, error, onDelete }: HistoryListProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleDelete(id: string) {
    setDeletingId(id);
    try {
      await onDelete(id);
      if (expandedId === id) setExpandedId(null);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-semibold text-gray-900">Analysis history</h2>
        <span className="text-xs text-gray-500">
          {scans.length} {scans.length === 1 ? "scan" : "scans"}
        </span>
      </div>

      {loading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl border border-gray-100 bg-gray-50" />
          ))}
        </div>
      ) : scans.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-200 px-4 py-10 text-center">
          <p className="text-sm font-medium text-gray-700">No scans yet</p>
          <p className="mt-1 text-sm text-gray-500">
            Paste a suspicious link above and press Analyze — your results will appear here.
          </p>
          {error && <p className="mt-2 text-xs text-amber-600">{error}</p>}
        </div>
      ) : (
        <>
          {error && (
            <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
              Showing history saved in this browser ({error}).
            </p>
          )}
          <ul className="space-y-2">
            {scans.map((scan) => {
              const open = expandedId === scan.id;
              return (
                <li
                  key={scan.id}
                  className="rounded-xl border border-gray-200 bg-white shadow-sm transition hover:border-gray-300"
                >
                  <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-mono text-sm text-gray-900" title={scan.normalizedUrl}>
                        {scan.normalizedUrl}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-gray-500">
                        <RiskBadge level={scan.level} />
                        <span className="font-semibold text-gray-700">Score {scan.score}/100</span>
                        <span aria-hidden="true">·</span>
                        <time dateTime={scan.createdAt}>{formatTime(scan.createdAt)}</time>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedId(open ? null : scan.id)}
                        aria-expanded={open}
                        className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 transition hover:bg-gray-50"
                      >
                        {open ? "Hide details" : "View details"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(scan.id)}
                        disabled={deletingId === scan.id}
                        className="rounded-lg border border-red-100 px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-60"
                      >
                        {deletingId === scan.id ? "Deleting…" : "Delete"}
                      </button>
                    </div>
                  </div>

                  {open && (
                    <div className="border-t border-gray-100 px-4 py-4">
                      <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                        Detected patterns ({scan.flags.length})
                      </p>
                      {scan.flags.length === 0 ? (
                        <p className="mt-1.5 text-sm text-emerald-700">No suspicious patterns detected.</p>
                      ) : (
                        <ul className="mt-2 space-y-1.5">
                          {scan.flags.map((f) => (
                            <li key={f.id} className="text-sm text-gray-700">
                              <span className="font-medium text-gray-900">{f.label}</span>
                              <span className="text-gray-500"> (+{f.weight})</span> — {f.detail}
                            </li>
                          ))}
                        </ul>
                      )}
                      <p className="mt-4 text-xs font-medium uppercase tracking-wide text-gray-500">
                        Recommendations
                      </p>
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-700">
                        {scan.recommendations.map((rec, i) => (
                          <li key={i}>{rec}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
