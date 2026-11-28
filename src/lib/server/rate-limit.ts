// ── Types ──

export interface RateLimitPolicy {
  limit: number;
  windowMs: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSec: number;
}

// ── State (per server instance; see note in the route about serverless scope) ──

const hits = new Map<string, number[]>();
const SWEEP_THRESHOLD = 5000;

function sweep(now: number, windowMs: number) {
  for (const [key, stamps] of hits) {
    if (stamps.length === 0 || now - stamps[stamps.length - 1] >= windowMs) hits.delete(key);
  }
}

// ── Sliding-window limiter ──

export function checkRateLimit(
  key: string,
  policy: RateLimitPolicy,
  now: number = Date.now()
): RateLimitDecision {
  if (hits.size > SWEEP_THRESHOLD) sweep(now, policy.windowMs);

  const fresh = (hits.get(key) ?? []).filter((stamp) => now - stamp < policy.windowMs);

  if (fresh.length >= policy.limit) {
    hits.set(key, fresh);
    const retryMs = fresh[0] + policy.windowMs - now;
    return { allowed: false, limit: policy.limit, remaining: 0, retryAfterSec: Math.max(1, Math.ceil(retryMs / 1000)) };
  }

  fresh.push(now);
  hits.set(key, fresh);
  return { allowed: true, limit: policy.limit, remaining: policy.limit - fresh.length, retryAfterSec: 0 };
}

export function resetRateLimits() {
  hits.clear();
}

// ── Client identity ──

/** Vercel overwrites x-forwarded-for, so its first entry is the real client. Elsewhere it can be spoofed. */
export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const candidate = forwarded || headers.get("x-real-ip")?.trim() || "unknown";
  return candidate.slice(0, 64);
}

// ── Policies (env-tunable) ──

function intFromEnv(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function scanPolicy(): RateLimitPolicy {
  return { limit: intFromEnv("SCAN_RATE_LIMIT_MAX", 10), windowMs: intFromEnv("SCAN_RATE_LIMIT_WINDOW_SEC", 60) * 1000 };
}

/** GitHub mode spends the shared, much smaller unauthenticated GitHub quota, so it gets a tighter bucket. */
export function githubPolicy(): RateLimitPolicy {
  return { limit: intFromEnv("GITHUB_SCAN_RATE_LIMIT_MAX", 4), windowMs: intFromEnv("SCAN_RATE_LIMIT_WINDOW_SEC", 60) * 1000 };
}
