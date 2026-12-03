import type { CalendarEvent } from "@prisma/client";
import { db } from "@/shared/infrastructure/db";
import type { CalendarEventFields } from "../domain/eventSeries";
import type { SeriesWrite } from "@/shared/domain/recurringSeries";
import { applySeriesWrites } from "@/shared/infrastructure/seriesWrites";

export const calendarRepository = {
  /**
   * Events that can appear in [start, end]: single events that overlap the window, and every repeating series that
   * has begun by its end and has not finished before its start. Series are expanded into occurrences afterwards, so the
   * database no longer returns (and the server no longer filters) a user's entire history for a one-month view.
   */
  findInWindow(userId: string, start: Date, end: Date) {
    return db.calendarEvent.findMany({
      where: {
        userId,
        OR: [
          // A single event, or one with no repeat rule, overlapping the window.
          { AND: [{ OR: [{ recurrence: null }, { recurrence: "NONE" }] }, { startAt: { lte: end } }, { endAt: { gte: start } }] },
          // A repeating series that has started and has not ended before the window opens.
          {
            AND: [
              { recurrence: { not: null } },
              { recurrence: { not: "NONE" } },
              { startAt: { lte: end } },
              { OR: [{ recurrenceEnd: null }, { recurrenceEnd: { gte: start } }] },
            ],
          },
        ],
      },
      orderBy: { startAt: "asc" },
    });
  },

  findById(userId: string, id: string) {
    return db.calendarEvent.findFirst({ where: { id, userId } });
  },

  create(userId: string, data: CalendarEventFields) {
    return db.calendarEvent.create({ data: { ...data, userId } });
  },

  /** Prisma throws (HTTP 500) if the user has no event with this ID. The use case checks findById first. */
  update(userId: string, id: string, data: Partial<CalendarEventFields>) {
    return db.calendarEvent.update({ where: { id, userId }, data });
  },

  async deleteById(userId: string, id: string) {
    await db.calendarEvent.deleteMany({ where: { id, userId } });
  },

  /** Apply series writes sequentially in one transaction and return the last written record. */
  applySeriesWrites(userId: string, seriesId: string, writes: SeriesWrite<CalendarEventFields>[]): Promise<CalendarEvent | null> {
    return applySeriesWrites((tx) => tx.calendarEvent, userId, seriesId, writes);
  },
};
