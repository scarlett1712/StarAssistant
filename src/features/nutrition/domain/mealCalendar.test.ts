import { describe, expect, it } from "vitest";
import {
  buildMealPayload,
  formForHour,
  formFromMeal,
  isMealVisible,
  lastSevenDaysChart,
  mealLoadWindow,
  mealTopOffset,
  mealsOnDay,
  monthGridDays,
  calorieProgressPercent,
  realTimeDefaults,
  totalCalories,
  weekDaysOf,
} from "./mealCalendar";

// Tests run with TZ=UTC, so a local time equals its UTC time here.
const at = (iso: string) => new Date(iso);

describe("weekDaysOf", () => {
  it("returns Monday to Sunday around the date", () => {
    const days = weekDaysOf(at("2026-03-04T10:00:00Z")); // a Wednesday
    expect(days).toHaveLength(7);
    expect(days[0].getDay()).toBe(1);
    expect(days[6].getDay()).toBe(0);
    expect(days[0].getDate()).toBe(2);
  });

  it("puts a Sunday at the end of its own week, not the start of the next", () => {
    const days = weekDaysOf(at("2026-03-08T10:00:00Z")); // a Sunday
    expect(days[0].getDate()).toBe(2);
    expect(days[6].getDate()).toBe(8);
  });
});

describe("monthGridDays", () => {
  it("covers whole weeks, including days of the neighbouring months", () => {
    const days = monthGridDays(at("2026-02-15T00:00:00Z"));
    expect(days.length % 7).toBe(0);
    expect(days[0].getDay()).toBe(1);
    expect(days[0].getMonth()).toBe(0); // 2026-02-01 is a Sunday, so the grid starts on Monday 26 January
    expect(days[days.length - 1].getDay()).toBe(0);
  });
});

describe("mealLoadWindow", () => {
  it("covers the month grid when it is later than the chart window", () => {
    const { from, to } = mealLoadWindow(at("2026-03-15T00:00:00Z"), at("2026-03-15T12:00:00Z"));
    expect(from.toISOString()).toBe("2026-02-23T00:00:00.000Z");
    expect(to.toISOString()).toBe("2026-04-05T23:59:59.999Z");
  });

  it("widens to the last 7 days when viewing an old month", () => {
    const now = at("2026-06-20T12:00:00Z");
    const { from, to } = mealLoadWindow(at("2026-01-10T00:00:00Z"), now);
    expect(from.toISOString()).toBe("2025-12-29T00:00:00.000Z");
    expect(to.getTime()).toBeGreaterThanOrEqual(now.getTime());
  });

  it("reaches back 6 days from today when that is earlier than the start of the month grid", () => {
    // 1 June 2026 is a Monday, so the grid starts on 1 June, but the chart needs 28 May to 3 June.
    const { from } = mealLoadWindow(at("2026-06-10T00:00:00Z"), at("2026-06-03T12:00:00Z"));
    expect(from.toISOString()).toBe("2026-05-28T00:00:00.000Z");
  });
});

describe("meal totals", () => {
  const meals = [
    { id: "a", eatenAt: "2026-03-04T08:00:00.000Z", calories: 300 },
    { id: "b", eatenAt: "2026-03-04T19:00:00.000Z", calories: 700 },
    { id: "c", eatenAt: "2026-03-05T08:00:00.000Z", calories: 250 },
  ];

  it("filters the meals of one day", () => {
    expect(mealsOnDay(meals, at("2026-03-04T00:00:00Z")).map((m) => m.id)).toEqual(["a", "b"]);
  });

  it("sums calories", () => {
    expect(totalCalories(meals)).toBe(1250);
    expect(totalCalories([])).toBe(0);
  });

  it("builds a 7-day chart ending today, oldest first", () => {
    const chart = lastSevenDaysChart(meals, at("2026-03-05T12:00:00Z"));
    expect(chart).toHaveLength(7);
    expect(chart[0].name).toBe("27/02");
    expect(chart[5]).toEqual({ name: "04/03", calories: 1000 });
    expect(chart[6]).toEqual({ name: "05/03", calories: 250 });
  });
});

