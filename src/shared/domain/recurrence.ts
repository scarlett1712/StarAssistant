import { addDays, addWeeks, addMonths } from "date-fns";
import { addAppMonths } from "./time";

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
  [key: string]: any;
}

export interface RecurringTask {
  id: string;
  dueAt?: Date | string | null;
  createdAt?: Date | string;
  recurrence?: RecurrenceType;
  recurrenceEnd?: Date | string | null;
  [key: string]: any;
}

/**
 * Calculates next recurrence date based on frequency
 */
export function getNextRecurrenceDate(date: Date, recurrence: RecurrenceType): Date {
  if (recurrence === "DAILY") return addDays(date, 1);
  if (recurrence === "WEEKLY") return addWeeks(date, 1);
  // Use Vietnam calendar months. UTC month arithmetic can shift local dates for events between midnight and 06:59.
  if (recurrence === "MONTHLY") return addAppMonths(date, 1);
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
