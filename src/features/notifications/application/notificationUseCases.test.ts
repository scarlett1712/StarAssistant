import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../infrastructure/notificationRepository", () => ({
  notificationRepository: {
    upsertSubscription: vi.fn(async () => ({ id: "sub1" })),
    deleteSubscription: vi.fn(),
    deleteAllSubscriptions: vi.fn(),
    countSubscriptions: vi.fn(async () => 0),
    findSubscription: vi.fn(async () => null),
    findReminderCandidates: vi.fn(),
    claimReminderKeys: vi.fn(async (keys: string[]) => new Set(keys)),
    releaseReminderKeys: vi.fn(async () => undefined),
    findNotificationPreferences: vi.fn(async () => []),
    pruneSentReminders: vi.fn(),
  },
}));
vi.mock("@/shared/infrastructure/sharedRateLimiter", () => ({ pruneRateLimits: vi.fn(async () => 0) }));
vi.mock("@/shared/infrastructure/webpush", () => ({
  sendPushToUser: vi.fn(async () => ({ sent: 1, failed: 0, total: 1 })),
  getVapidPublicKey: vi.fn(() => ""),
}));

import { pruneRateLimits } from "@/shared/infrastructure/sharedRateLimiter";
import { sendPushToUser } from "@/shared/infrastructure/webpush";
import { notificationRepository } from "../infrastructure/notificationRepository";
import { registerSubscriptionSchema, testPushSchema, unregisterSubscriptionSchema } from "./notificationSchemas";
import {
  registerPushSubscription,
  runReminderCron,
  sendTestPush,
  syncUserReminders,
  unregisterPushSubscription,
} from "./notificationUseCases";

const NOW = new Date("2026-03-10T01:30:00Z"); // 08:30 in Vietnam.

describe("runReminderCron", () => {
  beforeEach(() => vi.clearAllMocks());

  it("queries candidates for the current window and Vietnam time, pushes each reminder and counts them", async () => {
    vi.mocked(sendPushToUser).mockRejectedValueOnce(new Error("push down"));
    vi.mocked(notificationRepository.findReminderCandidates).mockResolvedValue({
      tasks: [{ id: "t1", userId: "u1", title: "Việc", dueAt: NOW }],
      events: [],
      waterSlots: [
        { id: "w1", userId: "u2", slotTime: "08:30", amountMl: 200 },
        { id: "w2", userId: "u3", slotTime: "08:30", amountMl: 300 },
      ],
      waterLogs: [],
    });

    const result = await runReminderCron(NOW);

    const [windows, slotTimes, , userId] = vi.mocked(notificationRepository.findReminderCandidates).mock.calls[0];
    // Every minute from 08:00 through 08:30 in Vietnam.
    expect(slotTimes[0]).toBe("08:00");
    expect(slotTimes.at(-1)).toBe("08:30");
    expect(slotTimes).toHaveLength(31);
    expect(windows.task.start.getTime()).toBe(NOW.getTime() - 30 * 60 * 1000);
    expect(userId).toBeUndefined();
    expect(sendPushToUser).toHaveBeenCalledTimes(3);
    expect(sendPushToUser).toHaveBeenCalledWith("u2", {
      title: "Nhắc nhở uống nước ⭐",
      body: "Đã đến giờ uống nước: 200ml (08:30) 💧",
      data: { url: "/nutrition" },
    });
    // A failed push still counts toward the total and does not interrupt the cron job.
    expect(result).toEqual({
      success: true,
      timestamp: NOW.toISOString(),
      currentTimeStr: "08:30",
      processed: { tasks: 1, events: 0, water: 2 },
    });
  });
});

describe("runReminderCron rate limit housekeeping", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(notificationRepository.findReminderCandidates).mockResolvedValue({ tasks: [], events: [], waterSlots: [], waterLogs: [] });
  });

  it("removes expired rate limit counters on every run", async () => {
    await runReminderCron(NOW);

    expect(pruneRateLimits).toHaveBeenCalledWith(2 * 24 * 60 * 60 * 1000, NOW);
  });

  it("still completes the run when cleaning the counters fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(pruneRateLimits).mockRejectedValueOnce(new Error("db down"));

    await expect(runReminderCron(NOW)).resolves.toMatchObject({ success: true });
  });
});

