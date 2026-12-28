import { withUser } from "@/shared/presentation/http";
import { yearMonthFrom } from "@/shared/presentation/yearMonthQuery";
import { getFinanceInsights } from "../../application/financeInsightsUseCases";

export const GET = withUser((req, userId) => {
  const { year, month } = yearMonthFrom(req.url);
  return getFinanceInsights(userId, year, month);
});
