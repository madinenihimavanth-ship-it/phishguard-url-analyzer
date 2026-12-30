/**
 * Persistent storage for PhishGuard.
 *
 * Two backends, chosen automatically:
 *  - PostgreSQL (Supabase, Neon, RDS, ...) when DATABASE_URL or POSTGRES_URL
 *    is set in the environment. The schema is created on first use.
 *  - A local JSON file store otherwise (./.data/phishguard-store.json locally,
 *    /tmp/phishguard on Vercel), so the app never crashes when no database is
 *    configured.
 */

import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { AnalysisFlag, RiskLevel } from "./analyzer";
import type { SafeUser } from "./types";

export interface StoredUser extends SafeUser {
  passwordHash: string;
}

export interface StoredScan {
  id: string;
  userId: string;
  url: string;
  normalizedUrl: string;
  score: number;
  level: RiskLevel;
  flags: AnalysisFlag[];
  recommendations: string[];
  createdAt: string;
}

interface SessionRecord {
  token: string;
  userId: string;
  expiresAt: number; // epoch ms (JSON store)
}

// ─── Backend selection ─────────────────────────────────────────────────────

const pgConnectionString =
  process.env.DATABASE_URL || process.env.POSTGRES_URL || "";

export function isPostgres(): boolean {
  return pgConnectionString.length > 0;
}

// ─── PostgreSQL backend ────────────────────────────────────────────────────

type Pool = import("pg").Pool;

let pool: Pool | null = null;
let schemaReady: Promise<void> | null = null;

async function getPool(): Promise<Pool> {
  if (!pool) {
    const { Pool: PgPool } = await import("pg");
    const needsSsl = /supabase|neon|render|amazonaws|azure|sslmode=require/i.test(
      pgConnectionString,
    );
    pool = new PgPool({
      connectionString: pgConnectionString,
      max: 5,
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    });
  }
  return pool;
}

function ensureSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      const p = await getPool();
      await p.query(`
        CREATE TABLE IF NOT EXISTS phishguard_users (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE TABLE IF NOT EXISTS phishguard_sessions (
          token TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES phishguard_users(id) ON DELETE CASCADE,
          expires_at TIMESTAMPTZ NOT NULL
        );
        CREATE TABLE IF NOT EXISTS phishguard_scans (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES phishguard_users(id) ON DELETE CASCADE,
          url TEXT NOT NULL,
          normalized_url TEXT NOT NULL,
          score INTEGER NOT NULL,
          level TEXT NOT NULL,
          flags JSONB NOT NULL DEFAULT '[]'::jsonb,
          recommendations JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_phishguard_scans_user
          ON phishguard_scans (user_id, created_at DESC);
      `);
    })().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  return schemaReady;
}

function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

// ─── JSON file backend ─────────────────────────────────────────────────────

interface JsonDatabase {
  users: StoredUser[];
  sessions: SessionRecord[];
  scans: StoredScan[];
}

function dataFile(): string {
  const dir =
    process.env.PHISHGUARD_DATA_DIR ||
    (process.env.VERCEL ? "/tmp/phishguard" : path.join(process.cwd(), ".data"));
  return path.join(dir, "phishguard-store.json");
}

const g = globalThis as unknown as { __phishguardJsonDb?: JsonDatabase };

function readJsonDb(): JsonDatabase {
  if (g.__phishguardJsonDb) return g.__phishguardJsonDb;
  try {
    const parsed = JSON.parse(fs.readFileSync(dataFile(), "utf8")) as Partial<JsonDatabase>;
    g.__phishguardJsonDb = {
      users: parsed.users ?? [],
      sessions: parsed.sessions ?? [],
      scans: parsed.scans ?? [],
    };
  } catch {
    g.__phishguardJsonDb = { users: [], sessions: [], scans: [] };
  }
  return g.__phishguardJsonDb;
}

function writeJsonDb(db: JsonDatabase): void {
  g.__phishguardJsonDb = db;
  try {
    fs.mkdirSync(path.dirname(dataFile()), { recursive: true });
    fs.writeFileSync(dataFile(), JSON.stringify(db, null, 2), "utf8");
  } catch {
    // Read-only filesystem (e.g. some serverless hosts): keep the in-memory copy.
  }
}

// ─── Public API ────────────────────────────────────────────────────────────

export async function createUser(
  email: string,
  name: string,
  passwordHash: string,
): Promise<StoredUser> {
  const normalizedEmail = email.toLowerCase().trim();
  const user: StoredUser = {
    id: randomUUID(),
    email: normalizedEmail,
    name: name.trim(),
    passwordHash,
    createdAt: new Date().toISOString(),
  };

  if (isPostgres()) {
    const p = await getPool();
    await ensureSchema();
    const existing = await p.query("SELECT id FROM phishguard_users WHERE email = $1", [
      normalizedEmail,
    ]);
    if (existing.rowCount && existing.rowCount > 0) {
      throw new Error("An account with this email already exists.");
    }
    await p.query(
      "INSERT INTO phishguard_users (id, email, name, password_hash, created_at) VALUES ($1, $2, $3, $4, $5)",
      [user.id, user.email, user.name, passwordHash, user.createdAt],
    );
  } else {
    const db = readJsonDb();
    if (db.users.some((u) => u.email === normalizedEmail)) {
      throw new Error("An account with this email already exists.");
    }
    db.users.push(user);
    writeJsonDb(db);
  }

  return user;
}

