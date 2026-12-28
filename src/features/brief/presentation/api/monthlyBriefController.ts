import { withUser } from "@/shared/presentation/http";
import { yearMonthFrom } from "@/shared/presentation/yearMonthQuery";
import { getMonthlyBrief, regenerateMonthlyBrief } from "../../application/monthlyBriefUseCases";

export const GET = withUser((req, userId) => {
  const { year, month } = yearMonthFrom(req.url);
  return getMonthlyBrief(userId, year, month);
});

export const POST = withUser((req, userId) => {
  const { year, month } = yearMonthFrom(req.url);
  return regenerateMonthlyBrief(userId, year, month);
});
