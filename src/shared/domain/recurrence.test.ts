import { describe, expect, it } from "vitest";
import {
  expandSeries,
  generateRecurringInstances,
  generateRecurringTaskInstances,
  getNextRecurrenceDate,
} from "@/shared/domain/recurrence";

describe("recurrence.ts", () => {
  it("computes next recurrence dates correctly", () => {
    const base = new Date(2026, 0, 1);
    expect(getNextRecurrenceDate(base, "DAILY").getDate()).toBe(2);
    expect(getNextRecurrenceDate(base, "WEEKLY").getDate()).toBe(8);
    expect(getNextRecurrenceDate(base, "MONTHLY").getMonth()).toBe(1);
    expect(getNextRecurrenceDate(base, "NONE")).toEqual(base);
  });

  it("returns single event if recurrence is NONE or missing", () => {
    const event = {
      id: "ev-1",
      startAt: new Date(2026, 0, 1, 10, 0),
      endAt: new Date(2026, 0, 1, 11, 0),
      recurrence: "NONE",
    };
    const instances = generateRecurringInstances(
      event,
      new Date(2026, 0, 1),
      new Date(2026, 0, 31)
    );
    expect(instances.length).toBe(1);
    expect(instances[0].id).toBe("ev-1");
  });

  it("generates daily recurring instances within time window", () => {
    const event = {
      id: "ev-daily",
      startAt: new Date(2026, 0, 1, 10, 0),
      endAt: new Date(2026, 0, 1, 11, 0),
      recurrence: "DAILY",
      recurrenceEnd: new Date(2026, 0, 5, 23, 59),
    };
    const instances = generateRecurringInstances(
      event,
      new Date(2026, 0, 1),
      new Date(2026, 0, 10)
    );
    expect(instances.length).toBe(5);
    expect(instances[0].originalId).toBe("ev-daily");
    expect(instances[0].id).toContain("_rec_");
  });

  it("generates recurring task instances correctly", () => {
    const task = {
      id: "task-weekly",
      title: "Weekly report",
      dueAt: new Date(2026, 0, 1, 9, 0),
      recurrence: "WEEKLY",
      recurrenceEnd: new Date(2026, 0, 22, 23, 59, 59),
    };
    const instances = generateRecurringTaskInstances(
      task,
      new Date(2026, 0, 1),
      new Date(2026, 0, 31)
    );
    expect(instances.length).toBe(4);
    expect(instances[0].originalId).toBe("task-weekly");
    expect(instances[0].completed).toBe(false);
  });
});

describe("fast-forwarding long-running series", () => {
  it("yields the same daily instances as stepping one day at a time, without iterating from the series start", async () => {
    const { generateRecurringInstances } = await import("./recurrence");
    const event = {
      id: "e",
      startAt: new Date("1990-01-01T09:00:00Z"),
      endAt: new Date("1990-01-01T10:00:00Z"),
      recurrence: "DAILY",
      recurrenceEnd: new Date("2030-01-01T00:00:00Z"),
    };
    const windowStart = new Date("2026-03-10T00:00:00Z");
    const windowEnd = new Date("2026-03-12T23:59:59Z");
    const ids = generateRecurringInstances(event, windowStart, windowEnd).map((i) => i.startAt.toISOString());
    expect(ids).toEqual(["2026-03-10T09:00:00.000Z", "2026-03-11T09:00:00.000Z", "2026-03-12T09:00:00.000Z"]);
  });

  it("keeps weekly instances aligned to the series weekday", async () => {
    const { generateRecurringTaskInstances } = await import("./recurrence");
    const task = { id: "t", dueAt: new Date("2000-01-03T08:00:00Z"), recurrence: "WEEKLY", recurrenceEnd: null };
    const instances = generateRecurringTaskInstances(task, new Date("2026-03-01T00:00:00Z"), new Date("2026-03-15T00:00:00Z"));
    expect(instances.map((i) => i.dueAt.toISOString())).toEqual(["2026-03-02T08:00:00.000Z", "2026-03-09T08:00:00.000Z"]);
  });
});