export async function findUserByEmail(email: string): Promise<StoredUser | null> {
  const normalizedEmail = email.toLowerCase().trim();

  if (isPostgres()) {
    const p = await getPool();
    await ensureSchema();
    const res = await p.query(
      "SELECT id, email, name, password_hash, created_at FROM phishguard_users WHERE email = $1",
      [normalizedEmail],
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      passwordHash: row.password_hash,
      createdAt: iso(row.created_at),
    };
  }

  const db = readJsonDb();
  return db.users.find((u) => u.email === normalizedEmail) ?? null;
}

export async function createSession(userId: string): Promise<string> {
  const token = randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "");
  const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;

  if (isPostgres()) {
    const p = await getPool();
    await ensureSchema();
    await p.query(
      "INSERT INTO phishguard_sessions (token, user_id, expires_at) VALUES ($1, $2, to_timestamp($3 / 1000.0))",
      [token, userId, expiresAt],
    );
  } else {
    const db = readJsonDb();
    db.sessions.push({ token, userId, expiresAt });
    writeJsonDb(db);
  }

  return token;
}

export async function getUserByToken(token: string): Promise<SafeUser | null> {
  if (!token) return null;

  if (isPostgres()) {
    const p = await getPool();
    await ensureSchema();
    const res = await p.query(
      `SELECT u.id, u.email, u.name, u.created_at
         FROM phishguard_sessions s
         JOIN phishguard_users u ON u.id = s.user_id
        WHERE s.token = $1 AND s.expires_at > now()`,
      [token],
    );
    const row = res.rows[0];
    if (!row) return null;
    return { id: row.id, email: row.email, name: row.name, createdAt: iso(row.created_at) };
  }

  const db = readJsonDb();
  const session = db.sessions.find((s) => s.token === token);
  if (!session || session.expiresAt <= Date.now()) return null;
  const user = db.users.find((u) => u.id === session.userId);
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    createdAt: user.createdAt,
  };
}

export async function deleteSession(token: string): Promise<void> {
  if (!token) return;

  if (isPostgres()) {
    const p = await getPool();
    await ensureSchema();
    await p.query("DELETE FROM phishguard_sessions WHERE token = $1", [token]);
  } else {
    const db = readJsonDb();
    db.sessions = db.sessions.filter((s) => s.token !== token);
    writeJsonDb(db);
  }
}

export async function saveScan(
  scan: Omit<StoredScan, "id" | "createdAt">,
): Promise<StoredScan> {
  const record: StoredScan = {
    ...scan,
    id: randomUUID(),
    createdAt: new Date().toISOString(),
  };

  if (isPostgres()) {
    const p = await getPool();
    await ensureSchema();
    await p.query(
      `INSERT INTO phishguard_scans
         (id, user_id, url, normalized_url, score, level, flags, recommendations, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)`,
      [
        record.id,
        record.userId,
        record.url,
        record.normalizedUrl,
        record.score,
        record.level,
        JSON.stringify(record.flags),
        JSON.stringify(record.recommendations),
        record.createdAt,
      ],
    );
  } else {
    const db = readJsonDb();
    db.scans.push(record);
    writeJsonDb(db);
  }

  return record;
}

export async function listScans(userId: string): Promise<StoredScan[]> {
  if (isPostgres()) {
    const p = await getPool();
    await ensureSchema();
    const res = await p.query(
      `SELECT id, user_id, url, normalized_url, score, level, flags, recommendations, created_at
         FROM phishguard_scans
        WHERE user_id = $1
        ORDER BY created_at DESC`,
      [userId],
    );
    return res.rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      url: row.url,
      normalizedUrl: row.normalized_url,
      score: row.score,
      level: row.level as RiskLevel,
      flags: row.flags ?? [],
      recommendations: row.recommendations ?? [],
      createdAt: iso(row.created_at),
    }));
  }

  const db = readJsonDb();
  return db.scans
    .filter((s) => s.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function deleteScan(id: string, userId: string): Promise<boolean> {
  if (isPostgres()) {
    const p = await getPool();
    await ensureSchema();
    const res = await p.query(
      "DELETE FROM phishguard_scans WHERE id = $1 AND user_id = $2",
      [id, userId],
    );
    return (res.rowCount ?? 0) > 0;
  }

  const db = readJsonDb();
  const before = db.scans.length;
  db.scans = db.scans.filter((s) => !(s.id === id && s.userId === userId));
  const removed = db.scans.length < before;
  if (removed) writeJsonDb(db);
  return removed;
}
