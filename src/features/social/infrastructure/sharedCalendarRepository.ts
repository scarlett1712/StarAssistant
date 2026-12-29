import { db } from "@/shared/infrastructure/db";
import { userSummarySelect } from "./userSummarySelect";

/** Calendar share rules, events visible to friends, and event invites. */
export const sharedCalendarRepository = {
  getCalendarShareRules(userId: string) {
    return Promise.all([
      db.calendarShareRule.findMany({ where: { ownerId: userId } }),
      db.calendarShareRule.findMany({ where: { viewerId: userId } }),
    ]);
  },

  getCalendarShareRule(ownerId: string, viewerId: string) {
    return db.calendarShareRule.findUnique({
      where: { ownerId_viewerId: { ownerId, viewerId } },
    });
  },

  upsertCalendarShareRule(ownerId: string, viewerId: string, level: "NONE" | "BUSY_ONLY" | "FULL") {
    return db.calendarShareRule.upsert({
      where: { ownerId_viewerId: { ownerId, viewerId } },
      create: { ownerId, viewerId, level },
      update: { level },
    });
  },

  /**
   * Events that can appear in [start, end], including repeating series that started before `end` and have not
   * ended before `start`. Series are expanded into individual occurrences afterwards.
   */
  findSharedCalendarEvents(friendId: string, start: Date, end: Date) {
    return db.calendarEvent.findMany({
      where: {
        userId: friendId,
        visibility: { not: "PRIVATE" },
        OR: [
          {
            AND: [
              { OR: [{ recurrence: null }, { recurrence: "NONE" }] },
              { startAt: { lte: end } },
              { endAt: { gte: start } },
            ],
          },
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

  /** Incomplete tasks with a due date that can appear in [start, end] (including repeating series). */
  findBusyTasks(friendId: string, start: Date, end: Date) {
    return db.taskItem.findMany({
      where: {
        userId: friendId,
        dueAt: { not: null },
        OR: [
          {
            AND: [
              { OR: [{ recurrence: null }, { recurrence: "NONE" }] },
              { completed: false },
              { dueAt: { gte: start, lte: end } },
            ],
          },
          {
            AND: [
              { recurrence: { not: null } },
              { recurrence: { not: "NONE" } },
              { dueAt: { lte: end } },
              { OR: [{ recurrenceEnd: null }, { recurrenceEnd: { gte: start } }] },
            ],
          },
        ],
      },
      select: { id: true, dueAt: true, createdAt: true, completed: true, recurrence: true, recurrenceEnd: true },
      orderBy: { dueAt: "asc" },
    });
  },

  findEventInvites(userId: string) {
    return db.calendarEventParticipant.findMany({
      where: { userId },
      include: {
        event: {
          include: {
            user: { select: userSummarySelect },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  },

  countPendingEventInvites(userId: string) {
    return db.calendarEventParticipant.count({ where: { userId, status: "INVITED" } });
  },

  findOwnedEvent(eventId: string, userId: string) {
    return db.calendarEvent.findFirst({ where: { id: eventId, userId } });
  },

  async createEventInvites(eventId: string, userIds: string[]) {
    await db.calendarEventParticipant.createMany({
      data: userIds.map((uid) => ({
        eventId,
        userId: uid,
        role: "MEMBER",
        status: "INVITED",
      })),
      skipDuplicates: true,
    });
    return db.calendarEventParticipant.findMany({
      where: { eventId },
      include: { user: { select: userSummarySelect } },
    });
  },

  findEventInvite(inviteId: string, userId: string) {
    return db.calendarEventParticipant.findFirst({ where: { id: inviteId, userId } });
  },

  updateEventInviteStatus(inviteId: string, status: "ACCEPTED" | "DECLINED") {
    return db.calendarEventParticipant.update({ where: { id: inviteId }, data: { status } });
  },
};