describe("monthly recurrence on the Vietnam calendar", () => {
  it("keeps an early-morning (VN) event on the same day of month even though the server runs UTC", async () => {
    const { generateRecurringInstances } = await import("./recurrence");
    // 05:00 on the first day of a month in Vietnam is 22:00 UTC on the final day of the previous month.
    const event = {
      id: "m",
      startAt: new Date("2026-02-28T22:00:00Z"),
      endAt: new Date("2026-02-28T23:00:00Z"),
      recurrence: "MONTHLY",
      recurrenceEnd: new Date("2026-06-01T00:00:00Z"),
    };
    const starts = generateRecurringInstances(event, new Date("2026-02-01T00:00:00Z"), new Date("2026-06-01T00:00:00Z")).map((i) =>
      new Date(i.startAt).toISOString(),
    );
    expect(starts).toEqual([
      "2026-02-28T22:00:00.000Z",
      "2026-03-31T22:00:00.000Z",
      "2026-04-30T22:00:00.000Z",
      "2026-05-31T22:00:00.000Z",
    ]);
  });
});

describe("monthly recurrence does not drift after a short month", () => {
  // 09:00 in Vietnam is 02:00 UTC. The 31st exists in January, March, May, July, August, October and December.
  const event = (startAt: string, recurrenceEnd: string) => ({
    id: "m",
    startAt: new Date(startAt),
    endAt: new Date(new Date(startAt).getTime() + 3_600_000),
    recurrence: "MONTHLY",
    recurrenceEnd: new Date(recurrenceEnd),
  });
  const starts = async (e: ReturnType<typeof event>, from: string, to: string) => {
    const { generateRecurringInstances } = await import("./recurrence");
    return generateRecurringInstances(e, new Date(from), new Date(to)).map((i) => new Date(i.startAt).toISOString());
  };

  it("returns to the 31st after February instead of staying on the 28th for ever", async () => {
    const result = await starts(event("2026-01-31T02:00:00Z", "2026-12-31T12:00:00Z"), "2026-01-01T00:00:00Z", "2026-12-31T23:00:00Z");

    expect(result).toEqual([
      "2026-01-31T02:00:00.000Z",
      "2026-02-28T02:00:00.000Z", // February has no 31st: the last day.
      "2026-03-31T02:00:00.000Z", // back on the 31st.
      "2026-04-30T02:00:00.000Z", // April has no 31st: the last day.
      "2026-05-31T02:00:00.000Z",
      "2026-06-30T02:00:00.000Z",
      "2026-07-31T02:00:00.000Z",
      "2026-08-31T02:00:00.000Z",
      "2026-09-30T02:00:00.000Z",
      "2026-10-31T02:00:00.000Z",
      "2026-11-30T02:00:00.000Z",
      "2026-12-31T02:00:00.000Z",
    ]);
  });

  it("handles the 29th and 30th the same way, including a leap year", async () => {
    const jan29 = await starts(event("2028-01-29T02:00:00Z", "2028-04-29T12:00:00Z"), "2028-01-01T00:00:00Z", "2028-04-30T00:00:00Z");
    expect(jan29).toEqual([
      "2028-01-29T02:00:00.000Z",
      "2028-02-29T02:00:00.000Z", // 2028 is a leap year, so the 29th exists.
      "2028-03-29T02:00:00.000Z",
      "2028-04-29T02:00:00.000Z",
    ]);

    const jan30 = await starts(event("2026-01-30T02:00:00Z", "2026-04-30T12:00:00Z"), "2026-01-01T00:00:00Z", "2026-04-30T23:00:00Z");
    expect(jan30).toEqual([
      "2026-01-30T02:00:00.000Z",
      "2026-02-28T02:00:00.000Z",
      "2026-03-30T02:00:00.000Z",
      "2026-04-30T02:00:00.000Z",
    ]);
  });

  it("gives the same dates whichever window the calendar asks for", async () => {
    const e = event("2026-01-31T02:00:00Z", "2026-12-31T12:00:00Z");
    const fullYear = await starts(e, "2026-01-01T00:00:00Z", "2026-12-31T23:00:00Z");
    // A view that opens in April must still show the 31st in May, not a date drifted by an earlier February.
    const fromApril = await starts(e, "2026-04-01T00:00:00Z", "2026-06-30T23:00:00Z");

    expect(fromApril).toEqual(fullYear.filter((d) => d >= "2026-04-01T" && d <= "2026-06-30T23"));
    expect(fromApril).toContain("2026-05-31T02:00:00.000Z");
  });

  it("does not change a series that starts on a day every month has", async () => {
    const result = await starts(event("2026-01-15T02:00:00Z", "2026-04-15T12:00:00Z"), "2026-01-01T00:00:00Z", "2026-04-30T00:00:00Z");
    expect(result).toEqual(["2026-01-15T02:00:00.000Z", "2026-02-15T02:00:00.000Z", "2026-03-15T02:00:00.000Z", "2026-04-15T02:00:00.000Z"]);
  });
});

