import { describe, expect, it } from "vitest";
import { DEFAULT_EVENT_LAYOUT, getEventLayoutStyles } from "./calendarUtils";
import { HOUR_ROW_PX } from "./timeGrid";
import type { CalendarItem } from "./types";

// Tests run with TZ=UTC, so a local hour is the UTC hour.
const DAY = new Date("2026-03-04T00:00:00.000Z");

const item = (id: string, from: string, to: string, extra: Partial<CalendarItem> = {}): CalendarItem => ({
  id,
  title: id,
  startAt: `2026-03-04T${from}:00.000Z`,
  endAt: `2026-03-04T${to}:00.000Z`,
  allDay: false,
  notification: false,
  ...extra,
});

describe("getEventLayoutStyles: position", () => {
  it("places an event by its start time and length", () => {
    const layout = getEventLayoutStyles([item("a", "09:00", "11:00")], DAY);
    expect(layout.a).toEqual({ left: "0%", width: "98%", top: 9 * HOUR_ROW_PX, height: 2 * HOUR_ROW_PX, visible: true });
  });

  it("places minutes as a fraction of an hour row", () => {
    const layout = getEventLayoutStyles([item("a", "09:30", "10:30")], DAY);
    expect(layout.a.top).toBe(9.5 * HOUR_ROW_PX);
    expect(layout.a.height).toBe(HOUR_ROW_PX);
  });

  it("gives a very short event a minimum height of 15px so it can still be clicked", () => {
    const layout = getEventLayoutStyles([item("a", "09:00", "09:05")], DAY);
    // 5 minutes is a twelfth of a 50px row, about 4px, which would be too small to see.
    expect(layout.a.height).toBe(15);
  });

  it("draws an event with no end after its start as one hour long", () => {
    const layout = getEventLayoutStyles([item("a", "09:00", "09:00")], DAY);
    expect(layout.a.height).toBe(HOUR_ROW_PX);
  });

  it("starts at midnight an event that began on an earlier day", () => {
    const e = item("a", "00:00", "03:00", { startAt: "2026-03-03T22:00:00.000Z" });
    const layout = getEventLayoutStyles([e], DAY);
    expect(layout.a.top).toBe(0);
    expect(layout.a.height).toBe(3 * HOUR_ROW_PX);
  });

  it("runs to the end of the day an event that continues to the next day", () => {
    const e = item("a", "22:00", "23:00", { endAt: "2026-03-05T02:00:00.000Z" });
    const layout = getEventLayoutStyles([e], DAY);
    expect(layout.a.top).toBe(22 * HOUR_ROW_PX);
    expect(layout.a.height).toBe(2 * HOUR_ROW_PX);
  });

  it("draws a task as one hour from its deadline", () => {
    const task = item("t", "14:00", "14:00", { isTask: true, endAt: "2026-03-05T14:00:00.000Z" });
    const layout = getEventLayoutStyles([task], DAY);
    expect(layout.t.top).toBe(14 * HOUR_ROW_PX);
    expect(layout.t.height).toBe(HOUR_ROW_PX);
  });
});

describe("getEventLayoutStyles: overlapping events", () => {
  it("puts two overlapping events side by side, each half the width", () => {
    const layout = getEventLayoutStyles([item("a", "09:00", "11:00"), item("b", "10:00", "12:00")], DAY);
    expect(layout.a).toMatchObject({ left: "0%", width: "48%" });
    expect(layout.b).toMatchObject({ left: "50%", width: "48%" });
  });

  it("shares a column between events that do not overlap each other", () => {
    const layout = getEventLayoutStyles(
      [item("long", "09:00", "13:00"), item("short1", "09:00", "10:00"), item("short2", "11:00", "12:00")],
      DAY,
    );
    expect(layout.long.left).toBe("0%");
    expect(layout.short1.left).toBe("50%");
    expect(layout.short2.left).toBe("50%");
  });

  it("gives events that only touch (one ends as the next starts) the full width", () => {
    const layout = getEventLayoutStyles([item("a", "09:00", "10:00"), item("b", "10:00", "11:00")], DAY);
    expect(layout.a.width).toBe("98%");
    expect(layout.b.width).toBe("98%");
  });

  it("splits three at once into thirds", () => {
    const layout = getEventLayoutStyles([item("a", "09:00", "11:00"), item("b", "09:30", "11:00"), item("c", "10:00", "11:00")], DAY);
    expect(layout.a.left).toBe("0%");
    expect(layout.b.left).toBe(`${100 / 3}%`);
    expect(layout.c.left).toBe(`${200 / 3}%`);
    expect(layout.a.width).toBe(`${100 / 3 - 2}%`);
  });

  it("lays out separate clusters independently", () => {
    const layout = getEventLayoutStyles(
      [item("a", "08:00", "09:00"), item("b", "08:30", "09:30"), item("c", "15:00", "16:00")],
      DAY,
    );
    expect(layout.a.width).toBe("48%");
    expect(layout.c.width).toBe("98%");
  });

  it("puts the longer of two events that start together on the left", () => {
    const layout = getEventLayoutStyles([item("short", "09:00", "10:00"), item("long", "09:00", "12:00")], DAY);
    expect(layout.long.left).toBe("0%");
    expect(layout.short.left).toBe("50%");
  });
});

describe("getEventLayoutStyles: hidden hours", () => {
  it("removes the rows of hidden hours above an event", () => {
    const layout = getEventLayoutStyles([item("a", "09:00", "10:00")], DAY, [1, 2, 3]);
    expect(layout.a.top).toBe((9 - 3) * HOUR_ROW_PX);
  });

  it("counts only the visible hours in an event's height", () => {
    const layout = getEventLayoutStyles([item("a", "09:00", "12:00")], DAY, [10]);
    expect(layout.a.height).toBe(2 * HOUR_ROW_PX);
  });

  it("marks an event that starts in a hidden hour as not visible", () => {
    const layout = getEventLayoutStyles([item("a", "09:30", "10:30")], DAY, [9]);
    expect(layout.a.visible).toBe(false);
  });

  it("keeps an event visible when only a later hour is hidden", () => {
    expect(getEventLayoutStyles([item("a", "09:00", "11:00")], DAY, [10]).a.visible).toBe(true);
  });
});

describe("getEventLayoutStyles: edge cases", () => {
  it("returns nothing for no events", () => {
    expect(getEventLayoutStyles([], DAY)).toEqual({});
  });

  it("has a default layout for an event that is missing", () => {
    expect(DEFAULT_EVENT_LAYOUT).toEqual({ left: "0%", width: "98%", top: 0, height: HOUR_ROW_PX, visible: true });
  });

  it("uses the start as the end when an event has no end", () => {
    const e = { ...item("a", "09:00", "10:00"), endAt: "" };
    expect(getEventLayoutStyles([e], DAY).a.height).toBe(HOUR_ROW_PX);
  });
});
