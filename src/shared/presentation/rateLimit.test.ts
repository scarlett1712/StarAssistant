import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/shared/infrastructure/sharedRateLimiter", () => ({
  checkSharedRateLimit: vi.fn(async (_key: string, config: { maxRequests: number }) => ({
    success: true,
    limit: config.maxRequests,
    remaining: config.maxRequests - 1,
    reset: 60,
  })),
}));

import { checkSharedRateLimit } from "@/shared/infrastructure/sharedRateLimiter";
import { InMemoryRateLimiter, applyRateLimit, applyUserRateLimit, clientIp, rateLimitResponse } from "./rateLimit";

describe("InMemoryRateLimiter", () => {
  let limiter: InMemoryRateLimiter;

  beforeEach(() => {
    limiter = new InMemoryRateLimiter({ windowMs: 1000, maxRequests: 3 });
  });

  it("allows requests under the maximum limit", () => {
    const res1 = limiter.check("user-1");
    expect(res1.success).toBe(true);
    expect(res1.remaining).toBe(2);

    const res2 = limiter.check("user-1");
    expect(res2.success).toBe(true);
    expect(res2.remaining).toBe(1);

    const res3 = limiter.check("user-1");
    expect(res3.success).toBe(true);
    expect(res3.remaining).toBe(0);
  });

  it("blocks requests that exceed the limit", () => {
    limiter.check("user-2");
    limiter.check("user-2");
    limiter.check("user-2");

    const blocked = limiter.check("user-2");
    expect(blocked.success).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.reset).toBeGreaterThan(0);
  });

  it("isolates rate limits by key", () => {
    limiter.check("user-a");
    limiter.check("user-a");
    limiter.check("user-a");
    const blockedA = limiter.check("user-a");
    expect(blockedA.success).toBe(false);

    const allowedB = limiter.check("user-b");
    expect(allowedB.success).toBe(true);
    expect(allowedB.remaining).toBe(2);
  });

  it("resets limits when explicitly called", () => {
    limiter.check("user-c");
    limiter.check("user-c");
    limiter.check("user-c");
    expect(limiter.check("user-c").success).toBe(false);

    limiter.reset("user-c");
    const afterReset = limiter.check("user-c");
    expect(afterReset.success).toBe(true);
    expect(afterReset.remaining).toBe(2);
  });
});

describe("rateLimitResponse", () => {
  it("creates a 429 response with Retry-After header", async () => {
    const res = rateLimitResponse(15);
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("15");

    const data = await res.json();
    expect(data.error).toContain("Quá nhiều yêu cầu");
    expect(data.retryAfter).toBe(15);
  });
});

describe("clientIp", () => {
  const request = (headers: Record<string, string>) => new Request("http://localhost/api/test", { headers });

  it("prefers the address the hosting platform sets over anything the client can send", () => {
    expect(clientIp(request({ "x-vercel-forwarded-for": "203.0.113.7", "x-forwarded-for": "1.1.1.1, 2.2.2.2" }))).toBe("203.0.113.7");
    expect(clientIp(request({ "x-real-ip": "198.51.100.4", "x-forwarded-for": "9.9.9.9" }))).toBe("198.51.100.4");
  });

  it("ignores the client-controlled first entry of x-forwarded-for and uses the one the proxy appended", () => {
    // A client sends "spoofed"; the nearest proxy appends the real address at the end.
    expect(clientIp(request({ "x-forwarded-for": "spoofed-by-client, 203.0.113.9" }))).toBe("203.0.113.9");
    expect(clientIp(request({ "x-forwarded-for": "203.0.113.9" }))).toBe("203.0.113.9");
  });

  it("falls back to a shared bucket when no address is available", () => {
    expect(clientIp(request({}))).toBe("anonymous");
  });
});

describe("applyRateLimit helpers", () => {
  beforeEach(() => vi.clearAllMocks());

  it("counts by prefix and client address in the shared store", async () => {
    const req = new Request("http://localhost:3000/api/test", { headers: { "x-real-ip": "192.168.1.100" } });

    const result = await applyRateLimit(req, { keyPrefix: "test-ip", limit: 5 });

    expect(result.success).toBe(true);
    expect(result.limit).toBe(5);
    expect(checkSharedRateLimit).toHaveBeenCalledWith("test-ip:192.168.1.100", { maxRequests: 5, windowMs: 60_000 });
  });

  it("changing x-forwarded-for does not create a new bucket when the platform address is the same", async () => {
    const a = new Request("http://localhost/api", { headers: { "x-real-ip": "10.0.0.1", "x-forwarded-for": "a" } });
    const b = new Request("http://localhost/api", { headers: { "x-real-ip": "10.0.0.1", "x-forwarded-for": "b" } });

    await applyRateLimit(a, { keyPrefix: "chat" });
    await applyRateLimit(b, { keyPrefix: "chat" });

    const keys = vi.mocked(checkSharedRateLimit).mock.calls.map(([key]) => key);
    expect(new Set(keys).size).toBe(1);
  });

  it("counts a signed-in user in their own bucket, independent of address", async () => {
    await applyUserRateLimit("user-1", { keyPrefix: "chat", limit: 30, windowMs: 3_600_000 });

    expect(checkSharedRateLimit).toHaveBeenCalledWith("chat:user:user-1", { maxRequests: 30, windowMs: 3_600_000 });
  });
});