describe("expandSeries", () => {
  const window = { start: new Date(2026, 0, 1), end: new Date(2026, 0, 3, 23) };

  it("returns a non-recurring item as is", () => {
    const item = { id: "x", at: new Date(2026, 0, 1), recurrence: "NONE" };
    expect(expandSeries(item, (i) => i.at, () => ({}), window)).toEqual([item]);
  });

  it("builds ids from the series id and lets the caller set per-instance fields", () => {
    const item = { id: "x", at: new Date(2026, 0, 1, 9), recurrence: "DAILY", recurrenceEnd: null };
    const instances = expandSeries(item, (i) => i.at, (_, start) => ({ at: start }), window);
    expect(instances.map((i) => [i.id, i.at, i.originalId, i.isRecurringInstance])).toEqual(
      [1, 2, 3].map((d) => {
        const at = new Date(2026, 0, d, 9);
        return [`x_rec_${at.getTime()}`, at, "x", true];
      }),
    );
  });

  it("tasks start at createdAt without a due date; events keep their duration", () => {
    const task = { id: "t", dueAt: null, createdAt: new Date(2026, 0, 2, 8), recurrence: "DAILY" };
    expect(generateRecurringTaskInstances(task, window.start, window.end).map((i) => i.dueAt)).toEqual([
      new Date(2026, 0, 2, 8),
      new Date(2026, 0, 3, 8),
    ]);
    const event = { id: "e", startAt: new Date(2026, 0, 3, 9), endAt: new Date(2026, 0, 3, 11), recurrence: "WEEKLY" };
    expect(generateRecurringInstances(event, window.start, window.end)).toMatchObject([
      { startAt: new Date(2026, 0, 3, 9), endAt: new Date(2026, 0, 3, 11) },
    ]);
  });
});

describe("custom weekly weekdays recurrence (WEEKLY:days)", () => {
  it("expands only matching weekdays in Vietnam timezone", () => {
    // 2026-03-02 is Monday in Vietnam. 09:00 VN = 02:00 UTC.
    const event = {
      id: "ev-mwf",
      startAt: new Date("2026-03-02T02:00:00Z"),
      endAt: new Date("2026-03-02T03:00:00Z"),
      recurrence: "WEEKLY:1,3,5", // Mon, Wed, Fri
      recurrenceEnd: new Date("2026-03-10T16:59:59Z"),
    };
    const starts = generateRecurringInstances(
      event,
      new Date("2026-03-01T00:00:00Z"),
      new Date("2026-03-15T00:00:00Z"),
    ).map((i) => new Date(i.startAt).toISOString());

    expect(starts).toEqual([
      "2026-03-02T02:00:00.000Z", // Mon
      "2026-03-04T02:00:00.000Z", // Wed
      "2026-03-06T02:00:00.000Z", // Fri
      "2026-03-09T02:00:00.000Z", // Mon
    ]);
  });

  it("handles early-morning Vietnam times (01:00 VN = 18:00 UTC previous day) using Vietnam weekday", () => {
    // 2026-03-02 01:00 VN (Monday) = 2026-03-01T18:00:00Z (Sunday in UTC)
    const event = {
      id: "ev-early",
      startAt: new Date("2026-03-01T18:00:00Z"),
      endAt: new Date("2026-03-01T19:00:00Z"),
      recurrence: "WEEKLY:1,4", // Mon, Thu in Vietnam
      recurrenceEnd: new Date("2026-03-06T00:00:00Z"),
    };
    const starts = generateRecurringInstances(
      event,
      new Date("2026-03-01T00:00:00Z"),
      new Date("2026-03-07T00:00:00Z"),
    ).map((i) => new Date(i.startAt).toISOString());

    expect(starts).toEqual([
      "2026-03-01T18:00:00.000Z", // Mon 01:00 VN
      "2026-03-04T18:00:00.000Z", // Thu 01:00 VN
    ]);
  });

  it("computes next occurrence across selected weekdays including wrap-around to next week", () => {
    // 2026-03-02T02:00:00Z = Mon 09:00 VN
    const mon = new Date("2026-03-02T02:00:00Z");
    const wed = getNextRecurrenceDate(mon, "WEEKLY:1,3,5");
    expect(wed.toISOString()).toBe("2026-03-04T02:00:00.000Z");
    const fri = getNextRecurrenceDate(wed, "WEEKLY:1,3,5");
    expect(fri.toISOString()).toBe("2026-03-06T02:00:00.000Z");
    const nextMon = getNextRecurrenceDate(fri, "WEEKLY:1,3,5");
    expect(nextMon.toISOString()).toBe("2026-03-09T02:00:00.000Z");
  });
});