describe("runReminderCron de-duplication", () => {
  beforeEach(() => vi.clearAllMocks());

  it("only pushes reminders that were not sent before and prunes old marks", async () => {
    vi.mocked(notificationRepository.findReminderCandidates).mockResolvedValue({
      tasks: [
        { id: "t1", userId: "u1", title: "A", dueAt: NOW },
        { id: "t2", userId: "u1", title: "B", dueAt: NOW },
      ],
      events: [],
      waterSlots: [],
      waterLogs: [],
    });
    vi.mocked(notificationRepository.claimReminderKeys).mockResolvedValueOnce(new Set([`task_t2_${NOW.getTime()}`]));

    const result = await runReminderCron(NOW);

    expect(sendPushToUser).toHaveBeenCalledTimes(1);
    expect(vi.mocked(sendPushToUser).mock.calls[0][1].body).toContain("B");
    expect(result.processed).toEqual({ tasks: 1, events: 0, water: 0 });
    expect(notificationRepository.pruneSentReminders).toHaveBeenCalledWith(new Date(NOW.getTime() - 2 * 24 * 60 * 60 * 1000));
  });
});

describe("push subscription & test push", () => {
  beforeEach(() => vi.clearAllMocks());

  it("unregister without endpoint is a no-op", async () => {
    await expect(unregisterPushSubscription("u1", unregisterSubscriptionSchema.parse(null))).resolves.toEqual({
      success: true,
    });
    expect(notificationRepository.deleteSubscription).not.toHaveBeenCalled();
  });

  it("unregister deletes only the caller's subscription", async () => {
    await unregisterPushSubscription("u1", unregisterSubscriptionSchema.parse({ endpoint: "https://e" }));
    expect(notificationRepository.deleteSubscription).toHaveBeenCalledWith("u1", "https://e");
  });

  it("test push only targets the authenticated user and falls back to default texts", async () => {
    await sendTestPush("u1", testPushSchema.parse({ title: "", message: 42 }));
    expect(sendPushToUser).toHaveBeenCalledWith("u1", {
      title: "Little Star Thông Báo Thử ⭐",
      body: "Thông báo thử nghiệm Web Push hoạt động tuyệt vời! 🎉",
      data: { url: "/dashboard" },
    });
  });

  it("test push reports how many devices received it", async () => {
    vi.mocked(sendPushToUser).mockResolvedValueOnce({ sent: 2, failed: 1, total: 3 });
    const result = await sendTestPush("u1", testPushSchema.parse({}));
    expect(result).toMatchObject({ success: true, sent: 2, total: 3 });
    expect(result.message).toContain("2/3");
  });

  it("test push fails clearly without devices or when every send fails", async () => {
    vi.mocked(sendPushToUser).mockResolvedValueOnce({ sent: 0, failed: 0, total: 0 });
    await expect(sendTestPush("u1", testPushSchema.parse({}))).rejects.toMatchObject({ status: 400 });
    vi.mocked(sendPushToUser).mockResolvedValueOnce({ sent: 0, failed: 2, total: 2 });
    await expect(sendTestPush("u1", testPushSchema.parse({}))).rejects.toMatchObject({ status: 502 });
  });
});

describe("syncUserReminders", () => {
  beforeEach(() => vi.clearAllMocks());

  it("only looks at the signed-in user's reminders and does not prune the shared log", async () => {
    vi.mocked(notificationRepository.findReminderCandidates).mockResolvedValue({
      tasks: [{ id: "t1", userId: "u1", title: "A", dueAt: NOW }],
      events: [],
      waterSlots: [],
      waterLogs: [],
    });
    const result = await syncUserReminders("u1", NOW);
    expect(vi.mocked(notificationRepository.findReminderCandidates).mock.calls[0][3]).toBe("u1");
    expect(result.processed).toEqual({ tasks: 1, events: 0, water: 0 });
    expect(notificationRepository.pruneSentReminders).not.toHaveBeenCalled();
  });
});

