import type { CalendarRange } from "../../application/sharedCalendarUseCases";

/** The path segment after `parent`: pathParamAfter("…/api/friends/abc", "friends") is "abc". */
export function pathParamAfter(url: string, parent: string): string {
  const segments = new URL(url).pathname.split("/").filter(Boolean);
  return segments[segments.indexOf(parent) + 1];
}

/** The start and end query parameters. Each one that is missing defaults to that end of the current month. */
export function calendarRangeFrom(searchParams: URLSearchParams, now = new Date()): CalendarRange {
  const start = searchParams.get("start");
  const end = searchParams.get("end");
  return {
    start: start ? new Date(start) : new Date(now.getFullYear(), now.getMonth(), 1),
    end: end ? new Date(end) : new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999),
  };
}
