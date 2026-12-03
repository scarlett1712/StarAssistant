import { readJson, withUser } from "@/shared/presentation/http";
import type { ApiMessageKey } from "@/shared/i18n/apiTranslator";
import { estimateMealCaloriesSchema, suggestPortionsSchema } from "../../application/mealSchemas";
import { estimateMealCalories, suggestPortions } from "../../application/mealUseCases";

const errorCode = "common.serverError" satisfies ApiMessageKey;
/**
 * Each request makes an LLM call. Limit by address (20 a minute) and by account (20 a minute, 300 a day), so an account
 * cannot avoid the limit by changing address and cannot run up a large bill over a day.
 */
const aiRateLimit = (keyPrefix: string) => ({ keyPrefix, limit: 20, windowMs: 60_000 });
const aiUserRateLimit = (keyPrefix: string) => ({ keyPrefix, limit: 300, windowMs: 24 * 60 * 60_000 });

export const estimatePOST = withUser(
  async (req, userId) => estimateMealCalories(userId, estimateMealCaloriesSchema.parse(await readJson(req))),
  { errorCode, rateLimit: aiRateLimit("meal-estimate"), userRateLimit: aiUserRateLimit("meal-estimate-day") },
);

export const suggestPortionsPOST = withUser(
  async (req) => suggestPortions(suggestPortionsSchema.parse(await readJson(req)).mealName),
  { errorCode, rateLimit: aiRateLimit("meal-portions"), userRateLimit: aiUserRateLimit("meal-portions-day") },
);
