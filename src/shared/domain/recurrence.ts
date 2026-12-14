import { addDays, addWeeks, addMonths } from "date-fns";
import { addAppMonths, appDayOfWeek } from "./time";

/** Occurrence ID format: <seriesId>_rec_<timestamp in milliseconds>. */
export const INSTANCE_SEPARATOR = "_rec_";
export const instanceId = (seriesId: string, start: Date) => `${seriesId}${INSTANCE_SEPARATOR}${start.getTime()}`;
/** Extract the original series ID from an occurrence ID, leaving plain IDs unchanged. */
export const seriesIdOf = (id: string) => id.split(INSTANCE_SEPARATOR)[0];

/** Default occurrence listing window and horizon for open-ended series. */
const DEFAULT_MONTHS_BACK = 3;
const DEFAULT_MONTHS_AHEAD = 6;
export const defaultOpenEndLimit = (now = new Date()) => addMonths(now, DEFAULT_MONTHS_AHEAD);
export const defaultSeriesWindow = (now = new Date()) => ({ start: addMonths(now, -DEFAULT_MONTHS_BACK), end: defaultOpenEndLimit(now) });

export type RecurrenceType = "NONE" | "DAILY" | "WEEKLY" | "MONTHLY" | string | null | undefined;

/** Display order for Vietnamese weekdays: T2 (1) .. T7 (6), CN (0). */
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

const WEEKLY_DAYS_RE = /^WEEKLY:([0-6](?:,[0-6])*)$/;

/**
 * Parse custom weekly recurrence days from a rule like "WEEKLY:1,3,5".
 * Returns sorted unique weekday numbers (0 = Sun .. 6 = Sat), or null if not a custom-days rule.
 */
export function parseWeeklyDays(recurrence: RecurrenceType): number[] | null {
  if (!recurrence || typeof recurrence !== "string") return null;
  const match = WEEKLY_DAYS_RE.exec(recurrence.trim());
  if (!match) return null;
  const unique = Array.from(new Set(match[1].split(",").map(Number))).sort((a, b) => a - b);
  return unique.length > 0 ? unique : null;
}

/** Format a list of weekday numbers (0..6) into a canonical "WEEKLY:..." rule (or "WEEKLY" if empty). */
export function formatWeeklyRecurrence(days: readonly number[]): string {
  const unique = Array.from(new Set(days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))).sort((a, b) => a - b);
  return unique.length > 0 ? `WEEKLY:${unique.join(",")}` : "WEEKLY";
}

/** True for both plain "WEEKLY" and custom-days "WEEKLY:1,3,5". */
export function isWeeklyRecurrence(recurrence: RecurrenceType): boolean {
  return recurrence === "WEEKLY" || parseWeeklyDays(recurrence) !== null;
}

/** Normalize a valid recurrence string, or return null if unrecognized. */
export function normalizeRecurrence(value: string): string | null {
  if (value === "NONE" || value === "DAILY" || value === "WEEKLY" || value === "MONTHLY") return value;
  const days = parseWeeklyDays(value);
  return days ? formatWeeklyRecurrence(days) : null;
}

export type GeneratedInstance<T> = T & {
  isRecurringInstance?: boolean;
  originalId?: string;
  completed?: boolean;
};

export interface RecurringEvent {
  id: string;
  startAt: Date | string;
  endAt: Date | string;
  recurrence?: RecurrenceType;
  recurrenceEnd?: Date | string | null;
}

export interface RecurringTask {
  id: string;
  dueAt?: Date | string | null;
  createdAt?: Date | string;
  recurrence?: RecurrenceType;
  recurrenceEnd?: Date | string | null;
}

/**
 * Calculates next recurrence date based on frequency
 */
export function getNextRecurrenceDate(date: Date, recurrence: RecurrenceType): Date {
  if (recurrence === "DAILY") return addDays(date, 1);
  if (recurrence === "WEEKLY") return addWeeks(date, 1);
  // Use Vietnam calendar months. UTC month arithmetic can shift local dates for events between midnight and 06:59.
  if (recurrence === "MONTHLY") return addAppMonths(date, 1);
  const weeklyDays = parseWeeklyDays(recurrence);
  if (weeklyDays) {
    const currentDow = appDayOfWeek(date);
    for (let offset = 1; offset <= 7; offset++) {
      if (weeklyDays.includes((currentDow + offset) % 7)) {
        return addDays(date, offset);
      }
    }
  }
  return date;
}

/**
 * The nth occurrence (0 = the first) of a series that starts at `start`.
 *
 * Monthly series are computed from the original start date each time, never from the previous occurrence. Stepping one
 * month from the previous occurrence loses the original day: an event on the 31st becomes the 28th in February, and
 * then stays on the 28th for ever, because "28th plus one month" is the 28th. Counting from the 31st gives the last
 * day of short months and the 31st again in the others. Daily and weekly steps are exact, so they add n periods.
 */
export function nthOccurrence(start: Date, recurrence: RecurrenceType, n: number): Date {
  if (n === 0) return new Date(start);
  if (recurrence === "DAILY") return addDays(start, n);
  if (recurrence === "WEEKLY") return addWeeks(start, n);
  if (recurrence === "MONTHLY") return addAppMonths(start, n);
  return new Date(start);
}

const FIXED_PERIOD_DAYS: Partial<Record<string, number>> = { DAILY: 1, WEEKLY: 7 };

/**
 * Index of the occurrence to start from, so that a long-running series is not stepped through from its very first
 * occurrence. Daily and weekly series jump straight to just before windowStart: n periods at once gives the same
 * result as stepping one at a time. Monthly series start one month before the window opens, found by counting calendar
 * months, because their length varies.
 */
