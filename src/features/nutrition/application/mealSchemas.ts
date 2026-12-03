import { z } from "zod";
import { MAX_QUERY_RANGE_DAYS, optionalDate } from "@/shared/application/schemaFields";
import { messageKey } from "@/shared/application/errors";

const MISSING_MEAL_ID = messageKey("nutrition.missingMealId");
const MISSING_ESTIMATE_FIELDS = messageKey("nutrition.missingEstimateFields");
const MISSING_MEAL_NAME = messageKey("nutrition.missingMealName");

const INVALID_BODY = { error: messageKey("common.invalidBody") };

const MAX_MEAL_NAME_LENGTH = 100;
const MAX_NOTE_LENGTH = 50;
const MAX_GRAMS = 10_000;
/** The calories column is an Int, so reject decimals and values that do not fit in a meal. */
const MAX_CALORIES = 10_000;

/** Grams must be a finite, nonnegative number of a plausible size. */
const grams = (message: string) => z.number({ error: message }).finite(message).nonnegative(message).max(MAX_GRAMS, message);
/** Calories must be a whole, nonnegative number. */
const calories = (message: string) => z.number({ error: message }).int(message).nonnegative(message).max(MAX_CALORIES, message);

/** Preserve Number(value) coercion and reject invalid numbers to avoid storing NaN. */
const toNumber = (schema: z.ZodNumber) => z.preprocess((v) => Number(v), schema);
const optionalNumber = (schema: z.ZodNumber) =>
  z.preprocess((v) => (v === undefined ? undefined : Number(v)), schema.optional());

/** A meal name must contain text. null and non-strings used to become the strings "null" and "[object Object]". */
const mealName = z
  .string({ error: messageKey("nutrition.invalidMealName") })
  .trim()
  .min(1, messageKey("nutrition.invalidMealName"))
  .max(MAX_MEAL_NAME_LENGTH, messageKey("nutrition.invalidMealName"));

const note = z.string({ error: messageKey("nutrition.invalidNote") }).trim().max(MAX_NOTE_LENGTH, messageKey("nutrition.invalidNote"));

/** An empty string or null means absent. Other values must be valid dates. */
export const createMealSchema = z.object({
  mealName,
  grams: toNumber(grams(messageKey("nutrition.invalidGrams"))),
  calories: toNumber(calories(messageKey("nutrition.invalidCalories"))),
  eatenAt: optionalDate,
  note: note.nullish().transform((v) => v ?? null),
}, INVALID_BODY);

export const updateMealSchema = z.object({
  id: z.string({ error: MISSING_MEAL_ID }).min(1, MISSING_MEAL_ID),
  mealName: mealName.optional(),
  grams: optionalNumber(grams(messageKey("nutrition.invalidGrams"))),
  calories: optionalNumber(calories(messageKey("nutrition.invalidCalories"))),
  eatenAt: optionalDate,
  note: note.nullable().optional(),
}, INVALID_BODY);

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Optional time window for the meal list. Without it the list returns only the most recent meals. With it, every meal
 * in the window is returned so month and week views are complete. Both ends are required together, and the window is
 * capped so a single request cannot read the whole history.
 */
export const listMealsQuerySchema = z
  .object({
    from: z.preprocess((v) => v || undefined, z.coerce.date({ error: messageKey("common.invalidDate") }).optional()),
    to: z.preprocess((v) => v || undefined, z.coerce.date({ error: messageKey("common.invalidDate") }).optional()),
  })
  .refine(({ from, to }) => (from === undefined) === (to === undefined), { message: messageKey("common.invalidDateRange") })
  .refine(({ from, to }) => !from || !to || (to >= from && to.getTime() - from.getTime() <= MAX_QUERY_RANGE_DAYS * DAY_MS), {
    message: messageKey("common.invalidDateRange"),
  });

export type ListMealsQuery = z.infer<typeof listMealsQuerySchema>;

export const deleteMealSchema = z.object({
  id: z.string({ error: MISSING_MEAL_ID }).min(1, MISSING_MEAL_ID),
}, INVALID_BODY);

/** Limit the length of text submitted to the LLM. */
const MAX_AI_TEXT = 200;

export const estimateMealCaloriesSchema = z
  .object({
    mealId: z.string().min(1).optional(),
    mealName: z.string().min(1).max(MAX_AI_TEXT).optional(),
    portionLabel: z.string().min(1).max(MAX_AI_TEXT).optional(),
    portionValue: z.string().max(MAX_AI_TEXT).nullish(),
  }, INVALID_BODY)
  .refine((v) => !!(v.mealId || v.mealName), { message: MISSING_ESTIMATE_FIELDS });

export const suggestPortionsSchema = z.object({
  mealName: z.string({ error: MISSING_MEAL_NAME }).min(1, MISSING_MEAL_NAME).max(MAX_AI_TEXT, MISSING_MEAL_NAME),
}, INVALID_BODY);

export interface CreateMealInput {
  mealName: string;
  grams: number;
  calories: number;
  /** An omitted date defaults to the current time. */
  eatenAt?: Date;
  note?: string | null;
}

export interface UpdateMealInput {
  mealName?: string;
  grams?: number;
  calories?: number;
  eatenAt?: Date;
  note?: string | null;
}

export interface EstimateMealCaloriesInput {
  mealId?: string;
  mealName?: string;
  portionLabel?: string;
  /** Optional portion size: "small", "medium" or "large". */
  portionValue?: string | null;
}
