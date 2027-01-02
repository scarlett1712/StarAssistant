import { appDayKey, appYearMonth } from "@/shared/domain/time";
import { categoryBudgetRows, type BudgetCategory, type BudgetGoal, type CategorizedTransaction } from "./categoryBudget";
import { sumCashflow, type CashflowTransaction } from "./cashflow";

export type InsightSeverity = "danger" | "warning" | "info" | "positive";

export interface CategoryAlert {
  categoryId: string;
  name: string;
  color: string;
  planned: number;
  actual: number;
  percentOfGoal: number;
  previousActual: number;
  momDeltaPercent: number | null;
  status: "over" | "near" | "spike" | "ok";
}

export interface FinanceInsightItem {
  id: string;
  severity: InsightSeverity;
  title: string;
  message: string;
}

export interface FinanceInsightsReport {
  year: number;
  month: number;
  daysInMonth: number;
  daysElapsed: number;
  daysRemaining: number;
  income: number;
  expense: number;
  net: number;
  savingsRate: number;
  burnRatePerDay: number;
  projectedMonthExpense: number;
  projectedNet: number;
  previousExpense: number;
  momExpenseDeltaPercent: number | null;
  alerts: CategoryAlert[];
  suggestions: FinanceInsightItem[];
}

export interface InsightCategory extends BudgetCategory {
  name: string;
  color: string;
}