function firstIndexToVisit(start: Date, windowStart: Date, recurrence: RecurrenceType): number {
  if (start >= windowStart) return 0;
  const periodDays = recurrence ? FIXED_PERIOD_DAYS[recurrence] : undefined;
  if (periodDays) {
    const periods = Math.floor((windowStart.getTime() - start.getTime()) / (periodDays * 24 * 60 * 60 * 1000));
    return Math.max(periods - 1, 0);
  }
  if (recurrence === "MONTHLY") {
    // Months between the two dates, rounded down, then one earlier so an occurrence just before the window is not skipped.
    const monthsApart = (windowStart.getUTCFullYear() - start.getUTCFullYear()) * 12 + (windowStart.getUTCMonth() - start.getUTCMonth());
    return Math.max(monthsApart - 1, 0);
  }
  return 0;
}

/** Occurrences are numbered from 0. Stop expanding a runaway series after this many in one request. */
const MAX_OCCURRENCES_PER_SERIES = 5000;

export interface SeriesWindow {
  start: Date;
  end: Date;
}

/** Minimum fields needed to expand a recurring series into occurrences. */
export interface RecurringItem {
  id: string;
  recurrence?: RecurrenceType;
  recurrenceEnd?: Date | string | null;
}

/**
 * Expand task or event occurrences that fall inside window.
 * getStart supplies the first occurrence. toInstance supplies the timestamp fields for each occurrence
 * (dueAt for tasks, startAt and endAt for events). Open-ended series expand only to
 * defaultOpenEndLimit. Return nonrecurring records unchanged.
 */
export function expandSeries<T extends RecurringItem>(
  item: T,
  getStart: (item: T) => Date,
  toInstance: (item: T, start: Date) => Partial<GeneratedInstance<T>>,
  window: SeriesWindow,
): GeneratedInstance<T>[] {
  const { recurrence } = item;
  if (!recurrence || recurrence === "NONE") {
    return [item as GeneratedInstance<T>];
  }

  const weeklyDays = parseWeeklyDays(recurrence);
  if (weeklyDays) {
    const instances: GeneratedInstance<T>[] = [];
    const seriesStart = getStart(item);
    const limitDate = item.recurrenceEnd ? new Date(item.recurrenceEnd) : defaultOpenEndLimit();
    const DAY_MS = 24 * 60 * 60 * 1000;
    const firstDayOffset =
      seriesStart < window.start
        ? Math.max(Math.floor((window.start.getTime() - seriesStart.getTime()) / DAY_MS) - 1, 0)
        : 0;

    let emitted = 0;
    for (let d = firstDayOffset; d < firstDayOffset + MAX_OCCURRENCES_PER_SERIES * 7 && emitted < MAX_OCCURRENCES_PER_SERIES; d++) {
      const currentStart = addDays(seriesStart, d);
      if (currentStart > limitDate || currentStart > window.end) break;
      if (weeklyDays.includes(appDayOfWeek(currentStart)) && currentStart >= window.start) {
        instances.push({
          ...item,
          id: instanceId(item.id, currentStart),
          isRecurringInstance: true,
          originalId: item.id,
          ...toInstance(item, new Date(currentStart)),
        });
        emitted++;
      }
    }
    return instances;
  }

  if (!["DAILY", "WEEKLY", "MONTHLY"].includes(recurrence)) {
    // An unknown rule has one occurrence: the start itself.
    const only = getStart(item);
    return only >= window.start && only <= window.end
      ? [{ ...item, id: instanceId(item.id, only), isRecurringInstance: true, originalId: item.id, ...toInstance(item, new Date(only)) }]
      : [];
  }

  const instances: GeneratedInstance<T>[] = [];
  const seriesStart = getStart(item);
  const limitDate = item.recurrenceEnd ? new Date(item.recurrenceEnd) : defaultOpenEndLimit();
  const first = firstIndexToVisit(seriesStart, window.start, recurrence);

  for (let n = first; n < first + MAX_OCCURRENCES_PER_SERIES; n++) {
    const currentStart = nthOccurrence(seriesStart, recurrence, n);
    if (currentStart > limitDate || currentStart > window.end) break;
    if (currentStart >= window.start) {
      instances.push({
        ...item,
        id: instanceId(item.id, currentStart),
        isRecurringInstance: true,
        originalId: item.id,
        ...toInstance(item, new Date(currentStart)),
      });
    }
  }

  return instances;
}

/** Each event occurrence retains the duration of the original event. */
export function generateRecurringInstances<T extends RecurringEvent>(
  event: T,
  windowStart: Date,
  windowEnd: Date
): GeneratedInstance<T>[] {
  const durationMs = new Date(event.endAt).getTime() - new Date(event.startAt).getTime();
  return expandSeries(
    event,
    (e) => new Date(e.startAt),
    (_, start) => ({ startAt: start, endAt: new Date(start.getTime() + durationMs) }) as Partial<GeneratedInstance<T>>,
    { start: windowStart, end: windowEnd },
  );
}

/** Task occurrences start from the deadline or creation date and are initially incomplete. */
export function generateRecurringTaskInstances<T extends RecurringTask>(
  task: T,
  windowStart: Date,
  windowEnd: Date
): GeneratedInstance<T>[] {
  return expandSeries(
    task,
    (t) => new Date(t.dueAt || t.createdAt || Date.now()),
    (_, start) => ({ dueAt: start, completed: false }) as Partial<GeneratedInstance<T>>,
    { start: windowStart, end: windowEnd },
  );
}
