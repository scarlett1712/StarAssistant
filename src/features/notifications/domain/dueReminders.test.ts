import { describe, expect, it } from "vitest";
import { getApiTranslator } from "@/shared/i18n/apiTranslator";
import { reminderWindows, selectDueReminders, vietnamClock, waterLogsSince, waterSlotClocks, type ReminderCandidates } from "./dueReminders";

// 2026-03-10 at 08:30 in Vietnam.
const NOW = new Date("2026-03-10T01:30:00Z");

const t = getApiTranslator();

const empty: ReminderCandidates = { tasks: [], events: [], waterSlots: [], waterLogs: [] };

describe("reminderWindows", () => {
  it("covers tasks due from 30 minutes ago to 15 minutes ahead, events ±15 minutes", () => {
    const { task, event } = reminderWindows(NOW);
    const min = 60 * 1000;
    expect(NOW.getTime() - task.start.getTime()).toBe(30 * min);
    expect(task.end.getTime() - NOW.getTime()).toBe(15 * min);
    expect(NOW.getTime() - event.start.getTime()).toBe(15 * min);
    expect(event.end.getTime() - NOW.getTime()).toBe(15 * min);
  });
});

describe("waterSlotClocks", () => {
  it("lists every Vietnam minute of the last 30 minutes up to now", () => {
    const clocks = waterSlotClocks(NOW);
    expect(clocks).toHaveLength(31);
    expect(clocks[0]).toEqual({ day: "2026-03-10", time: "08:00" });
    expect(clocks.at(-1)).toEqual({ day: "2026-03-10", time: "08:30" });
  });
});

describe("vietnamClock", () => {
  it("converts UTC to Asia/Ho_Chi_Minh day and HH:mm", () => {
    expect(vietnamClock(NOW)).toEqual({ day: "2026-03-10", time: "08:30" });
  });

  it("rolls over to the next day after 17:00 UTC", () => {
    expect(vietnamClock(new Date("2026-03-10T17:05:00Z"))).toEqual({ day: "2026-03-11", time: "00:05" });
  });
});

