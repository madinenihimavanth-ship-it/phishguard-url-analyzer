# PhishGuard — Phishing URL Risk Analyzer

A production-ready full-stack web app built with **Next.js (App Router)**, **TypeScript** and **Tailwind CSS**. Paste any link and PhishGuard returns an instant, deterministic **0–100 risk score**, a risk level, the exact suspicious patterns it found, and actionable security recommendations — without ever opening the link.

## Features

- **Clean white-theme dashboard** — responsive, minimal, subtle gray borders.
- **Protected dashboard** — unauthenticated visitors are redirected to `/login` (middleware + server-side session check).
- **Header** with the PhishGuard logo, the signed-in user's name/email and a Logout button.
- **URL analyzer** with instant loading state and a detailed result card:
  - normalized URL
  - numerical risk score (0–100) with a color-coded progress bar
  - risk level badge (Low Risk / Medium Risk / High Risk / Critical)
  - list of detected suspicious patterns with per-flag weights
  - tailored security recommendations
- **Per-user analysis history** — every scan is stored for the signed-in user only; view details inline or delete a scan.
- **Full auth** — register, login, logout, me — scrypt-hashed passwords and HTTP-only session cookies.
- **Zero-config storage** — uses PostgreSQL/Supabase when `DATABASE_URL` or `POSTGRES_URL` is set, otherwise falls back to a local JSON file store automatically.

## Quick start

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. You will be redirected to `/login`. Click **Demo Quick Fill** to create a throwaway account and jump straight into the dashboard, or register manually.

No environment variables are required to run locally.

### Production build

```bash
npm run build
npm start
```

## Environment variables (optional)

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` or `POSTGRES_URL` | PostgreSQL connection string (e.g. Supabase). Enables persistent cloud storage. Tables are created automatically on first use. |
| `PHISHGUARD_DATA_DIR` | Directory for the local JSON fallback store (defaults to `./.data` locally, `/tmp/phishguard` on Vercel). |

Copy `.env.example` to `.env.local` if you want to configure these.

### Using Supabase / PostgreSQL

1. Create a Supabase project and copy the connection string (Project Settings → Database → Connection string → URI).
2. Set `DATABASE_URL` (and/or `POSTGRES_URL`) in `.env.local` or in your Vercel project settings.
3. Restart / redeploy. PhishGuard creates the `phishguard_users`, `phishguard_sessions` and `phishguard_scans` tables automatically.

> **How PhishGuard works on Vercel without a database:** serverless functions do not share a filesystem between invocations, so PhishGuard is designed to not depend on one:
> - **Sessions are stateless.** The session cookie contains the user id, email and name plus an expiry, signed with HMAC-SHA256. `/api/auth/me`, `/api/auth/login`, `/api/auth/register` and the dashboard verify the signature on every request — no server-side session store is needed, so login always works across cold starts and instances.
> - **History is synced client-side.** `POST /api/analyze` returns the complete scan record immediately; the dashboard adds it to state and mirrors the per-user history in `localStorage` (keyed by the logged-in email), merging it with whatever `GET /api/history` returns. History therefore never disappears on cold starts.
> - **Accounts** (for login) still need shared storage: set `DATABASE_URL` for durable, cross-device accounts and history. Without it, users live in the local JSON store (`/tmp` on Vercel), which is fine for demos and single-instance use.

## Deploying to Vercel

1. Push this repository to GitHub/GitLab.
2. In Vercel, **Import Project** and select the repo. Framework preset: **Next.js** (auto-detected). No build settings need changing.
3. (Recommended) Add `DATABASE_URL` under **Settings → Environment Variables**.
4. Deploy.

## How the risk engine works

All checks are pure string heuristics on the URL — deterministic, no network calls.

| Check | Weight | Flag id |
| --- | --- | --- |
| Raw IP address instead of a domain | +25 | `ip-host` |
| Missing HTTPS (plain `http://`) | +20 | `no-https` |
| Suspicious TLD (`.xyz`, `.top`, `.tk`, `.ml`, `.ga`, `.cf`, `.gq`, `.zip`, `.click`, `.work`, …) | +20 | `suspicious-tld` |
| Punycode / homograph domain (`xn--`) | +20 | `punycode` |
| Known URL shortener (`bit.ly`, `tinyurl.com`, `t.co`, `goo.gl`, `ow.ly`, …) | +20 | `url-shortener` |
| Embedded `@` symbol | +15 | `at-symbol` |
| Phishing keywords (`login`, `verify`, `update`, `secure`, `account`, `banking`, `wallet`, `confirm`, `password`, …) | +15 | `phishing-keywords` |
| Brand impersonation (`paypal`, `apple`, `microsoft`, `google`, `amazon`, …) | +15 | `brand-impersonation` |
| Excessive subdomains (3+ dots in hostname) | +12 | `excessive-subdomains` |
| Multiple hyphens in hostname (3+) | +10 | `multiple-hyphens` |
| Unusually long URL (> 75 characters) | +8 | `long-url` |
| Percent/hex-encoded characters (`%xx`) | +8 | `hex-encoding` |

