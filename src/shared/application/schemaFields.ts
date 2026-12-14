import { z } from "zod";
import { normalizeRecurrence } from "@/shared/domain/recurrence";
import { messageKey } from "./errors";

/** Shared error code for timestamps that cannot be parsed. */
export const INVALID_DATE_MESSAGE = messageKey("common.invalidDate");

/** Optional string. Undefined preserves the current value, null clears it, and other non-string values produce the supplied message code. */
export const nullableText = (message: string) => z.string({ error: message }).nullish();

/** Preserve undefined to leave the field unchanged. Coerce every other value with Boolean(v), matching the previous route. */
export const optionalFlag = z
  .unknown()
  .transform((v) => (v === undefined ? undefined : Boolean(v)))
  .optional();

/** Optional date. Undefined leaves it unchanged, while falsy values such as an empty string or null clear it. */
export const clearableDate = z.preprocess(
  (v) => (v === undefined ? undefined : v || null),
  z.coerce.date({ error: INVALID_DATE_MESSAGE }).nullable().optional(),
);

/** Valid recurrence types. NONE, an empty string and null represent a nonrecurring item. */
export const RECURRENCE_VALUES = ["NONE", "DAILY", "WEEKLY", "MONTHLY"] as const;
export type RecurrenceValue = (typeof RECURRENCE_VALUES)[number];

/** Optional recurrence. Undefined preserves it, an empty string or null clears it, and unknown values are rejected. */
export const recurrenceField = (message: string) =>
  z.preprocess(
    (v) => (v === "" ? null : v),
    z
      .string({ error: message })
      .transform((value, ctx) => {
        const normalized = normalizeRecurrence(value);
        if (!normalized) {
          ctx.addIssue({ code: "custom", message });
          return z.NEVER;
        }
        return normalized;
      })
      .nullish(),
  );

/**
 * Recurring-series edit or delete scope: "one" for this occurrence, "future" from here onward, or "all" for the entire series.
 * Omit the mode to let the server choose. Reject unknown values to prevent typos from affecting the whole series.
 */
export const seriesModeSchema = z.preprocess(
  (v) => (v === null || v === "" ? undefined : v),
  z.enum(["one", "future", "all"], { error: messageKey("common.invalidSeriesMode") }).optional(),
);

/** Maximum start-to-end query range in days, sufficient for a seven-month calendar display. */
export const MAX_QUERY_RANGE_DAYS = 400;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The furthest into the future a repeating series may be told to continue, and the earliest date accepted at all. */
export const MAX_YEARS_AHEAD = 10;

/**
 * Calendar and task list queries take an optional window, with end on or after start and at most MAX_QUERY_RANGE_DAYS
 * long, which bounds how many repeats are generated.
 *
 * Sending only one end used to skip that limit: `?end=9999-12-31` alone asked for every occurrence of every repeating
 * series up to the year 9999, which is millions of rows built in one request. A missing end is therefore filled in from
 * the other one, so the window is always bounded, and an end alone is measured back from itself.
 */
export const dateRangeQuerySchema = z
  .object({
    start: z.preprocess((v) => v || undefined, z.coerce.date({ error: INVALID_DATE_MESSAGE }).optional()),
    end: z.preprocess((v) => v || undefined, z.coerce.date({ error: INVALID_DATE_MESSAGE }).optional()),
  })
  .refine(({ start, end }) => !start || !end || end >= start, { message: messageKey("common.invalidDateRange") })
  .transform(({ start, end }) => {
    const span = MAX_QUERY_RANGE_DAYS * DAY_MS;
    if (start && !end) return { start, end: new Date(start.getTime() + span) };
    if (end && !start) return { start: new Date(end.getTime() - span), end };
    return { start, end };
  })
  .refine(({ start, end }) => !start || !end || end.getTime() - start.getTime() <= MAX_QUERY_RANGE_DAYS * DAY_MS, {
    message: messageKey("common.invalidDateRange"),
  });

/**
 * A date a repeating series may end on. Far-future dates are what make a series expensive to expand, and nobody plans
 * a repeating task further ahead than this. A date in the past is fine: the series simply already ended.
 */
export const boundedRecurrenceEnd = z.preprocess(
  (v) => (v === undefined ? undefined : v || null),
  z.coerce
    .date({ error: INVALID_DATE_MESSAGE })
    .refine((date) => date.getTime() <= Date.now() + MAX_YEARS_AHEAD * 365 * DAY_MS, { message: messageKey("common.invalidDate") })
    .nullable()
    .optional(),
);

/** Optional date. Treat falsy values as omitted (undefined). */
export const optionalDate = z.preprocess(
  (v) => v || undefined,
  z.coerce.date({ error: INVALID_DATE_MESSAGE }).optional(),
);
