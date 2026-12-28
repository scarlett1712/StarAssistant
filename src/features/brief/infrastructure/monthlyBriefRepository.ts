import { db } from "@/shared/infrastructure/db";

export const monthlyBriefRepository = {
  findBrief(userId: string, year: number, month: number) {
    return db.monthlyBrief.findUnique({
      where: { userId_year_month: { userId, year, month } },
    });
  },

  upsertBrief(userId: string, year: number, month: number, statsJson: unknown, narrative: string) {
    return db.monthlyBrief.upsert({
      where: { userId_year_month: { userId, year, month } },
      create: { userId, year, month, statsJson: statsJson as never, narrative },
      update: { statsJson: statsJson as never, narrative },
    });
  },

  async loadMonthData(userId: string, year: number, month: number, range: { start: Date; end: Date }) {
    const monthPrefix = `${year}-${String(month).padStart(2, "0")}`;
    const [photos, diaryEntries, meals, waterLogs, events, tasks, categories, goals, transactions] =
      await Promise.all([
        db.diaryPhoto.findMany({
          where: { userId, dateKey: { startsWith: monthPrefix } },
          select: { id: true, takenAt: true },
          orderBy: { takenAt: "desc" },
        }),
        db.diaryEntry.findMany({
          where: { userId, dateKey: { startsWith: monthPrefix } },
          select: { mood: true, content: true },
        }),
        db.mealEntry.findMany({
          where: { userId, eatenAt: { gte: range.start, lt: range.end } },
          select: { mealName: true, calories: true, eatenAt: true },
        }),
        db.waterLog.findMany({
          where: { userId, loggedAt: { gte: range.start, lt: range.end } },
          select: { amountMl: true, loggedAt: true },
        }),
        db.calendarEvent.count({
          where: { userId, startAt: { gte: range.start, lt: range.end } },
        }),
        db.taskItem.findMany({
          where: {
            userId,
            OR: [
              { dueAt: { gte: range.start, lt: range.end } },
              { AND: [{ dueAt: null }, { createdAt: { gte: range.start, lt: range.end } }] },
            ],
          },
          select: { completed: true },
        }),
        db.budgetCategory.findMany({ where: { userId }, select: { id: true, name: true, type: true } }),
        db.budgetGoal.findMany({ where: { userId, year, month }, select: { categoryId: true, amount: true } }),
        db.budgetTransaction.findMany({
          where: { userId, occurredAt: { gte: range.start, lt: range.end } },
          select: { type: true, amount: true, categoryId: true },
        }),
      ]);

    return { photos, diaryEntries, meals, waterLogs, events, tasks, categories, goals, transactions };
  },
};
