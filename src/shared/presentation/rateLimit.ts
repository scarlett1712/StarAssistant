import { apiErrorResponse } from "./apiError";
import { checkSharedRateLimit, type RateLimitResult } from "@/shared/infrastructure/sharedRateLimiter";

export { InMemoryRateLimiter } from "@/shared/infrastructure/rateLimiter";

export function rateLimitResponse(resetSec: number) {
  return apiErrorResponse(429, "common.tooManyRequests", undefined, {
    headers: { "Retry-After": String(resetSec) },
    extra: { retryAfter: resetSec },
  });
}

/**
 * The client address to rate limit by.
 *
 * A client can send any X-Forwarded-For it likes, and a limiter keyed on it is bypassed by changing the header on every
 * request. So prefer headers the hosting platform sets itself and the client cannot override:
 * - x-vercel-forwarded-for: set by Vercel's edge.
 * - x-real-ip: set by Vercel and by common reverse proxies such as nginx.
 * x-forwarded-for is only a last resort. Its last entry is the one appended by the nearest proxy, so use that rather
 * than the first, which is the part the client controls.
 */
export function clientIp(req: Request): string {
  const platform = req.headers.get("x-vercel-forwarded-for") || req.headers.get("x-real-ip");
  if (platform) return platform.split(",")[0].trim();

  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",").map((part) => part.trim()).filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return "anonymous";
}

export interface RateLimitOptions {
  keyPrefix?: string;
  limit?: number;
  windowMs?: number;
}

const DEFAULTS = { limit: 30, windowMs: 60_000 } as const;

/** Count a request against `key` in the counter shared by every server instance. */
export function checkRateLimit(key: string, options: Pick<RateLimitOptions, "limit" | "windowMs"> = {}): Promise<RateLimitResult> {
  return checkSharedRateLimit(key, {
    maxRequests: options.limit ?? DEFAULTS.limit,
    windowMs: options.windowMs ?? DEFAULTS.windowMs,
  });
}

/** Rate limit by client address. */
export function applyRateLimit(req: Request, options?: RateLimitOptions): Promise<RateLimitResult> {
  return checkRateLimit(`${options?.keyPrefix || "api"}:${clientIp(req)}`, options);
}

/** Rate limit by signed-in user, so one account cannot spread requests across many addresses to avoid the limit. */
export function applyUserRateLimit(userId: string, options: RateLimitOptions & { keyPrefix: string }): Promise<RateLimitResult> {
  return checkRateLimit(`${options.keyPrefix}:user:${userId}`, options);
}
