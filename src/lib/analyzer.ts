/**
 * PhishGuard URL analysis engine.
 *
 * Pure, deterministic heuristics: the same URL always produces the same
 * score, flags and recommendations. No network requests are made — every
 * check runs on the URL string itself.
 */

export type RiskLevel = "Low Risk" | "Medium Risk" | "High Risk" | "Critical";

export interface AnalysisFlag {
  id: string;
  label: string;
  detail: string;
  weight: number;
}

export interface AnalysisResult {
  normalizedUrl: string;
  score: number;
  level: RiskLevel;
  flags: AnalysisFlag[];
  recommendations: string[];
}

export type UrlCheck =
  | { ok: true; url: URL; normalized: string }
  | { ok: false; error: string };

const SUSPICIOUS_TLDS = new Set([
  "xyz", "top", "tk", "ml", "ga", "cf", "gq", "zip", "click", "work",
  "icu", "cyou", "cam", "sbs", "rest", "fit", "bar", "gdn", "mom", "xin",
  "kim", "review", "country", "stream", "download", "loan", "racing",
  "winner", "science", "party", "date", "faith", "accountant", "quest",
  "bond", "lol", "support", "surf",
]);

// Keywords that suggest credential-harvesting intent.
const CREDENTIAL_KEYWORDS = [
  "login", "log-in", "signin", "sign-in", "verify", "verification",
  "update", "secure", "security", "account", "banking", "bank",
  "wallet", "confirm", "password", "passwd", "invoice", "payment",
  "billing", "refund", "unlock", "recover", "suspended",
];

// Well-known brand names commonly impersonated in phishing URLs.
const BRAND_KEYWORDS = [
  "paypal", "apple", "icloud", "microsoft", "office365", "outlook",
  "google", "gmail", "amazon", "netflix", "facebook", "instagram",
  "whatsapp", "linkedin", "binance", "coinbase", "dhl", "fedex",
  "hsbc", "chase", "wellsfargo", "bankofamerica",
];

// Official domains for the brands above. A brand name appearing on its own
// official domain (or a subdomain of it) is not impersonation.
const OFFICIAL_DOMAINS: Record<string, string[]> = {
  paypal: ["paypal.com", "paypal.me"],
  apple: ["apple.com", "icloud.com", "apple.co"],
  icloud: ["icloud.com", "apple.com"],
  microsoft: ["microsoft.com", "live.com", "outlook.com", "office.com", "office365.com", "microsoftonline.com", "msn.com", "xbox.com", "azure.com"],
  office365: ["office.com", "office365.com", "microsoft.com", "microsoftonline.com"],
  outlook: ["outlook.com", "live.com", "microsoft.com"],
  google: ["google.com", "google.co.in", "google.co.uk", "googleusercontent.com", "gmail.com", "googlemail.com", "youtube.com", "withgoogle.com"],
  gmail: ["gmail.com", "google.com"],
  amazon: ["amazon.com", "amazon.in", "amazon.co.uk", "amazon.de", "amazon.fr", "amazon.co.jp", "amazon.ca", "amazon.es", "amazon.it", "amazon.com.au", "amazon.com.br", "amazon.sg", "amazon.ae", "amazon.sa", "amazon.nl", "amazon.se", "amazon.pl", "amazon.com.mx", "amazon.com.tr"],
  netflix: ["netflix.com"],
  facebook: ["facebook.com", "fb.com", "fb.me", "messenger.com"],
  instagram: ["instagram.com"],
  whatsapp: ["whatsapp.com", "wa.me"],
  linkedin: ["linkedin.com", "lnkd.in"],
  binance: ["binance.com"],
  coinbase: ["coinbase.com"],
  dhl: ["dhl.com", "dhl.de"],
  fedex: ["fedex.com"],
  hsbc: ["hsbc.com", "hsbc.co.uk", "hsbc.com.hk"],
  chase: ["chase.com"],
  wellsfargo: ["wellsfargo.com"],
  bankofamerica: ["bankofamerica.com"],
};

function isOfficialHost(host: string, brand: string): boolean {
  const domains = OFFICIAL_DOMAINS[brand] ?? [];
  return domains.some((d) => host === d || host.endsWith(`.${d}`));
}

const URL_SHORTENERS = new Set([
  "bit.ly", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd",
  "buff.ly", "rebrand.ly", "cutt.ly", "shorturl.at", "tiny.cc", "rb.gy",
]);

