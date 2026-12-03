import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./cacheSync", () => ({ clearCache: vi.fn() }));

import { clearCache } from "./cacheSync";
import { STORAGE_KEYS } from "./storageKeys";
import { cleanUpBeforeSignOut, clearUserLocalData, unregisterThisDevicePush } from "./signOutCleanup";

function memoryStorage(initial: Record<string, string>) {
  const data = new Map(Object.entries(initial));
  return {
    removeItem: (key: string) => void data.delete(key),
    has: (key: string) => data.has(key),
    keys: () => [...data.keys()],
  };
}

describe("clearUserLocalData", () => {
  it("removes the private per-account entries and leaves harmless preferences alone", () => {
    const storage = memoryStorage({
      [STORAGE_KEYS.notificationLog]: "[]",
      [STORAGE_KEYS.notifiedReminders]: "{}",
      [STORAGE_KEYS.notifiedWaterSlots]: "{}",
      [STORAGE_KEYS.calendarTaskPositions]: "{}",
      [STORAGE_KEYS.dashboardTaskPositions]: "{}",
      "star-user-settings": "{}",
      [STORAGE_KEYS.calendarHiddenHours]: "[1,2]",
      [STORAGE_KEYS.pwaDismissedAt]: "1",
    });

    clearUserLocalData(storage);

    expect(storage.keys().sort()).toEqual([STORAGE_KEYS.calendarHiddenHours, STORAGE_KEYS.pwaDismissedAt].sort());
  });

  it("does nothing, and does not throw, when storage is unavailable or blocked", () => {
    expect(() => clearUserLocalData(undefined)).not.toThrow();
    const blocked = {
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };
    expect(() => clearUserLocalData(blocked)).not.toThrow();
  });
});

describe("unregisterThisDevicePush", () => {
  const unsubscribe = vi.fn(async () => true);
  const fetchMock = vi.fn(async () => new Response("{}"));

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  const stubServiceWorker = (subscription: unknown) =>
    vi.stubGlobal("navigator", {
      serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => subscription } }) },
    });

  it("removes this browser's subscription on the server first, then in the browser", async () => {
    const order: string[] = [];
    fetchMock.mockImplementationOnce(async () => (order.push("server"), new Response("{}")));
    unsubscribe.mockImplementationOnce(async () => (order.push("browser"), true));
    stubServiceWorker({ endpoint: "https://fcm.googleapis.com/fcm/send/abc", unsubscribe });

    await unregisterThisDevicePush();

    expect(order).toEqual(["server", "browser"]);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/web-push/subscription");
    expect(init.method).toBe("DELETE");
    // Only this device's endpoint: the user's other devices keep their notifications.
    expect(JSON.parse(String(init.body))).toEqual({ endpoint: "https://fcm.googleapis.com/fcm/send/abc" });
  });

  it("still unsubscribes the browser when the server cannot be reached", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    stubServiceWorker({ endpoint: "https://fcm.googleapis.com/x", unsubscribe });

    await expect(unregisterThisDevicePush()).resolves.toBeUndefined();

    expect(unsubscribe).toHaveBeenCalled();
  });

  it("does nothing when the browser has no push subscription", async () => {
    stubServiceWorker(null);

    await unregisterThisDevicePush();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("does nothing without service worker support", async () => {
    vi.stubGlobal("navigator", {});

    await expect(unregisterThisDevicePush()).resolves.toBeUndefined();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never throws, even if the service worker lookup fails", async () => {
    vi.stubGlobal("navigator", {
      serviceWorker: {
        getRegistration: async () => {
          throw new Error("boom");
        },
      },
    });

    await expect(unregisterThisDevicePush()).resolves.toBeUndefined();
  });
});

describe("cleanUpBeforeSignOut", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("clears the in-memory and session caches too", async () => {
    vi.stubGlobal("navigator", {});

    await cleanUpBeforeSignOut();

    expect(clearCache).toHaveBeenCalled();
  });
});