describe("registerSubscriptionSchema", () => {
  const key = (bytes: number) => Buffer.alloc(bytes, 7).toString("base64url");
  const valid = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: key(65), auth: key(16) } };

  it("accepts a real-looking subscription", () => {
    expect(registerSubscriptionSchema.parse(valid)).toEqual(valid);
  });

  it.each([
    ["an internal address", "https://127.0.0.1:8080/admin"],
    ["a cloud metadata address", "https://169.254.169.254/latest/meta-data/"],
    ["an unknown host", "https://attacker.example.com/collect"],
    ["plain http", "http://fcm.googleapis.com/fcm/send/abc"],
    ["an empty endpoint", ""],
  ])("rejects an endpoint that is %s, so the server never contacts it", (_name, endpoint) => {
    expect(() => registerSubscriptionSchema.parse({ ...valid, endpoint })).toThrow("notifications.invalidSubscription");
  });

  it("rejects keys of the wrong size", () => {
    expect(() => registerSubscriptionSchema.parse({ ...valid, keys: { p256dh: "x", auth: key(16) } })).toThrow(
      "notifications.invalidSubscription",
    );
    expect(() => registerSubscriptionSchema.parse({ ...valid, keys: { p256dh: key(65), auth: key(40) } })).toThrow(
      "notifications.invalidSubscription",
    );
  });

  it("rejects a missing body or missing keys", () => {
    expect(() => registerSubscriptionSchema.parse(null)).toThrow("notifications.invalidSubscription");
    expect(() => registerSubscriptionSchema.parse({ endpoint: valid.endpoint })).toThrow("notifications.invalidSubscription");
  });
});

describe("registerPushSubscription limits", () => {
  const input = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "k", auth: "a" } };
  beforeEach(() => vi.clearAllMocks());

  it("registers a first device", async () => {
    await expect(registerPushSubscription("u1", input)).resolves.toMatchObject({ success: true });
    expect(notificationRepository.upsertSubscription).toHaveBeenCalledWith("u1", input.endpoint, input.keys);
  });

  it("refuses an eleventh device instead of letting one account register endless endpoints", async () => {
    vi.mocked(notificationRepository.countSubscriptions).mockResolvedValue(10);

    await expect(registerPushSubscription("u1", input)).rejects.toMatchObject({
      status: 400,
      code: "notifications.tooManyDevices",
    });
    expect(notificationRepository.upsertSubscription).not.toHaveBeenCalled();
  });

  it("still lets an existing device re-register when the account is at the limit", async () => {
    vi.mocked(notificationRepository.countSubscriptions).mockResolvedValue(10);
    vi.mocked(notificationRepository.findSubscription).mockResolvedValue({ id: "sub1" });

    await expect(registerPushSubscription("u1", input)).resolves.toMatchObject({ success: true });
    expect(notificationRepository.upsertSubscription).toHaveBeenCalled();
  });
});

describe("unregisterPushSubscription all devices", () => {
  beforeEach(() => vi.clearAllMocks());

  it("removes every device of the signed-in user when asked, for example on sign-out", async () => {
    await unregisterPushSubscription("u1", unregisterSubscriptionSchema.parse({ all: true }));

    expect(notificationRepository.deleteAllSubscriptions).toHaveBeenCalledWith("u1");
    expect(notificationRepository.deleteSubscription).not.toHaveBeenCalled();
  });

  it("does not treat a string 'true' as a request to remove everything", async () => {
    await unregisterPushSubscription("u1", unregisterSubscriptionSchema.parse({ all: "true" }));

    expect(notificationRepository.deleteAllSubscriptions).not.toHaveBeenCalled();
  });
});

