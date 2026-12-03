import { db } from "./db";
import { globalRateLimiter } from "./rateLimiter";

export interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
}

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  /** Seconds until the window resets. */
  reset: number;
}

/**
 * Pure decision for one fixed window: given the counter value after counting this request, was it allowed?
 * Kept separate from the database call so the arithmetic can be tested without a database.
 */
export function evaluateWindow(
  count: number,
  windowStart: Date,
  config: RateLimitConfig,
  now: Date,
): RateLimitResult {
  const elapsed = now.getTime() - windowStart.getTime();
  const resetMs = Math.max(config.windowMs - elapsed, 0);
  return {
    success: count <= config.maxRequests,
    limit: config.maxRequests,
    remaining: Math.max(config.maxRequests - count, 0),
    reset: Math.max(Math.ceil(resetMs / 1000), 1),
  };
}

/**
 * Count one request for `key` in a counter shared by every server instance and return whether it is within the limit.
 *
 * The in-memory limiter only sees its own process, so on serverless hosting each instance (and each cold start) has
 * its own counter and the real limit is many times higher. Here a single INSERT ... ON CONFLICT does the whole
 * read-modify-write atomically in the database:
 * - no row yet, or the previous window has expired: start a new window with count 1;
 * - otherwise: increment the count.
 * Concurrent requests serialize on the row lock, so none is missed.
 *
 * If the database is unreachable this falls back to the per-process limiter instead of failing the request. A limiter
 * outage should degrade protection, not take the whole API (including login) down.
 */
export async function checkSharedRateLimit(key: string, config: RateLimitConfig): Promise<RateLimitResult> {
  const now = new Date();
  try {
    const rows = await db.$queryRaw<{ count: number; windowStart: Date }[]>`
      INSERT INTO "RateLimit" ("key", "count", "windowStart")
      VALUES (${key}, 1, ${now})
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE
          WHEN "RateLimit"."windowStart" <= ${new Date(now.getTime() - config.windowMs)} THEN 1
          ELSE "RateLimit"."count" + 1
        END,
        "windowStart" = CASE
          WHEN "RateLimit"."windowStart" <= ${new Date(now.getTime() - config.windowMs)} THEN ${now}
          ELSE "RateLimit"."windowStart"
        END
      RETURNING "count", "windowStart"
    `;
    const row = rows[0];
    if (!row) throw new Error("rate limit upsert returned no row");
    return evaluateWindow(row.count, row.windowStart, config, now);
  } catch (error) {
    console.error("Shared rate limiter unavailable, using the per-process limiter:", error);
    return globalRateLimiter.check(key, config);
  }
}

/** Delete counters whose window ended long ago. Called from the reminder cron so the table stays small. */
export async function pruneRateLimits(olderThanMs = 24 * 60 * 60 * 1000, now = new Date()): Promise<number> {
  const { count } = await db.rateLimit.deleteMany({ where: { windowStart: { lt: new Date(now.getTime() - olderThanMs) } } });
  return count;
}
