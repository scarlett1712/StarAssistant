import { describe, expect, it } from "vitest";
import { boundedRecurrenceEnd, dateRangeQuerySchema, MAX_QUERY_RANGE_DAYS, recurrenceField, seriesModeSchema } from "./schemaFields";

describe("seriesModeSchema", () => {
  it("accepts the three scopes and treats empty as not sent", () => {
    expect(seriesModeSchema.parse("one")).toBe("one");
    expect(seriesModeSchema.parse("future")).toBe("future");
    expect(seriesModeSchema.parse("all")).toBe("all");
    expect(seriesModeSchema.parse(null)).toBeUndefined();
    expect(seriesModeSchema.parse("")).toBeUndefined();
  });

  it("rejects a mistyped scope instead of silently editing the whole series", () => {
    expect(() => seriesModeSchema.parse("futur")).toThrow("common.invalidSeriesMode");
  });
});

describe("recurrenceField", () => {
  const schema = recurrenceField("bad");
  it("maps empty to null, normalizes custom weekly days, and rejects unknown rules", () => {
    expect(schema.parse("")).toBeNull();
    expect(schema.parse("WEEKLY")).toBe("WEEKLY");
    expect(schema.parse("WEEKLY:5,1,3,1")).toBe("WEEKLY:1,3,5");
    expect(schema.parse("WEEKLY:0,6")).toBe("WEEKLY:0,6");
    expect(() => schema.parse("WEEKLY:")).toThrow("bad");
    expect(() => schema.parse("WEEKLY:7")).toThrow("bad");
    expect(() => schema.parse("YEARLY")).toThrow("bad");
  });
});

describe("dateRangeQuerySchema", () => {
  it("accepts up to 400 days and rejects reversed or longer ranges", () => {
    expect(dateRangeQuerySchema.parse({ start: "2026-01-01", end: "2026-12-31" }).end).toEqual(new Date("2026-12-31"));
    expect(dateRangeQuerySchema.parse({ start: null, end: null })).toEqual({ start: undefined, end: undefined });
    expect(() => dateRangeQuerySchema.parse({ start: "2026-02-01", end: "2026-01-01" })).toThrow("common.invalidDateRange");
    expect(() => dateRangeQuerySchema.parse({ start: "2026-01-01", end: "2028-01-01" })).toThrow("common.invalidDateRange");
  });
});

describe("dateRangeQuerySchema with only one end", () => {
  const DAY_MS = 24 * 60 * 60 * 1000;

  it("bounds a request that sends only an end date, instead of expanding repeats up to the year 9999", () => {
    const { start, end } = dateRangeQuerySchema.parse({ start: null, end: "9999-12-31" });

    expect(end).toEqual(new Date("9999-12-31"));
    expect(start).toBeInstanceOf(Date);
    expect(end!.getTime() - start!.getTime()).toBe(MAX_QUERY_RANGE_DAYS * DAY_MS);
  });

  it("bounds a request that sends only a start date", () => {
    const { start, end } = dateRangeQuerySchema.parse({ start: "2026-01-01", end: "" });

    expect(start).toEqual(new Date("2026-01-01"));
    expect(end!.getTime() - start!.getTime()).toBe(MAX_QUERY_RANGE_DAYS * DAY_MS);
  });

  it("leaves a request with neither end alone, so the use case applies its own default window", () => {
    expect(dateRangeQuerySchema.parse({ start: undefined, end: undefined })).toEqual({ start: undefined, end: undefined });
  });

  it("still rejects a reversed range and one that is too long", () => {
    expect(() => dateRangeQuerySchema.parse({ start: "2026-12-01", end: "2026-01-01" })).toThrow("common.invalidDateRange");
    expect(() => dateRangeQuerySchema.parse({ start: "2026-01-01", end: "2027-06-01" })).toThrow("common.invalidDateRange");
  });

  it("accepts exactly the longest allowed range", () => {
    const start = new Date("2026-01-01T00:00:00Z");
    const end = new Date(start.getTime() + MAX_QUERY_RANGE_DAYS * DAY_MS);
    expect(() => dateRangeQuerySchema.parse({ start: start.toISOString(), end: end.toISOString() })).not.toThrow();
  });
});

describe("boundedRecurrenceEnd", () => {
  const inYears = (years: number) => new Date(Date.now() + years * 365 * 24 * 60 * 60 * 1000).toISOString();

  it("leaves an omitted end alone and turns an empty one into null, which means never", () => {
    expect(boundedRecurrenceEnd.parse(undefined)).toBeUndefined();
    expect(boundedRecurrenceEnd.parse("")).toBeNull();
    expect(boundedRecurrenceEnd.parse(null)).toBeNull();
  });

  it("accepts a sensible end date, including one that has already passed", () => {
    expect(boundedRecurrenceEnd.parse(inYears(1))).toBeInstanceOf(Date);
    expect(boundedRecurrenceEnd.parse("2020-01-01")).toBeInstanceOf(Date);
  });

  it("rejects an end date so far ahead that expanding the series would be a denial of service", () => {
    expect(() => boundedRecurrenceEnd.parse("9999-12-31")).toThrow("common.invalidDate");
    expect(() => boundedRecurrenceEnd.parse(inYears(50))).toThrow("common.invalidDate");
  });

  it("rejects text that is not a date", () => {
    expect(() => boundedRecurrenceEnd.parse("someday")).toThrow();
  });
});
