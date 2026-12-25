import { getBudgetOverview, listTransactions } from "@/features/budget/application/budgetUseCases";
import { buildFinanceInsights } from "@/features/budget/domain/financeInsights";
import { appMonthRange } from "@/shared/domain/time";
import { withUser } from "@/shared/presentation/http";

export const GET = withUser(async (req, userId) => {
  const { searchParams } = new URL(req.url);
  const now = new Date();
  const year = Math.trunc(Number(searchParams.get("year") || now.getFullYear()));
  const month = Math.trunc(Number(searchParams.get("month") || now.getMonth() + 1));

  const safeYear = year >= 2000 && year <= 2100 ? year : now.getFullYear();
  const safeMonth = month >= 1 && month <= 12 ? month : now.getMonth() + 1;

  const prevYear = safeMonth === 1 ? safeYear - 1 : safeYear;
  const prevMonth = safeMonth === 1 ? 12 : safeMonth - 1;

  const [overview, previousTransactions] = await Promise.all([
    getBudgetOverview(userId, safeYear, safeMonth),
    listTransactions(userId, appMonthRange(prevYear, prevMonth)),
  ]);

  return buildFinanceInsights({
    year: safeYear,
    month: safeMonth,
    categories: overview.categories.filter(
      (c): c is typeof c & { type: "INCOME" | "EXPENSE" } => c.type === "INCOME" || c.type === "EXPENSE",
    ),
    goals: overview.goals,
    transactions: overview.transactions,
    previousTransactions,
    now,
  });
});
