import { beforeEach, describe, expect, it, vi } from "vitest";

const queryRaw = vi.fn();
vi.mock("./db", () => ({ db: { $queryRaw: (...args: unknown[]) => queryRaw(...args), rateLimit: { deleteMany: vi.fn() } } }));

import { db } from "./db";
import { globalRateLimiter } from "./rateLimiter";
import { checkSharedRateLimit, evaluateWindow, pruneRateLimits } from "./sharedRateLimiter";

const config = { windowMs: 60_000, maxRequests: 3 };
const start = new Date("2026-12-03T10:00:00Z");

describe("evaluateWindow", () => {
  it("allows requests up to the limit and reports what is left", () => {
    expect(evaluateWindow(1, start, config, start)).toMatchObject({ success: true, remaining: 2, limit: 3 });
    expect(evaluateWindow(3, start, config, start)).toMatchObject({ success: true, remaining: 0 });
  });

  it("blocks the request after the limit", () => {
    expect(evaluateWindow(4, start, config, start)).toMatchObject({ success: false, remaining: 0 });
  });

  it("reports the seconds until the window resets, never less than one", () => {
    expect(evaluateWindow(4, start, config, new Date(start.getTime() + 45_000)).reset).toBe(15);
    expect(evaluateWindow(4, start, config, new Date(start.getTime() + 59_900)).reset).toBe(1);
    expect(evaluateWindow(4, start, config, new Date(start.getTime() + 90_000)).reset).toBe(1);
  });
});

describe("checkSharedRateLimit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalRateLimiter.reset();
  });

  it("uses the shared counter and applies the limit", async () => {
    queryRaw.mockResolvedValueOnce([{ count: 2, windowStart: new Date() }]);
    expect((await checkSharedRateLimit("k", config)).success).toBe(true);

    queryRaw.mockResolvedValueOnce([{ count: 4, windowStart: new Date() }]);
    expect((await checkSharedRateLimit("k", config)).success).toBe(false);
    expect(queryRaw).toHaveBeenCalledTimes(2);
  });

  it("sends the key as a bound parameter, never spliced into the SQL text", async () => {
    queryRaw.mockResolvedValueOnce([{ count: 1, windowStart: new Date() }]);
    const hostile = "login:x'; DROP TABLE \"User\"; --";

    await checkSharedRateLimit(hostile, config);

    const [strings, ...values] = queryRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
    expect(strings.join("")).not.toContain("DROP TABLE");
    expect(values).toContain(hostile);
  });

  it("falls back to the per-process limiter when the database is unavailable, and still enforces the limit", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    queryRaw.mockRejectedValue(new Error("connection refused"));

    const results = [];
    for (let i = 0; i < 4; i++) results.push((await checkSharedRateLimit("fallback", config)).success);

    expect(results).toEqual([true, true, true, false]);
  });
});

describe("pruneRateLimits", () => {
  it("removes counters whose window ended more than a day ago", async () => {
    vi.mocked(db.rateLimit.deleteMany).mockResolvedValueOnce({ count: 7 });
    const now = new Date("2026-12-03T10:00:00Z");

    expect(await pruneRateLimits(24 * 60 * 60 * 1000, now)).toBe(7);

    expect(db.rateLimit.deleteMany).toHaveBeenCalledWith({ where: { windowStart: { lt: new Date("2026-12-02T10:00:00Z") } } });
  });
});