The score is the sum of triggered weights, capped at 100.

| Score | Risk level |
| --- | --- |
| 0–24 | Low Risk |
| 25–49 | Medium Risk |
| 50–74 | High Risk |
| 75–100 | Critical |

URLs without a scheme are normalized with `https://`; invalid strings, spaces, non-http(s) schemes and hostnames without a dot are rejected with clear error messages.

## API reference

All endpoints return JSON. Authenticated endpoints rely on the `phishguard_session` HTTP-only cookie.

| Method | Route | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/register` | – | Body `{ name, email, password }` (password ≥ 8 chars). Creates the account, starts a session. |
| `POST` | `/api/auth/login` | – | Body `{ email, password }`. Starts a session. |
| `POST` | `/api/auth/logout` | cookie | Destroys the session and clears the cookie. |
| `GET` | `/api/auth/me` | cookie | Returns the signed-in user. |
| `POST` | `/api/analyze` | cookie | Body `{ url }`. Returns the complete scan record `{ id, userId, url, normalizedUrl, score, level, flags, recommendations, createdAt }` immediately and stores it for the current user. |
| `GET` | `/api/history` | cookie | Returns `{ scans }` — only the current user's scans, newest first. |
| `DELETE` | `/api/history/:id` | cookie | Deletes one of the current user's scans (404 if it belongs to someone else). |

## Project structure

```
src/
  app/
    api/
      analyze/route.ts          # POST /api/analyze
      auth/{register,login,logout,me}/route.ts
      history/route.ts          # GET /api/history
      history/[id]/route.ts     # DELETE /api/history/:id
    dashboard/page.tsx          # protected dashboard (server component)
    login/page.tsx              # login / register screen
    layout.tsx, globals.css, page.tsx, icon.svg
  components/
    DashboardClient.tsx, Header.tsx, UrlAnalyzer.tsx, HistoryList.tsx,
    RiskBadge.tsx, Logo.tsx
  lib/
    analyzer.ts                 # deterministic heuristic engine
    auth.ts                     # scrypt hashing + cookie sessions
    store.ts                    # PostgreSQL + JSON fallback storage
    constants.ts, types.ts
  middleware.ts                 # redirects unauthenticated /dashboard visits
```

## Security notes

- Passwords are hashed with `scrypt` and a per-user random salt; verification uses a constant-time comparison.
- Sessions are stateless tokens (`base64url(payload).base64url(HMAC-SHA256)`) delivered in `HttpOnly`, `SameSite=Lax` cookies (`Secure` in production). The signature is verified with Web Crypto in constant time on every request (Edge middleware and Node routes alike); tampered or expired tokens are rejected. Set `AUTH_SECRET` to use your own signing key.
- History queries are always filtered by the authenticated user's id, so users can never read or delete another user's scans.
- The analyzer never fetches or opens the submitted URL.