describe("selectDueReminders", () => {
  it("builds task reminders and skips tasks without due date", () => {
    const dueAt = new Date("2026-03-10T01:25:00Z");
    const reminders = selectDueReminders(NOW, {
      ...empty,
      tasks: [
        { id: "t1", userId: "u1", title: "Nộp báo cáo", dueAt },
        { id: "t2", userId: "u1", title: "Không hạn", dueAt: null },
      ],
    }, t);

    expect(reminders).toEqual([
      {
        kind: "task",
        userId: "u1",
        key: `task_t1_${dueAt.getTime()}`,
        push: { title: "Nhắc nhở công việc ⭐", body: 'Đã đến hạn: "Nộp báo cáo"', url: "/calendar" },
        notice: { title: "Nhắc nhở công việc", message: 'Đã đến hạn: "Nộp báo cáo"' },
      },
    ]);
  });

  it("includes recurring event instances inside the window only, formatted in Vietnam time", () => {
    const reminders = selectDueReminders(NOW, {
      ...empty,
      events: [
        {
          id: "e1",
          userId: "u1",
          title: "Họp",
          // Daily at 08:50 in Vietnam, outside the 08:15–08:45 window.
          startAt: new Date("2026-03-01T01:50:00Z"),
          endAt: new Date("2026-03-01T02:50:00Z"),
          recurrence: "DAILY",
        },
        {
          id: "e2",
          userId: "u2",
          title: "Tập thể dục",
          // Daily at 08:20 in Vietnam, within the 08:15–08:45 window.
          startAt: new Date("2026-03-01T01:20:00Z"),
          endAt: new Date("2026-03-01T02:00:00Z"),
          recurrence: "DAILY",
        },
      ],
    }, t);

    expect(reminders).toHaveLength(1);
    expect(reminders[0]).toMatchObject({
      kind: "event",
      userId: "u2",
      key: `event_e2_${new Date("2026-03-10T01:20:00Z").getTime()}`,
      push: { title: "Sự kiện sắp diễn ra ⭐", body: 'Lúc 08:20: "Tập thể dục"', url: "/calendar" },
    });
  });

  it("only reminds about one-off events that start inside the window", () => {
    const event = (id: string, startAt: string) => ({
      id,
      userId: "u1",
      title: id,
      startAt: new Date(startAt),
      endAt: new Date(new Date(startAt).getTime() + 3600_000),
      recurrence: null,
    });
    const reminders = selectDueReminders(NOW, {
      ...empty,
      events: [
        event("past", "2026-01-01T01:20:00Z"),
        event("future", "2026-04-10T01:20:00Z"),
        event("now", "2026-03-10T01:20:00Z"),
      ],
    }, t);

    expect(reminders.map((r) => r.key)).toEqual([`event_now_${new Date("2026-03-10T01:20:00Z").getTime()}`]);
  });

  it("reminds water slots that fell anywhere inside the look-back window, keyed by their Vietnam day", () => {
    // At 00:05 on March 11 in Vietnam, the window extends back to 23:35 on March 10.
    const now = new Date("2026-03-10T17:05:00Z");
    const reminders = selectDueReminders(now, {
      ...empty,
      waterSlots: [
        { id: "late", userId: "u1", slotTime: "23:55", amountMl: 100 },
        { id: "early", userId: "u1", slotTime: "00:00", amountMl: 100 },
        { id: "later", userId: "u1", slotTime: "00:10", amountMl: 100 },
      ],
    }, t);
    expect(reminders.map((r) => r.key)).toEqual(["water_late_2026-03-10_23:55", "water_early_2026-03-11_00:00"]);
  });

  it("matches water slots against the current Vietnam HH:mm", () => {
    const reminders = selectDueReminders(NOW, {
      ...empty,
      waterSlots: [
        { id: "w1", userId: "u1", slotTime: "08:30", amountMl: 250 },
        { id: "w2", userId: "u1", slotTime: "09:00", amountMl: 250 },
      ],
    }, t);

    expect(reminders).toEqual([
      {
        kind: "water",
        userId: "u1",
        key: "water_w1_2026-03-10_08:30",
        push: {
          title: "Nhắc nhở uống nước ⭐",
          body: "Đã đến giờ uống nước: 250ml (08:30) 💧",
          url: "/nutrition",
        },
        notice: { title: "Nhắc nhở uống nước", message: "Đến giờ uống nước: 250ml (08:30)" },
      },
    ]);
  });

  it("orders reminders as tasks, events, then water", () => {
    const kinds = selectDueReminders(NOW, {
      tasks: [{ id: "t", userId: "u", title: "T", dueAt: NOW }],
      events: [
        {
          id: "e",
          userId: "u",
          title: "E",
          startAt: NOW,
          endAt: NOW,
          recurrence: "DAILY",
        },
      ],
      waterSlots: [{ id: "w", userId: "u", slotTime: "08:30", amountMl: 100 }],
      waterLogs: [],
    }, t).map((r) => r.kind);

    expect(kinds).toEqual(["task", "event", "water"]);
  });

  it("skips a water slot when the user already drank during that Vietnam hour", () => {
    const reminders = selectDueReminders(NOW, {
      ...empty,
      waterSlots: [
        { id: "w1", userId: "u1", slotTime: "08:15", amountMl: 250 },
        { id: "w2", userId: "u2", slotTime: "08:15", amountMl: 250 },
      ],
      // User u1 drank at 08:05 in Vietnam. User u2's 07:55 log is in a different hour, and another user's log does not count.
      waterLogs: [
        { userId: "u1", loggedAt: new Date("2026-03-10T01:05:00Z") },
        { userId: "u2", loggedAt: new Date("2026-03-10T00:55:00Z") },
      ],
    }, t);
    expect(reminders.map((r) => r.userId)).toEqual(["u2"]);
  });

  it("looks far enough back for water logs of the slot hour", () => {
    // The earliest eligible slot is 08:00. Fetch logs starting in the 07:00 hour.
    expect(waterLogsSince(NOW).getTime()).toBeLessThanOrEqual(new Date("2026-03-10T00:30:00Z").getTime());
  });
});

