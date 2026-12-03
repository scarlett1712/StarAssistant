import { db } from "@/shared/infrastructure/db";
import type { ReminderCandidates, ReminderWindows } from "../domain/dueReminders";

export interface PushSubscriptionKeys {
  p256dh: string;
  auth: string;
}

export const notificationRepository = {
  /** Associate the subscription endpoint with the current user, reassigning an existing endpoint if necessary. */
  upsertSubscription(userId: string, endpoint: string, keys: PushSubscriptionKeys) {
    return db.pushSubscription.upsert({
      where: { endpoint },
      create: { userId, endpoint, p256dh: keys.p256dh, auth: keys.auth },
      update: { userId, p256dh: keys.p256dh, auth: keys.auth, updatedAt: new Date() },
    });
  },

  async deleteSubscription(userId: string, endpoint: string) {
    await db.pushSubscription.deleteMany({ where: { userId, endpoint } });
  },

  /** Remove every device registered to the user, for example when they sign out of a shared browser. */
  async deleteAllSubscriptions(userId: string) {
    await db.pushSubscription.deleteMany({ where: { userId } });
  },

  countSubscriptions(userId: string) {
    return db.pushSubscription.count({ where: { userId } });
  },

  /** The user's subscription for this endpoint, if they already have one. */
  findSubscription(userId: string, endpoint: string) {
    return db.pushSubscription.findFirst({ where: { userId, endpoint }, select: { id: true } });
  },

  /**
   * Input to selectDueReminders for all users in cron and worker runs, or a single user
   * when syncing on app open.
   */
  async findReminderCandidates(
    windows: ReminderWindows,
    slotTimes: string[],
    waterLogsSince: Date,
    userId?: string,
  ): Promise<ReminderCandidates> {
    const ofUser = userId ? { userId } : {};
    const [tasks, events, waterSlots] = await Promise.all([
      db.taskItem.findMany({
        where: {
          ...ofUser,
          completed: false,
          notification: true,
          // A single task is selected by its deadline. A repeating task is selected whatever its first deadline was,
          // and the domain layer finds the occurrences inside the window.
          OR: [
            { dueAt: { not: null, gte: windows.task.start, lte: windows.task.end } },
            { AND: [{ recurrence: { not: null } }, { recurrence: { not: "NONE" } }] },
          ],
        },
        select: { id: true, userId: true, title: true, dueAt: true, createdAt: true, recurrence: true, recurrenceEnd: true },
      }),
      db.calendarEvent.findMany({
        // Fetch nonrecurring events starting in the window. The domain layer expands recurring events.
        where: {
          ...ofUser,
          notification: true,
          OR: [
            { startAt: { gte: windows.event.start, lte: windows.event.end } },
            { AND: [{ recurrence: { not: null } }, { recurrence: { not: "NONE" } }] },
          ],
        },
        select: {
          id: true,
          userId: true,
          title: true,
          startAt: true,
          endAt: true,
          recurrence: true,
          recurrenceEnd: true,
        },
      }),
      db.waterReminderSlot.findMany({
        where: { ...ofUser, enabled: true, slotTime: { in: slotTimes } },
        select: { id: true, userId: true, slotTime: true, amountMl: true },
      }),
    ]);
    const slotUserIds = [...new Set(waterSlots.map((slot) => slot.userId))];
    const waterLogs = slotUserIds.length
      ? await db.waterLog.findMany({
          where: { userId: { in: slotUserIds }, loggedAt: { gte: waterLogsSince } },
          select: { userId: true, loggedAt: true },
        })
      : [];
    return { tasks, events, waterSlots, waterLogs };
  },

  /**
   * Mark reminders as sent and return only the keys this call recorded.
   *
   * The insert itself reports which rows it created (createManyAndReturn with skipDuplicates returns only new rows), so
   * of two runs that find the same reminder at the same moment, such as the cron job and an app-open sync, exactly one
   * gets the key. Reading the log first and inserting afterwards let both see "not sent yet" and both deliver.
   */
  async claimReminderKeys(keys: string[]): Promise<Set<string>> {
    const unique = [...new Set(keys)];
    if (unique.length === 0) return new Set();
    const created = await db.reminderNotificationLog.createManyAndReturn({
      data: unique.map((key) => ({ key })),
      skipDuplicates: true,
      select: { key: true },
    });
    return new Set(created.map((row) => row.key));
  },

  /** Forget claimed reminders whose delivery failed, so the next run tries them again. */
  async releaseReminderKeys(keys: string[]) {
    if (keys.length === 0) return;
    await db.reminderNotificationLog.deleteMany({ where: { key: { in: keys } } });
  },

  /** Notification preferences of the given users. Users who never saved settings have no row. */
  async findNotificationPreferences(userIds: string[]) {
    if (userIds.length === 0) return [];
    return db.userSettings.findMany({
      where: { userId: { in: userIds } },
      select: { userId: true, notificationsEnabled: true, quietHoursEnabled: true, quietStart: true, quietEnd: true },
    });
  },

  /** Remove sent markers older than before, outside all reminder windows. */
  async pruneSentReminders(before: Date) {
    await db.reminderNotificationLog.deleteMany({ where: { createdAt: { lt: before } } });
  },
};
