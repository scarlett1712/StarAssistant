import { appMonthRange } from "@/shared/domain/time";
import type { CategoryKind } from "../domain/balance";
import { buildFinanceInsights } from "../domain/financeInsights";
import { getBudgetOverview, listTransactions } from "./budgetUseCases";

/** Spending analysis for a month, compared with the month before. */
export async function getFinanceInsights(userId: string, year: number, month: number, now = new Date()) {
  const previous = month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
  const [overview, previousTransactions] = await Promise.all([
    getBudgetOverview(userId, year, month),
    listTransactions(userId, appMonthRange(previous.year, previous.month)),
  ]);

  return buildFinanceInsights({
    year,
    month,
    categories: overview.categories.filter(hasCategoryKind),
    goals: overview.goals,
    transactions: overview.transactions,
    previousTransactions,
    now,
  });
}

/** The database type also allows TRANSFER, which categories never use. */
function hasCategoryKind<C extends { type: string }>(category: C): category is C & { type: CategoryKind } {
  return category.type === "INCOME" || category.type === "EXPENSE";
}
