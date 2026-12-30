// Shared constants safe to import from any runtime (edge, node, client).

export const SESSION_COOKIE = "phishguard_session";

// Session lifetime: 7 days.
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
