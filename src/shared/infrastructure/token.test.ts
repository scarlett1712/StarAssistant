import crypto from "crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { signMobileToken, verifyMobileToken } from "./token";

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const hmac = (data: string) => crypto.createHmac("sha256", "test-secret").update(data).digest("base64url");

describe("token.ts - Mobile JWT authentication", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("signs a token and verifies it back to its claims", () => {
    const token = signMobileToken("cuid-user-123456", 3);
    expect(token.split(".").length).toBe(3);
    expect(verifyMobileToken(token)).toEqual({ userId: "cuid-user-123456", tokenVersion: 3 });
  });

  it("treats tokens signed without a version as version 0", () => {
    const header = b64({ alg: "HS256", typ: "JWT" });
    const payload = b64({ sub: "u1", exp: Math.floor(Date.now() / 1000) + 60 });
    expect(verifyMobileToken(`${header}.${payload}.${hmac(`${header}.${payload}`)}`)).toEqual({ userId: "u1", tokenVersion: 0 });
  });

  it("returns null for tampered token payload", () => {
    const parts = signMobileToken("cuid-user-123456").split(".");
    const tamperedPayload = b64({ sub: "hacker-victim-789", exp: Math.floor(Date.now() / 1000) + 3600 });
    expect(verifyMobileToken(`${parts[0]}.${tamperedPayload}.${parts[2]}`)).toBeNull();
  });

  it("rejects a header with another algorithm even when the signature matches", () => {
    const header = b64({ alg: "none", typ: "JWT" });
    const payload = b64({ sub: "u1", exp: Math.floor(Date.now() / 1000) + 60 });
    expect(verifyMobileToken(`${header}.${payload}.${hmac(`${header}.${payload}`)}`)).toBeNull();
  });

  it("rejects expired tokens and tokens without exp", () => {
    const header = b64({ alg: "HS256", typ: "JWT" });
    for (const claims of [{ sub: "u1", exp: Math.floor(Date.now() / 1000) - 1 }, { sub: "u1" }]) {
      const payload = b64(claims);
      expect(verifyMobileToken(`${header}.${payload}.${hmac(`${header}.${payload}`)}`)).toBeNull();
    }
  });

  it("returns null for invalid token format", () => {
    expect(verifyMobileToken("invalid-token")).toBeNull();
    expect(verifyMobileToken("part1.part2")).toBeNull();
    expect(verifyMobileToken("")).toBeNull();
  });

  it("refuses to sign without a configured secret", () => {
    vi.stubEnv("NEXTAUTH_SECRET", "");
    vi.stubEnv("AUTH_SECRET", "");
    vi.stubEnv("MOBILE_TOKEN_SECRET", "");
    expect(() => signMobileToken("u1")).toThrow(/NEXTAUTH_SECRET/);
  });

  it("expires after 7 days, not 30", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-03T00:00:00Z"));
      const token = signMobileToken("u1");

      vi.setSystemTime(new Date("2026-12-09T23:00:00Z"));
      expect(verifyMobileToken(token)).not.toBeNull();

      vi.setSystemTime(new Date("2026-12-10T00:00:01Z"));
      expect(verifyMobileToken(token)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("names an issuer and audience", () => {
    const payload = JSON.parse(Buffer.from(signMobileToken("u1").split(".")[1], "base64url").toString());
    expect(payload).toMatchObject({ iss: "little-star", aud: "little-star-mobile", sub: "u1" });
  });

  it("refuses a token made for another audience or issuer even when correctly signed", () => {
    const header = b64({ alg: "HS256", typ: "JWT" });
    const exp = Math.floor(Date.now() / 1000) + 60;
    for (const claims of [
      { sub: "u1", exp, aud: "some-other-service" },
      { sub: "u1", exp, iss: "someone-else" },
    ]) {
      const payload = b64(claims);
      expect(verifyMobileToken(`${header}.${payload}.${hmac(`${header}.${payload}`)}`)).toBeNull();
    }
  });

  it("still accepts a token from before iss and aud existed", () => {
    const header = b64({ alg: "HS256", typ: "JWT" });
    const payload = b64({ sub: "u1", tv: 2, exp: Math.floor(Date.now() / 1000) + 60 });
    expect(verifyMobileToken(`${header}.${payload}.${hmac(`${header}.${payload}`)}`)).toEqual({ userId: "u1", tokenVersion: 2 });
  });

  describe("MOBILE_TOKEN_SECRET", () => {
    it("is used instead of the NextAuth secret when set, so a NextAuth-secret signature no longer works", () => {
      vi.stubEnv("MOBILE_TOKEN_SECRET", "a-separate-mobile-secret");
      const token = signMobileToken("u1");
      expect(verifyMobileToken(token)).toEqual({ userId: "u1", tokenVersion: 0 });

      const [header, payload] = token.split(".");
      const withNextAuthSecret = crypto.createHmac("sha256", "test-secret").update(`${header}.${payload}`).digest("base64url");
      expect(verifyMobileToken(`${header}.${payload}.${withNextAuthSecret}`)).toBeNull();
    });

    it("falls back to the NextAuth secret when unset, so tokens already issued keep working", () => {
      vi.stubEnv("MOBILE_TOKEN_SECRET", "");
      const header = b64({ alg: "HS256", typ: "JWT" });
      const payload = b64({ sub: "u1", exp: Math.floor(Date.now() / 1000) + 60 });
      expect(verifyMobileToken(`${header}.${payload}.${hmac(`${header}.${payload}`)}`)).toEqual({ userId: "u1", tokenVersion: 0 });
    });
  });
});
