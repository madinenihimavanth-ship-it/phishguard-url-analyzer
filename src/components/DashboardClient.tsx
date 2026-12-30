"use client";

import { useCallback, useState } from "react";
import Header from "./Header";
import HistoryList from "./HistoryList";
import UrlAnalyzer from "./UrlAnalyzer";

interface DashboardClientProps {
  user: { name: string; email: string };
}

export default function DashboardClient({ user }: DashboardClientProps) {
  const [historyVersion, setHistoryVersion] = useState(0);
  const bumpHistory = useCallback(() => setHistoryVersion((v) => v + 1), []);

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

        <UrlAnalyzer onAnalyzed={bumpHistory} />
        <HistoryList version={historyVersion} />
      </main>
    </div>
  );
}
