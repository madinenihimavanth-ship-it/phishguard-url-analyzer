/**
 * Client-side scan history persistence (localStorage), keyed per user email.
 *
 * On Vercel without a database, serverless instances do not share a
 * filesystem, so the backend may not remember earlier scans. The dashboard
 * keeps a per-user copy in localStorage and merges it with whatever the API
 * returns, so history never disappears across cold starts.
 */

import type { ScanRecord } from "./types";

const KEY_PREFIX = "phishguard:history:";
const MAX_ITEMS = 100;

function keyFor(email: string): string {
  return KEY_PREFIX + email.trim().toLowerCase();
}

function isScanRecord(value: unknown): value is ScanRecord {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<ScanRecord>;
  return (
    typeof s.id === "string" &&
    typeof s.normalizedUrl === "string" &&
    typeof s.score === "number" &&
    typeof s.level === "string" &&
    typeof s.createdAt === "string" &&
    Array.isArray(s.flags) &&
    Array.isArray(s.recommendations)
  );
}

export function loadLocalHistory(email: string): ScanRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(keyFor(email));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isScanRecord);
  } catch {
    return [];
  }
}

export function saveLocalHistory(email: string, scans: ScanRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(keyFor(email), JSON.stringify(scans.slice(0, MAX_ITEMS)));
  } catch {
    // Storage full or disabled (private mode): history still lives in memory.
  }
}

/** Merge scan lists, de-duplicating by id and sorting newest first. */
export function mergeScans(primary: ScanRecord[], secondary: ScanRecord[]): ScanRecord[] {
  const byId = new Map<string, ScanRecord>();
  for (const scan of [...primary, ...secondary]) {
    if (scan && typeof scan.id === "string" && !byId.has(scan.id)) {
      byId.set(scan.id, scan);
    }
  }
  return [...byId.values()].sort((a, b) =>
    a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0,
  );
}
