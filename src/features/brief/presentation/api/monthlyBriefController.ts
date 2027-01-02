import { HttpError } from "@/shared/application/errors";
import { checkSharedRateLimit } from "@/shared/infrastructure/sharedRateLimiter";
import { withUser } from "@/shared/presentation/http";
import { yearMonthFrom } from "@/shared/presentation/yearMonthQuery";
import { getMonthlyBrief, regenerateMonthlyBrief } from "../../application/monthlyBriefUseCases";

const REGENERATE_LIMIT = { maxRequests: 5, windowMs: 60 * 60_000 };

export const GET = withUser((req, userId) => {
  const { year, month } = yearMonthFrom(req.url);
  return getMonthlyBrief(userId, year, month);
});

export const POST = withUser(async (req, userId) => {
  const limit = await checkSharedRateLimit(`brief-regenerate:${userId}`, REGENERATE_LIMIT);
  if (!limit.success) throw new HttpError(429, "common.tooManyRequests");
  const { year, month } = yearMonthFrom(req.url);
  return regenerateMonthlyBrief(userId, year, month);
});
