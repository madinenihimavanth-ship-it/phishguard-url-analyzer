"use client";

import { useCallback, useEffect, useState } from "react";
import {
  loadLocalHistory,
  mergeScans,
  saveLocalHistory,
} from "@/lib/history-client";
import type { ScanRecord } from "@/lib/types";
import Header from "./Header";
import HistoryList from "./HistoryList";
import UrlAnalyzer from "./UrlAnalyzer";

interface DashboardClientProps {
  user: { name: string; email: string };
}

export default function DashboardClient({ user }: DashboardClientProps) {
  const [scans, setScans] = useState<ScanRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // On mount: show the browser-local history instantly, then merge in whatever
  // the backend API returns (PostgreSQL, or the current serverless instance).
  useEffect(() => {
    let cancelled = false;
    const local = loadLocalHistory(user.email);
    setScans(local);
    setLoading(local.length === 0);

    (async () => {
      try {
        const res = await fetch("/api/history", { cache: "no-store" });
        if (res.status === 401) {
          window.location.assign("/login");
          return;
        }
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Failed to load history");
        if (cancelled) return;
        setScans((prev) => {
          const merged = mergeScans(prev, (data.scans ?? []) as ScanRecord[]);
          saveLocalHistory(user.email, merged);
          return merged;
        });
        setError(null);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Failed to load history");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user.email]);

  // New scan: the API returns the full record, so update state + localStorage
  // immediately — history is correct even if the serverless backend forgets.
  const handleAnalyzed = useCallback(
    (record: ScanRecord | null) => {
      if (!record) return;
      setScans((prev) => {
        const next = mergeScans([record], prev);
        saveLocalHistory(user.email, next);
        return next;
      });
    },
    [user.email],
  );

  // Delete: remove locally right away, then ask the backend to delete its copy.
  const handleDelete = useCallback(
    async (id: string) => {
      setScans((prev) => {
        const next = prev.filter((s) => s.id !== id);
        saveLocalHistory(user.email, next);
        return next;
      });
      try {
        await fetch(`/api/history/${encodeURIComponent(id)}`, { method: "DELETE" });
      } catch {
        // Local removal already succeeded; the backend copy is best-effort.
      }
    },
    [user.email],
  );

  return (
    <div className="min-h-screen bg-white">
      <Header user={user} />
      <main className="mx-auto w-full max-w-3xl space-y-8 px-4 pb-16 pt-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">
            Phishing URL Risk Analyzer
          </h1>
          <p className="mt-1 text-sm text-gray-600">
            Paste any link to get an instant, explainable risk score based on{" "}
            <span className="font-medium text-gray-800">12 heuristic checks</span> — no link is
            ever opened.
          </p>
        </div>

        <UrlAnalyzer onAnalyzed={handleAnalyzed} />
        <HistoryList
          scans={scans}
          loading={loading}
          error={error}
          onDelete={handleDelete}
        />
      </main>
    </div>
  );
}