const RECOMMENDATIONS_BY_FLAG: Record<string, string> = {
  "ip-host":
    "Never enter credentials on a site reached via a raw IP address — legitimate services virtually always use a proper domain name.",
  "no-https":
    "Do not submit passwords or payment details over plain HTTP. Check for the padlock icon and \"https://\" before trusting any page.",
  "suspicious-tld":
    "Cross-check the domain against the organisation's official website. Cheap, abuse-prone TLDs like this are heavily used in phishing campaigns.",
  "excessive-subdomains":
    "Read the URL from right to left: the label just before the first single \"/\" is the real domain. Long subdomain chains often mask it.",
  "long-url":
    "Long URLs are commonly used to bury the true destination. Inspect the domain portion carefully before clicking.",
  "at-symbol":
    "Never open links containing an \"@\" symbol — browsers ignore everything before it, so the link does not go where it appears to.",
  "multiple-hyphens":
    "Legitimate companies rarely stack hyphens in their domains. Compare the hostname character-by-character with the official address.",
  "punycode":
    "This domain uses punycode (\"xn--\"), which can render look-alike non-ASCII characters. Type the official address manually instead of clicking.",
  "hex-encoding":
    "The URL contains percent-encoded characters, a common way to disguise the real path. Decode it before deciding whether to trust it.",
  "phishing-keywords":
    "Requests to \"verify\", \"confirm\" or \"update\" your account from an unexpected link are classic phishing. Navigate to the service's official site directly.",
  "brand-impersonation":
    "A well-known brand name appears in the URL but not as the official domain — a hallmark of brand-impersonation phishing. Contact the brand through its verified channels.",
  "url-shortener":
    "Shortened links hide their true destination. Expand the link first (most shortener domains offer a preview mode) before visiting.",
};

const ALWAYS_APPLY: string[] = [
  "If the message urging you to open this link is unexpected, treat it as hostile — verify through a separate channel before acting.",
  "Keep your browser, operating system and antivirus up to date, and enable two-factor authentication on important accounts.",
];

/** Validate and normalize a user-supplied URL string. */
export function normalizeUrl(input: string): UrlCheck {
  const raw = (input ?? "").trim();
  if (!raw) {
    return { ok: false, error: "Please enter a URL to analyze." };
  }
  if (/\s/.test(raw)) {
    return { ok: false, error: "URLs cannot contain spaces. Please check the input." };
  }

  // Accept scheme-less input such as "example.com/login" as https.
  const candidate = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw) ? raw : `https://${raw}`;

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return {
      ok: false,
      error: "That does not look like a valid URL. Example: https://example.com/login",
    };
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, error: "Only http:// and https:// URLs are supported." };
  }
  if (!url.hostname) {
    return { ok: false, error: "URL must include a host name, e.g. example.com." };
  }
  if (!url.hostname.includes(".") && url.hostname !== "localhost") {
    return { ok: false, error: "URL must include a valid domain name (e.g. example.com)." };
  }

  return { ok: true, url, normalized: url.toString() };
}

function flag(id: string, label: string, detail: string, weight: number): AnalysisFlag {
  return { id, label, detail, weight };
}

