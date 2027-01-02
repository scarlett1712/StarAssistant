import { appDayKey } from "@/shared/domain/time";

export interface MonthlyBriefStats {
  year: number;
  month: number;
  locket: {
    photoCount: number;
    journalDays: number;
    topMood: string | null;
    highlightPhotoIds: string[];
  };
  health: {
    mealsCount: number;
    avgCaloriesPerActiveDay: number;
    topMealName: string | null;
    totalWaterMl: number;
    avgWaterMlPerActiveDay: number;
  };
  schedule: {
    eventsCount: number;
    tasksTotal: number;
    tasksCompleted: number;
    completionRate: number;
  };
  finance: {
    income: number;
    expense: number;
    net: number;
    savingsRate: number;
    overspentCategories: string[];
    topSuggestion: string | null;
  };
}

/** Everything the user recorded in one month. */
export interface MonthActivity {
  photos: { id: string }[];
  diaryEntries: { mood: string | null; content: string }[];
  meals: { mealName: string; calories: number | null; eatenAt: Date }[];
  waterLogs: { amountMl: number | null; loggedAt: Date }[];
  /** Number of calendar events. */
  events: number;
  tasks: { completed: boolean }[];
  categories: { id: string; name: string; type: string }[];
  goals: { categoryId: string; amount: number }[];
  transactions: { type: string; amount: number; categoryId: string | null }[];
}

const HIGHLIGHT_PHOTOS = 4;

export function buildMonthlyBriefStats(year: number, month: number, activity: MonthActivity): MonthlyBriefStats {
  return {
    year,
    month,
    locket: locketStats(activity),
    health: healthStats(activity),
    schedule: scheduleStats(activity),
    finance: financeStats(activity),
  };
}

function locketStats({ photos, diaryEntries }: MonthActivity): MonthlyBriefStats["locket"] {
  return {
    photoCount: photos.length,
    journalDays: diaryEntries.filter((entry) => entry.content.trim().length > 0).length,
    topMood: mostFrequent(diaryEntries.map((entry) => entry.mood)),
    highlightPhotoIds: photos.slice(0, HIGHLIGHT_PHOTOS).map((photo) => photo.id),
  };
}

function healthStats({ meals, waterLogs }: MonthActivity): MonthlyBriefStats["health"] {
  const totalCalories = sum(meals.map((meal) => meal.calories || 0));
  const totalWaterMl = sum(waterLogs.map((log) => log.amountMl || 0));
  return {
    mealsCount: meals.length,
    avgCaloriesPerActiveDay: averagePerDay(totalCalories, meals.map((meal) => meal.eatenAt)),
    topMealName: mostFrequent(meals.map((meal) => meal.mealName.trim())),
    totalWaterMl,
    avgWaterMlPerActiveDay: averagePerDay(totalWaterMl, waterLogs.map((log) => log.loggedAt)),
  };
}

function scheduleStats({ events, tasks }: MonthActivity): MonthlyBriefStats["schedule"] {
  const tasksCompleted = tasks.filter((task) => task.completed).length;
  return {
    eventsCount: events,
    tasksTotal: tasks.length,
    tasksCompleted,
    completionRate: tasks.length > 0 ? Math.round((tasksCompleted / tasks.length) * 100) : 0,
  };
}

/** Computed here rather than with the budget feature's functions, to keep the features independent. */
function financeStats({ transactions, categories, goals }: MonthActivity): MonthlyBriefStats["finance"] {
  const expenses = transactions.filter((tx) => tx.type === "EXPENSE");
  const income = sum(transactions.filter((tx) => tx.type === "INCOME").map((tx) => tx.amount));
  const expense = sum(expenses.map((tx) => tx.amount));
  const net = income - expense;

  const overspentCategories = categories
    .filter((category) => category.type === "EXPENSE")
    .filter((category) => {
      const goal = goals.find((item) => item.categoryId === category.id)?.amount ?? 0;
      const spent = sum(expenses.filter((tx) => tx.categoryId === category.id).map((tx) => tx.amount));
      return goal > 0 && spent > goal;
    })
    .map((category) => category.name);

  return {
    income,
    expense,
    net,
    savingsRate: income > 0 ? Math.round((net / income) * 100) : 0,
    overspentCategories,
    topSuggestion:
      overspentCategories.length > 0 ? `Lưu ý các danh mục vượt ngân sách: ${overspentCategories.join(", ")}.` : null,
  };
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** Average over the days that have at least one record (in Vietnam time), so days skipped do not lower it. */
function averagePerDay(total: number, recordedAt: Date[]): number {
  const activeDays = new Set(recordedAt.map((date) => appDayKey(date))).size;
  return activeDays > 0 ? Math.round(total / activeDays) : 0;
}

/** The most common non-empty value. The one that appeared first wins a tie. */
function mostFrequent(values: (string | null)[]): string | null {
  const counts = new Map<string, number>();
  for (const value of values) {
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
