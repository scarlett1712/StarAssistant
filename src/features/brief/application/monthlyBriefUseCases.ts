import { getBudgetOverview, listTransactions } from "@/features/budget/application/budgetUseCases";
import { buildFinanceInsights } from "@/features/budget/domain/financeInsights";
import { appMonthRange } from "@/shared/domain/time";
import { db } from "@/shared/infrastructure/db";
import { postChatCompletion } from "@/shared/infrastructure/llmGateway";

const GEMINI_MODELS = ["gemini-2.5-flash-lite", "gemini-2.5-flash"];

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

export async function computeMonthlyBriefStats(
  userId: string,
  year: number,
  month: number,
): Promise<MonthlyBriefStats> {
  const range = appMonthRange(year, month);
  const monthPrefix = `${year}-${String(month).padStart(2, "0")}`;
  const prevYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;

  const [photos, diaryEntries, meals, waterLogs, events, tasks, overview, prevTxs] =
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
      getBudgetOverview(userId, year, month),
      listTransactions(userId, appMonthRange(prevYear, prevMonth)),
    ]);

  // Mood frequency
  const moodCounts = new Map<string, number>();
  for (const e of diaryEntries) {
    if (e.mood) moodCounts.set(e.mood, (moodCounts.get(e.mood) ?? 0) + 1);
  }
  const topMood = [...moodCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  // Meal stats
  const mealDayKeys = new Set<string>();
  const mealNameCounts = new Map<string, number>();
  let totalCalories = 0;
  for (const m of meals) {
    totalCalories += m.calories || 0;
    mealDayKeys.add(m.eatenAt.toISOString().slice(0, 10));
    const key = m.mealName.trim();
    if (key) mealNameCounts.set(key, (mealNameCounts.get(key) ?? 0) + 1);
  }
  const topMealName = [...mealNameCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  // Water stats
  const waterDayKeys = new Set<string>();
  let totalWaterMl = 0;
  for (const w of waterLogs) {
    totalWaterMl += w.amountMl || 0;
    waterDayKeys.add(w.loggedAt.toISOString().slice(0, 10));
  }

  // Task stats
  const tasksTotal = tasks.length;
  const tasksCompleted = tasks.filter((t) => t.completed).length;

  // Finance insights
  const insights = buildFinanceInsights({
    year,
    month,
    categories: overview.categories.filter(
      (c): c is typeof c & { type: "INCOME" | "EXPENSE" } => c.type === "INCOME" || c.type === "EXPENSE",
    ),
    goals: overview.goals,
    transactions: overview.transactions,
    previousTransactions: prevTxs,
  });

  return {
    year,
    month,
    locket: {
      photoCount: photos.length,
      journalDays: diaryEntries.filter((e) => e.content.trim().length > 0).length,
      topMood,
      highlightPhotoIds: photos.slice(0, 4).map((p) => p.id),
    },
    health: {
      mealsCount: meals.length,
      avgCaloriesPerActiveDay: mealDayKeys.size > 0 ? Math.round(totalCalories / mealDayKeys.size) : 0,
      topMealName,
      totalWaterMl,
      avgWaterMlPerActiveDay: waterDayKeys.size > 0 ? Math.round(totalWaterMl / waterDayKeys.size) : 0,
    },
    schedule: {
      eventsCount: events,
      tasksTotal,
      tasksCompleted,
      completionRate: tasksTotal > 0 ? Math.round((tasksCompleted / tasksTotal) * 100) : 0,
    },
    finance: {
      income: insights.income,
      expense: insights.expense,
      net: insights.net,
      savingsRate: insights.savingsRate,
      overspentCategories: insights.alerts.filter((a) => a.status === "over").map((a) => a.name),
      topSuggestion: insights.suggestions[0]?.message ?? null,
    },
  };
}

function buildFallbackNarrative(stats: MonthlyBriefStats): string {
  const fmt = (n: number) => `${Math.round(n).toLocaleString("vi-VN")}đ`;
  const parts = [
    `Tổng kết tháng ${stats.month}/${stats.year} cùng Bé Sao nè! ✨`,
    `📸 Locket: ${stats.locket.photoCount} ảnh, ${stats.locket.journalDays} ngày viết nhật ký${
      stats.locket.topMood ? ` (tâm trạng chính: ${stats.locket.topMood})` : ""
    }.`,
    `🍽️ Sức khỏe: ${stats.health.mealsCount} bữa ăn (~${stats.health.avgCaloriesPerActiveDay} kcal/ngày có ghi)${
      stats.health.topMealName ? `, món quen thuộc: ${stats.health.topMealName}` : ""
    }; uống ~${stats.health.avgWaterMlPerActiveDay} ml nước/ngày.`,
    `📅 Lịch & Việc: ${stats.schedule.eventsCount} sự kiện, hoàn thành ${stats.schedule.tasksCompleted}/${stats.schedule.tasksTotal} nhiệm vụ (${stats.schedule.completionRate}%).`,
    `💰 Tài chính: Thu ${fmt(stats.finance.income)}, Chi ${fmt(stats.finance.expense)}, Còn lại ${fmt(stats.finance.net)} (tiết kiệm ${stats.finance.savingsRate}%).${
      stats.finance.overspentCategories.length > 0
        ? ` Lưu ý danh mục vượt dự định: ${stats.finance.overspentCategories.join(", ")}.`
        : ""
    }`,
  ];
  return parts.join("\n");
}

async function generateNarrativeWithAi(stats: MonthlyBriefStats): Promise<string> {
  try {
    const res = await postChatCompletion({
      geminiModels: GEMINI_MODELS,
      payload: {
        messages: [
          {
            role: "system",
            content:
              "Bạn là Bé Sao (Star AI) đáng yêu, ấm áp. Hãy viết bản tổng kết tháng ngắn gọn (5-7 câu tiếng Việt), ngọt ngào, khích lệ người dùng dựa đúng số liệu JSON được cung cấp. Không bịa số liệu.",
          },
          { role: "user", content: JSON.stringify(stats) },
        ],
        temperature: 0.5,
      },
      logLabel: "monthly brief narrative",
    });
    if (!res.ok) return buildFallbackNarrative(stats);
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = data.choices?.[0]?.message?.content?.trim();
    return text || buildFallbackNarrative(stats);
  } catch {
    return buildFallbackNarrative(stats);
  }
}

export async function getMonthlyBrief(userId: string, year: number, month: number, regenerate = false) {
  if (!regenerate) {
    const existing = await db.monthlyBrief.findUnique({
      where: { userId_year_month: { userId, year, month } },
    });
    if (existing) {
      return {
        year: existing.year,
        month: existing.month,
        stats: existing.statsJson as unknown as MonthlyBriefStats,
        narrative: existing.narrative ?? buildFallbackNarrative(existing.statsJson as unknown as MonthlyBriefStats),
        updatedAt: existing.updatedAt,
      };
    }
  }

  const stats = await computeMonthlyBriefStats(userId, year, month);
  const narrative = regenerate ? await generateNarrativeWithAi(stats) : buildFallbackNarrative(stats);

  const saved = await db.monthlyBrief.upsert({
    where: { userId_year_month: { userId, year, month } },
    create: { userId, year, month, statsJson: stats as never, narrative },
    update: { statsJson: stats as never, narrative },
  });

  return {
    year: saved.year,
    month: saved.month,
    stats,
    narrative: saved.narrative ?? narrative,
    updatedAt: saved.updatedAt,
  };
}