/** Run every heuristic check against a validated URL. Deterministic. */
export function analyzeUrl(check: UrlCheck & { ok: true }): AnalysisResult {
  const url = check.url;
  const href = url.href.toLowerCase();
  const host = url.hostname.toLowerCase();
  const tld = host.split(".").pop() ?? "";
  const flags: AnalysisFlag[] = [];

  // 1. Raw IP address instead of a domain.
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host) || /^\[[0-9a-f:]+\]$/i.test(host)) {
    flags.push(
      flag(
        "ip-host",
        "IP address instead of a domain",
        "The URL points to a raw IP address, which is commonly used to hide the real destination.",
        25,
      ),
    );
  }

  // 2. Missing HTTPS.
  if (url.protocol !== "https:") {
    flags.push(
      flag("no-https", "No HTTPS (insecure HTTP)", "The connection is unencrypted; anything submitted can be intercepted.", 20),
    );
  }

  // 3. Suspicious TLD.
  if (SUSPICIOUS_TLDS.has(tld)) {
    flags.push(
      flag(
        "suspicious-tld",
        `Suspicious TLD (.${tld})`,
        `The ".${tld}" extension is cheap, frequently abused, and appears in a disproportionate share of phishing URLs.`,
        20,
      ),
    );
  }

  // 4. Excessive subdomains (3 or more dots in the host) and long URLs.
  const dotCount = (host.match(/\./g) ?? []).length;
  if (dotCount >= 3) {
    flags.push(
      flag(
        "excessive-subdomains",
        "Excessive subdomains",
        `The hostname contains ${dotCount} dots. Deep subdomain chains can disguise the actual registrable domain.`,
        12,
      ),
    );
  }

  if (url.href.length > 75) {
    flags.push(
      flag(
        "long-url",
        "Unusually long URL",
        `The URL is ${url.href.length} characters long (over the 75-character threshold), which often hides the real destination.`,
        8,
      ),
    );
  }

  // 5. Deceptive characters.
  if (href.includes("@")) {
    flags.push(
      flag(
        "at-symbol",
        "Embedded \"@\" symbol",
        "Browsers ignore everything before an \"@\", so the visible part of the URL is not where the link actually goes.",
        15,
      ),
    );
  }

  const hyphenCount = (host.match(/-/g) ?? []).length;
  if (hyphenCount >= 3) {
    flags.push(
      flag(
        "multiple-hyphens",
        "Multiple hyphens in the domain",
        `${hyphenCount} hyphens in the hostname. Hyphen-stuffed domains are a common impersonation tactic.`,
        10,
      ),
    );
  }

  if (host.includes("xn--")) {
    flags.push(
      flag(
        "punycode",
        "Punycode / homograph domain",
        "The hostname uses punycode, which can imitate legitimate domains with look-alike characters.",
        20,
      ),
    );
  }

  if (/%[0-9a-f]{2}/i.test(url.href)) {
    flags.push(
      flag(
        "hex-encoding",
        "Percent-encoded characters",
        "Hex-encoded (\"%xx\") sequences can conceal the true path or host from quick inspection.",
        8,
      ),
    );
  }

  // 6. Phishing / credential-harvesting keywords.
  const credentialHits = CREDENTIAL_KEYWORDS.filter((kw) => href.includes(kw));
  if (credentialHits.length > 0) {
    flags.push(
      flag(
        "phishing-keywords",
        "Phishing keywords in URL",
        `Found: ${credentialHits.slice(0, 6).map((k) => `"${k}"`).join(", ")}. Such wording is typical of credential-harvesting pages.`,
        15,
      ),
    );
  }

  // 7. Brand impersonation (skipped when the host is a brand's official domain).
  const hostIsOfficial = BRAND_KEYWORDS.some((brand) => isOfficialHost(host, brand));
  const brandHits = hostIsOfficial ? [] : BRAND_KEYWORDS.filter((kw) => href.includes(kw));
  if (brandHits.length > 0) {
    flags.push(
      flag(
        "brand-impersonation",
        "Possible brand impersonation",
        `The URL references: ${brandHits.slice(0, 6).map((k) => `${k}`).join(", ")} without being the brand's official domain.`,
        15,
      ),
    );
  }

  // 8. URL shorteners.
  if (URL_SHORTENERS.has(host)) {
    flags.push(
      flag(
        "url-shortener",
        "Known URL shortener",
        `${host} redirects to a hidden destination, so the visible link cannot be trusted at face value.`,
        20,
      ),
    );
  }

  const score = Math.min(100, flags.reduce((sum, f) => sum + f.weight, 0));
  const level = riskLevelFor(score);

  const recommendations = [
    ...flags.map((f) => RECOMMENDATIONS_BY_FLAG[f.id]).filter(Boolean),
    ...ALWAYS_APPLY,
  ];

  return {
    normalizedUrl: check.normalized,
    score,
    level,
    flags: flags.sort((a, b) => b.weight - a.weight),
    recommendations,
  };
}

export function riskLevelFor(score: number): RiskLevel {
  if (score >= 75) return "Critical";
  if (score >= 50) return "High Risk";
  if (score >= 25) return "Medium Risk";
  return "Low Risk";
}

export function levelColors(level: RiskLevel): { bar: string; badge: string; text: string } {
  switch (level) {
    case "Critical":
      return { bar: "bg-red-600", badge: "bg-red-50 text-red-700 ring-red-200", text: "text-red-600" };
    case "High Risk":
      return { bar: "bg-orange-500", badge: "bg-orange-50 text-orange-700 ring-orange-200", text: "text-orange-600" };
    case "Medium Risk":
      return { bar: "bg-amber-400", badge: "bg-amber-50 text-amber-700 ring-amber-200", text: "text-amber-600" };
    default:
      return { bar: "bg-emerald-500", badge: "bg-emerald-50 text-emerald-700 ring-emerald-200", text: "text-emerald-600" };
  }
}