describe("reminder delivery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(notificationRepository.findReminderCandidates).mockResolvedValue({
      tasks: [{ id: "t1", userId: "u1", title: "A", dueAt: NOW }],
      events: [],
      waterSlots: [],
      waterLogs: [],
    });
  });

  it("gives a reminder another chance when delivery failed, instead of losing it", async () => {
    vi.mocked(sendPushToUser).mockResolvedValueOnce({ sent: 0, failed: 1, total: 1 });

    await syncUserReminders("u1", NOW);

    expect(notificationRepository.releaseReminderKeys).toHaveBeenCalledWith([`task_t1_${NOW.getTime()}`]);
  });

  it("gives it another chance when sending throws", async () => {
    vi.mocked(sendPushToUser).mockRejectedValueOnce(new Error("push service down"));

    await syncUserReminders("u1", NOW);

    expect(notificationRepository.releaseReminderKeys).toHaveBeenCalledWith([`task_t1_${NOW.getTime()}`]);
  });

  it("keeps a delivered reminder marked as sent", async () => {
    vi.mocked(sendPushToUser).mockResolvedValueOnce({ sent: 1, failed: 0, total: 1 });

    await syncUserReminders("u1", NOW);

    expect(notificationRepository.releaseReminderKeys).toHaveBeenCalledWith([]);
  });

  it("does not retry for ever when the user simply has no device registered", async () => {
    vi.mocked(sendPushToUser).mockResolvedValueOnce({ sent: 0, failed: 0, total: 0 });

    await syncUserReminders("u1", NOW);

    expect(notificationRepository.releaseReminderKeys).toHaveBeenCalledWith([]);
  });

  it("only releases the reminders that failed, not the ones that were delivered", async () => {
    vi.mocked(notificationRepository.findReminderCandidates).mockResolvedValue({
      tasks: [
        { id: "ok", userId: "u1", title: "A", dueAt: NOW },
        { id: "bad", userId: "u2", title: "B", dueAt: NOW },
      ],
      events: [],
      waterSlots: [],
      waterLogs: [],
    });
    vi.mocked(sendPushToUser)
      .mockResolvedValueOnce({ sent: 1, failed: 0, total: 1 })
      .mockResolvedValueOnce({ sent: 0, failed: 1, total: 1 });

    await runReminderCron(NOW);

    expect(notificationRepository.releaseReminderKeys).toHaveBeenCalledWith([`task_bad_${NOW.getTime()}`]);
  });

  it("still finishes when releasing for retry fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(sendPushToUser).mockResolvedValueOnce({ sent: 0, failed: 1, total: 1 });
    vi.mocked(notificationRepository.releaseReminderKeys).mockRejectedValueOnce(new Error("db down"));

    await expect(syncUserReminders("u1", NOW)).resolves.toMatchObject({ success: true });
  });
});

describe("reminders honour the user's settings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(notificationRepository.findReminderCandidates).mockResolvedValue({
      tasks: [
        { id: "on", userId: "u-on", title: "A", dueAt: NOW },
        { id: "off", userId: "u-off", title: "B", dueAt: NOW },
      ],
      events: [],
      waterSlots: [],
      waterLogs: [],
    });
  });

  it("does not send to a user who turned notifications off", async () => {
    vi.mocked(notificationRepository.findNotificationPreferences).mockResolvedValue([
      { userId: "u-off", notificationsEnabled: false, quietHoursEnabled: false, quietStart: "23:00", quietEnd: "07:00" },
    ]);

    const result = await runReminderCron(NOW);

    expect(sendPushToUser).toHaveBeenCalledTimes(1);
    expect(vi.mocked(sendPushToUser).mock.calls[0][0]).toBe("u-on");
    expect(result.processed.tasks).toBe(1);
  });

  it("claims only the reminders it will send, so a muted user's reminder is not marked as sent", async () => {
    vi.mocked(notificationRepository.findNotificationPreferences).mockResolvedValue([
      { userId: "u-off", notificationsEnabled: false, quietHoursEnabled: false, quietStart: "23:00", quietEnd: "07:00" },
    ]);

    await runReminderCron(NOW);

    const claimed = vi.mocked(notificationRepository.claimReminderKeys).mock.calls[0][0];
    expect(claimed).toEqual([`task_on_${NOW.getTime()}`]);
  });

  it("asks for the preferences of only the users that have a reminder due", async () => {
    await runReminderCron(NOW);

    expect(notificationRepository.findNotificationPreferences).toHaveBeenCalledWith(["u-on", "u-off"]);
  });
});