describe("calorieProgressPercent", () => {
  it("rounds and caps at 100", () => {
    expect(calorieProgressPercent(500, 2000)).toBe(25);
    expect(calorieProgressPercent(333, 1000)).toBe(33);
    expect(calorieProgressPercent(5000, 2000)).toBe(100);
  });

  it("does not divide by zero", () => {
    expect(calorieProgressPercent(100, 0)).toBe(100);
    expect(Number.isFinite(calorieProgressPercent(0, 0))).toBe(true);
  });
});

describe("time grid placement", () => {
  it("places a meal by its time of day", () => {
    expect(mealTopOffset("2026-03-04T08:30:00.000Z", [], 50)).toBe(8.5 * 50);
  });

  it("removes the rows of hidden hours above the meal", () => {
    expect(mealTopOffset("2026-03-04T08:00:00.000Z", [1, 2, 3], 50)).toBe((8 - 3) * 50);
    expect(mealTopOffset("2026-03-04T08:00:00.000Z", [9, 10], 50)).toBe(8 * 50);
  });

  it("hides a meal whose own hour is hidden", () => {
    expect(isMealVisible("2026-03-04T08:30:00.000Z", [8])).toBe(false);
    expect(isMealVisible("2026-03-04T08:30:00.000Z", [7, 9])).toBe(true);
  });
});

describe("meal form", () => {
  it("suggests the category and time for the hour clicked on the grid", () => {
    expect(formForHour(7)).toEqual({ mealName: "", grams: "", calories: "", category: "Sáng", mealTime: "07:00" });
    expect(formForHour(12).category).toBe("Trưa");
    expect(formForHour(19).category).toBe("Tối");
    expect(formForHour(15).category).toBe("Vặt");
  });

  it("suggests from the current time", () => {
    expect(realTimeDefaults(at("2026-03-04T06:05:00Z"))).toEqual({ time: "06:05", category: "Sáng" });
    expect(realTimeDefaults(at("2026-03-04T23:30:00Z")).category).toBe("Vặt");
  });

  it("fills the form from a saved meal, showing zero as empty", () => {
    const form = formFromMeal({ mealName: "Phở", grams: 0, calories: 450, eatenAt: "2026-03-04T07:05:00.000Z", note: "Sáng" });
    expect(form).toEqual({ mealName: "Phở", grams: "", calories: 450, category: "Sáng", mealTime: "07:05" });
  });

  it("defaults a saved meal with no category to breakfast", () => {
    expect(formFromMeal({ mealName: "x", grams: 1, calories: 1, eatenAt: "2026-03-04T07:00:00.000Z", note: null }).category).toBe("Sáng");
  });
});

describe("buildMealPayload", () => {
  const form = { mealName: "  Cơm  ", grams: "" as const, calories: 600, category: "Trưa", mealTime: "12:30" };

  it("uses the selected date for a new meal and trims the name", () => {
    const payload = buildMealPayload(form, { selectedDate: at("2026-03-10T03:00:00Z"), editing: null });
    expect(payload).toEqual({ mealName: "Cơm", grams: 0, calories: 600, note: "Trưa", eatenAt: "2026-03-10T12:30:00.000Z" });
    expect("id" in payload).toBe(false);
  });

  it("keeps the original date of an edited meal and sends its id", () => {
    const payload = buildMealPayload(form, {
      selectedDate: at("2026-03-10T03:00:00Z"),
      editing: { id: "m1", eatenAt: "2026-03-02T08:00:00.000Z" },
    });
    expect(payload.eatenAt).toBe("2026-03-02T12:30:00.000Z");
    expect(payload.id).toBe("m1");
  });

  it("does not change the selected date object", () => {
    const selected = at("2026-03-10T03:00:00Z");
    buildMealPayload(form, { selectedDate: selected, editing: null });
    expect(selected.toISOString()).toBe("2026-03-10T03:00:00.000Z");
  });
});
