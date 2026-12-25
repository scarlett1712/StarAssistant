import { getMonthlyBrief } from "@/features/brief/application/monthlyBriefUseCases";
import { withUser } from "@/shared/presentation/http";

function parseYearMonth(url: string) {
  const { searchParams } = new URL(url);
  const now = new Date();
  const year = Math.trunc(Number(searchParams.get("year") || now.getFullYear()));
  const month = Math.trunc(Number(searchParams.get("month") || now.getMonth() + 1));
  return {
    year: year >= 2000 && year <= 2100 ? year : now.getFullYear(),
    month: month >= 1 && month <= 12 ? month : now.getMonth() + 1,
  };
}

export const GET = withUser(async (req, userId) => {
  const { year, month } = parseYearMonth(req.url);
  return getMonthlyBrief(userId, year, month, false);
});

export const POST = withUser(async (req, userId) => {
  const { year, month } = parseYearMonth(req.url);
  return getMonthlyBrief(userId, year, month, true);
});
