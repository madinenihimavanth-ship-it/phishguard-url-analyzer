/**
 * Stateless session tokens: base64url(payload).base64url(HMAC-SHA256).
 *
 * Uses the Web Crypto API (globalThis.crypto.subtle) so the exact same code
 * runs in Node.js route handlers and in the Edge middleware. No server-side
 * session storage is required, which makes authentication reliable across
 * Vercel serverless invocations and cold starts.
 */

export interface SessionPayload {
  /** User id */
  sub: string;
  email: string;
  name: string;
  /** Issued-at, epoch seconds */
  iat: number;
  /** Expiry, epoch seconds */
  exp: number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * Signing secret. Set AUTH_SECRET in production for a private key; without
 * it a built-in fallback is used so the app works with zero configuration.
 */
function getSecret(): string {
  return (
    process.env.AUTH_SECRET ||
    process.env.SESSION_SECRET ||
    "phishguard-fallback-session-secret-v1-9f3a7c1e5b2d4a60"
  );
}

function b64urlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const pad = padded.length % 4 === 0 ? "" : "=".repeat(4 - (padded.length % 4));
  const binary = atob(padded + pad);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function getKey(): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(getSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

/** Create a signed token for the given payload. */
export async function signSession(payload: SessionPayload): Promise<string> {
  const body = b64urlEncode(encoder.encode(JSON.stringify(payload)));
  const key = await getKey();
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(body));
  return `${body}.${b64urlEncode(new Uint8Array(signature))}`;
}

/**
 * Verify a token's HMAC signature and expiry. Returns the payload when valid,
 * or null for missing, tampered, malformed or expired tokens.
 */
export async function verifySessionToken(
  token: string | undefined | null,
): Promise<SessionPayload | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;

  const [body, signature] = parts;
  try {
    const key = await getKey();
    // crypto.subtle.verify performs a constant-time comparison.
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      b64urlDecode(signature),
      encoder.encode(body),
    );
    if (!valid) return null;

    const payload = JSON.parse(decoder.decode(b64urlDecode(body))) as Partial<SessionPayload>;
    if (
      !payload ||
      typeof payload.sub !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.name !== "string" ||
      typeof payload.exp !== "number"
    ) {
      return null;
    }
    if (payload.exp * 1000 <= Date.now()) return null;

    return {
      sub: payload.sub,
      email: payload.email,
      name: payload.name,
      iat: typeof payload.iat === "number" ? payload.iat : 0,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}