export function buildFinanceInsights(params: {
  year: number;
  month: number;
  categories: readonly InsightCategory[];
  goals: readonly BudgetGoal[];
  transactions: readonly (CategorizedTransaction & CashflowTransaction)[];
  previousTransactions: readonly (CategorizedTransaction & CashflowTransaction)[];
  now?: Date;
}): FinanceInsightsReport {
  const { year, month, categories, goals, transactions, previousTransactions } = params;
  const now = params.now ?? new Date();
  const daysInMonth = new Date(year, month, 0).getDate();
  const appNow = appYearMonth(now);
  const appDay = Number(appDayKey(now).slice(8, 10));

  const isCurrentMonth = appNow.year === year && appNow.month === month;
  const isPastMonth = appNow.year > year || (appNow.year === year && appNow.month > month);

  const daysElapsed = isPastMonth ? daysInMonth : isCurrentMonth ? Math.max(1, appDay) : 0;
  const daysRemaining = Math.max(0, daysInMonth - daysElapsed);

  const currentFlow = sumCashflow(transactions);
  const prevFlow = sumCashflow(previousTransactions);
  const net = currentFlow.income - currentFlow.expense;
  const savingsRate =
    currentFlow.income > 0 ? Math.round(((currentFlow.income - currentFlow.expense) / currentFlow.income) * 100) : 0;

  const burnRatePerDay = daysElapsed > 0 ? Math.round(currentFlow.expense / daysElapsed) : 0;
  const projectedMonthExpense = isPastMonth
    ? Math.round(currentFlow.expense)
    : Math.round(burnRatePerDay * daysInMonth);
  const projectedNet = Math.round(currentFlow.income - projectedMonthExpense);

  const momExpenseDeltaPercent =
    prevFlow.expense > 0
      ? Math.round(((currentFlow.expense - prevFlow.expense) / prevFlow.expense) * 100)
      : null;

  const rows = categoryBudgetRows(categories, transactions, goals, "EXPENSE");
  const prevRows = categoryBudgetRows(categories, previousTransactions, [], "EXPENSE");
  const prevMap = new Map(prevRows.map((r) => [r.id, r.actual]));

  const alerts: CategoryAlert[] = rows
    .map((r) => {
      const previousActual = prevMap.get(r.id) ?? 0;
      const percentOfGoal = r.planned > 0 ? Math.round((r.actual / r.planned) * 100) : 0;
      const momDeltaPercent =
        previousActual > 0 ? Math.round(((r.actual - previousActual) / previousActual) * 100) : null;

      let status: CategoryAlert["status"] = "ok";
      if (r.planned > 0 && r.actual > r.planned) status = "over";
      else if (r.planned > 0 && percentOfGoal >= 80) status = "near";
      else if (momDeltaPercent !== null && momDeltaPercent >= 25 && r.actual > 0) status = "spike";

      return {
        categoryId: r.id,
        name: r.name,
        color: r.color,
        planned: r.planned,
        actual: r.actual,
        percentOfGoal,
        previousActual,
        momDeltaPercent,
        status,
      };
    })
    .filter((a) => a.status !== "ok")
    .sort((a, b) => {
      const rank = { over: 0, near: 1, spike: 2, ok: 3 };
      return rank[a.status] - rank[b.status] || b.actual - a.actual;
    });

  const suggestions: FinanceInsightItem[] = [];
  const fmt = (n: number) => `${Math.round(n).toLocaleString("vi-VN")}đ`;

  for (const a of alerts.slice(0, 3)) {
    if (a.status === "over") {
      suggestions.push({
        id: `over-${a.categoryId}`,
        severity: "danger",
        title: `${a.name} vượt ngân sách (${a.percentOfGoal}%)`,
        message: `Bạn đã chi ${fmt(a.actual)} / ${fmt(a.planned)} (vượt ${fmt(a.actual - a.planned)}). ${
          daysRemaining > 0 ? `Còn ${daysRemaining} ngày, nên hạn chế thêm khoản này nhé!` : "Tháng này đã vượt dự định."
        }`,
      });
    } else if (a.status === "near") {
      const left = Math.max(0, a.planned - a.actual);
      suggestions.push({
        id: `near-${a.categoryId}`,
        severity: "warning",
        title: `${a.name} sắp chạm trần (${a.percentOfGoal}%)`,
        message: `Còn lại ${fmt(left)} cho danh mục ${a.name}${
          daysRemaining > 0 ? ` (~${fmt(left / daysRemaining)}/ngày trong ${daysRemaining} ngày tới).` : "."
        }`,
      });
    } else if (a.status === "spike") {
      suggestions.push({
        id: `spike-${a.categoryId}`,
        severity: "info",
        title: `${a.name} tăng +${a.momDeltaPercent}% so với tháng trước`,
        message: `Tháng này ${fmt(a.actual)} (tháng trước ${fmt(a.previousActual)}). Hãy xem lại các khoản phát sinh bất thường.`,
      });
    }
  }

  if (isCurrentMonth && projectedMonthExpense > currentFlow.income && currentFlow.income > 0) {
    suggestions.push({
      id: "burn-rate-warning",
      severity: "danger",
      title: "Tốc độ chi đang vượt thu nhập",
      message: `Với mức chi trung bình ${fmt(burnRatePerDay)}/ngày, dự báo cuối tháng sẽ chi ${fmt(projectedMonthExpense)} (âm ${fmt(
        projectedMonthExpense - currentFlow.income,
      )}).`,
    });
  } else if (currentFlow.income > 0 && savingsRate >= 20) {
    suggestions.push({
      id: "savings-good",
      severity: "positive",
      title: `Tỷ lệ tiết kiệm tốt (${savingsRate}%)`,
      message: `Bạn đang giữ lại ${fmt(net)} trong tháng này. Tiếp tục duy trì phong độ nhé!`,
    });
  }

  if (suggestions.length === 0) {
    suggestions.push({
      id: "steady",
      severity: "info",
      title: "Tài chính đang ổn định",
      message: "Chưa có danh mục nào vượt dự định hay tăng đột biến trong tháng này.",
    });
  }

  return {
    year,
    month,
    daysInMonth,
    daysElapsed,
    daysRemaining,
    income: currentFlow.income,
    expense: currentFlow.expense,
    net,
    savingsRate,
    burnRatePerDay,
    projectedMonthExpense,
    projectedNet,
    previousExpense: prevFlow.expense,
    momExpenseDeltaPercent,
    alerts,
    suggestions,
  };
}
