"use client";

import { useState, type FormEvent } from "react";
import { levelColors, type AnalysisFlag, type RiskLevel } from "@/lib/analyzer";
import type { ScanRecord } from "@/lib/types";
import RiskBadge from "./RiskBadge";

interface AnalyzeResponse {
  id: string | null;
  userId?: string;
  url?: string;
  normalizedUrl: string;
  score: number;
  level: RiskLevel;
  flags: AnalysisFlag[];
  recommendations: string[];
  createdAt: string;
}

interface UrlAnalyzerProps {
  onAnalyzed: (record: ScanRecord | null) => void;
}

export default function UrlAnalyzer({ onAnalyzed }: UrlAnalyzerProps) {
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzeResponse | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      if (res.status === 401) {
        window.location.assign("/login");
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        setResult(null);
        setError(data.error ?? "Analysis failed. Please try again.");
        return;
      }
      const response = data as AnalyzeResponse;
      setResult(response);
      onAnalyzed({
        id: response.id ?? `local-${Date.now()}`,
        userId: response.userId,
        url: response.url ?? url.trim(),
        normalizedUrl: response.normalizedUrl,
        score: response.score,
        level: response.level,
        flags: response.flags,
        recommendations: response.recommendations,
        createdAt: response.createdAt,
      });
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  const colors = result ? levelColors(result.level) : null;

  return (
    <section className="space-y-4">
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5"
      >
        <label htmlFor="url-input" className="mb-2 block text-sm font-medium text-gray-700">
          Enter a URL to analyze
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="url-input"
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com/login"
            className="w-full flex-1 rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm text-gray-900 placeholder-gray-400 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {loading && (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
            )}
            {loading ? "Analyzing…" : "Analyze"}
          </button>
        </div>
        {error && (
          <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
      </form>

      {result && colors && (
        <article className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                Normalized URL
              </p>
              <p className="mt-1 break-all font-mono text-sm text-gray-900">
                {result.normalizedUrl}
              </p>
            </div>
            <RiskBadge level={result.level} />
          </div>

          <div className="mt-5">
            <div className="flex items-end justify-between">
              <p className="text-sm font-medium text-gray-700">Risk score</p>
              <p className="text-2xl font-bold leading-none text-gray-900">
                {result.score}
                <span className="text-sm font-medium text-gray-400"> / 100</span>
              </p>
            </div>
            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-gray-100">
              <div
                className={`h-full rounded-full transition-all duration-500 ${colors.bar}`}
                style={{ width: `${Math.max(result.score, 2)}%` }}
              />
            </div>
          </div>

          <div className="mt-6">
            <h3 className="text-sm font-semibold text-gray-900">
              Detected patterns ({result.flags.length})
            </h3>
            {result.flags.length === 0 ? (
              <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                No suspicious patterns were detected in this URL.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {result.flags.map((f) => (
                  <li
                    key={f.id}
                    className="flex items-start gap-3 rounded-xl border border-gray-100 bg-gray-50/60 px-3 py-2.5"
                  >
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-100 text-xs font-bold text-amber-700">
                      !
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-gray-900">
                        {f.label}
                        <span className="ml-2 rounded bg-white px-1.5 py-0.5 text-[11px] font-semibold text-gray-500 ring-1 ring-gray-200">
                          +{f.weight}
                        </span>
                      </p>
                      <p className="mt-0.5 text-sm text-gray-600">{f.detail}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-6">
            <h3 className="text-sm font-semibold text-gray-900">Recommendations</h3>
            <ul className="mt-2 space-y-2">
              {result.recommendations.map((rec, i) => (
                <li key={i} className="flex items-start gap-2.5 text-sm text-gray-700">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-blue-600">
                    ✓
                  </span>
                  <span>{rec}</span>
                </li>
              ))}
            </ul>
          </div>
        </article>
      )}
    </section>
  );
}