describe("reminders for repeating tasks", async () => {
  const { getApiTranslator } = await import("@/shared/i18n/apiTranslator");
  const { selectDueReminders } = await import("./dueReminders");
  const t = getApiTranslator();
  const NOW = new Date("2026-12-10T02:00:00Z"); // 09:00 in Vietnam.
  const empty = { events: [], waterSlots: [], waterLogs: [] };

  it("reminds at a later occurrence of a daily task whose first deadline was long ago", () => {
    const task = {
      id: "t1",
      userId: "u1",
      title: "Uống vitamin",
      dueAt: new Date("2026-12-01T02:00:00Z"), // First deadline: nine days earlier, the same time of day.
      recurrence: "DAILY",
      recurrenceEnd: null,
    };

    const reminders = selectDueReminders(NOW, { ...empty, tasks: [task] }, t);

    expect(reminders).toHaveLength(1);
    expect(reminders[0].key).toBe(`task_t1_${NOW.getTime()}`);
  });

  it("gives every occurrence its own key, so one delivered reminder never blocks the next day's", () => {
    const task = { id: "t1", userId: "u1", title: "x", dueAt: new Date("2026-12-01T02:00:00Z"), recurrence: "DAILY" };
    const today = selectDueReminders(NOW, { ...empty, tasks: [task] }, t)[0].key;
    const tomorrow = selectDueReminders(new Date(NOW.getTime() + 24 * 3_600_000), { ...empty, tasks: [task] }, t)[0].key;

    expect(today).not.toBe(tomorrow);
  });

  it("does not remind when no occurrence falls in the window", () => {
    const task = { id: "t1", userId: "u1", title: "x", dueAt: new Date("2026-12-01T05:00:00Z"), recurrence: "DAILY" };

    expect(selectDueReminders(NOW, { ...empty, tasks: [task] }, t)).toEqual([]);
  });

  it("stops after the repeat end date", () => {
    const task = {
      id: "t1",
      userId: "u1",
      title: "x",
      dueAt: new Date("2026-12-01T02:00:00Z"),
      recurrence: "DAILY",
      recurrenceEnd: new Date("2026-12-05T00:00:00Z"),
    };

    expect(selectDueReminders(NOW, { ...empty, tasks: [task] }, t)).toEqual([]);
  });

  it("repeats weekly and monthly tasks too", () => {
    const weekly = { id: "w", userId: "u1", title: "x", dueAt: new Date("2026-11-26T02:00:00Z"), recurrence: "WEEKLY" };
    const monthly = { id: "m", userId: "u1", title: "x", dueAt: new Date("2026-11-10T02:00:00Z"), recurrence: "MONTHLY" };

    const keys = selectDueReminders(NOW, { ...empty, tasks: [weekly, monthly] }, t).map((r) => r.key);

    expect(keys).toEqual([`task_w_${NOW.getTime()}`, `task_m_${NOW.getTime()}`]);
  });

  it("still handles a single task by its deadline", () => {
    const single = { id: "s", userId: "u1", title: "x", dueAt: new Date(NOW.getTime() + 5 * 60_000), recurrence: null };

    expect(selectDueReminders(NOW, { ...empty, tasks: [single] }, t).map((r) => r.key)).toEqual([
      `task_s_${NOW.getTime() + 5 * 60_000}`,
    ]);
  });
});

describe("respectNotificationPreferences", async () => {
  const { respectNotificationPreferences } = await import("./dueReminders");
  const reminder = (userId: string) => ({
    kind: "water" as const,
    userId,
    key: `k_${userId}`,
    push: { title: "t", body: "b", url: "/" },
    notice: { title: "t", message: "m" },
  });
  const on = { notificationsEnabled: true, quietHoursEnabled: false, quietStart: "23:00", quietEnd: "07:00" };
  // 02:00 UTC is 09:00 in Vietnam. 17:00 UTC is 00:00 the next day in Vietnam.
  const morningVn = new Date("2026-12-10T02:00:00Z");
  const midnightVn = new Date("2026-12-10T17:00:00Z");

  it("drops reminders for a user who turned notifications off", () => {
    const result = respectNotificationPreferences([reminder("a"), reminder("b")], new Map([["a", { ...on, notificationsEnabled: false }]]), morningVn);

    expect(result.map((r) => r.userId)).toEqual(["b"]);
  });

  it("treats a user who never saved settings as having notifications on", () => {
    expect(respectNotificationPreferences([reminder("a")], new Map(), morningVn)).toHaveLength(1);
  });

  it("holds reminders back during quiet hours, reading the clock in Vietnam time and not the server's UTC", () => {
    const quiet = new Map([["a", { ...on, quietHoursEnabled: true }]]);

    // 17:00 UTC looks like early evening to a UTC server, but it is midnight for the user: inside 23:00-07:00.
    expect(respectNotificationPreferences([reminder("a")], quiet, midnightVn)).toEqual([]);
    // 02:00 UTC is 09:00 for the user: outside the quiet hours.
    expect(respectNotificationPreferences([reminder("a")], quiet, morningVn)).toHaveLength(1);
  });

  it("ignores the quiet hours when they are switched off", () => {
    const off = new Map([["a", { ...on, quietHoursEnabled: false }]]);

    expect(respectNotificationPreferences([reminder("a")], off, midnightVn)).toHaveLength(1);
  });

  it("applies each user's own preferences", () => {
    const prefs = new Map([
      ["quiet", { ...on, quietHoursEnabled: true }],
      ["open", on],
    ]);

    expect(respectNotificationPreferences([reminder("quiet"), reminder("open")], prefs, midnightVn).map((r) => r.userId)).toEqual(["open"]);
  });
});
