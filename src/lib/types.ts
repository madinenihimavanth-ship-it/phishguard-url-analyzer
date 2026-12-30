import type { AnalysisFlag, RiskLevel } from "./analyzer";

/** A scan record as returned by the API (JSON-serializable). */
export interface ScanRecord {
  id: string;
  userId?: string;
  url: string;
  normalizedUrl: string;
  score: number;
  level: RiskLevel;
  flags: AnalysisFlag[];
  recommendations: string[];
  createdAt: string;
}

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  createdAt?: string;
}
