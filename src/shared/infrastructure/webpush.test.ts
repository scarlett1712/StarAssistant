import { describe, expect, it, vi } from "vitest";

vi.mock("./db", () => ({ db: {} }));

import { isValidVapidPrivateKey, isValidVapidPublicKey, runWithConcurrency } from "./webpush";

const b64 = (bytes: number[]) => Buffer.from(bytes).toString("base64url");

describe("VAPID key validation", () => {
  it("accepts a 65-byte uncompressed P-256 public key", () => {
    expect(isValidVapidPublicKey(b64([0x04, ...new Array(64).fill(1)]))).toBe(true);
  });

  it("rejects public keys with the wrong length or prefix", () => {
    expect(isValidVapidPublicKey(b64([0x02, ...new Array(64).fill(1)]))).toBe(false);
    expect(isValidVapidPublicKey(b64([0x04, 1, 2]))).toBe(false);
    expect(isValidVapidPublicKey("")).toBe(false);
    expect(isValidVapidPublicKey(undefined)).toBe(false);
  });

  it("accepts only 32-byte private keys", () => {
    expect(isValidVapidPrivateKey(b64(new Array(32).fill(7)))).toBe(true);
    expect(isValidVapidPrivateKey(b64(new Array(31).fill(7)))).toBe(false);
  });
});

describe("runWithConcurrency", () => {
  it("never runs more than the limit at once, and still processes every item", async () => {
    let running = 0;
    let peak = 0;
    const done: number[] = [];

    await runWithConcurrency([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 3, async (n) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
      done.push(n);
    });

    expect(peak).toBeLessThanOrEqual(3);
    expect(done.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("keeps going when one item fails", async () => {
    const done: number[] = [];

    await runWithConcurrency([1, 2, 3], 2, async (n) => {
      if (n === 2) throw new Error("push service down");
      done.push(n);
    });

    expect(done.sort()).toEqual([1, 3]);
  });

  it("handles an empty list", async () => {
    await expect(runWithConcurrency([], 4, async () => undefined)).resolves.toBeUndefined();
  });
});
