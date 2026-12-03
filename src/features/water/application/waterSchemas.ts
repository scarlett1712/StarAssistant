import { z } from "zod";
import { optionalDate } from "@/shared/application/schemaFields";
import { messageKey } from "@/shared/application/errors";
import { CLOCK_TIME_PATTERN, MAX_WATER_SLOTS, WATER_DRINK_ML, WATER_GOAL_ML } from "@/shared/domain/limits";

/** The goal and each drink are stored in Int columns, so they must be whole numbers within a plausible range. */
export const setWaterGoalSchema = z.object({
  dailyTargetMl: z.coerce
    .number({ error: messageKey("water.invalidGoal") })
    .int(messageKey("water.invalidGoal"))
    .positive(messageKey("water.goalMustBePositive"))
    .min(WATER_GOAL_ML.min, messageKey("water.invalidGoal"))
    .max(WATER_GOAL_ML.max, messageKey("water.invalidGoal")),
  // Reminder times: valid HH:mm, no repeats (a repeated time sends the same reminder twice), and a sensible number.
  slots: z
    .array(z.string().regex(CLOCK_TIME_PATTERN, messageKey("water.invalidSlot")))
    .max(MAX_WATER_SLOTS, messageKey("water.invalidSlot"))
    .nullish()
    .transform((v) => (v ? [...new Set(v)].sort() : undefined)),
});

export const logWaterSchema = z.object({
  amountMl: z.coerce
    .number({ error: messageKey("water.invalidAmount") })
    .int(messageKey("water.invalidAmount"))
    .positive(messageKey("water.amountMustBePositive"))
    .min(WATER_DRINK_ML.min, messageKey("water.invalidAmount"))
    .max(WATER_DRINK_ML.max, messageKey("water.invalidAmount")),
  // An empty string or null defaults to the current time, matching previous behavior.
  loggedAt: optionalDate,
});

/** Operation type for POST /api/water. */
export const waterPostKindSchema = z.object(
  { type: z.enum(["goal", "log"], { error: messageKey("common.invalidData") }).optional() },
  { error: messageKey("common.invalidBody") },
);

export const deleteWaterEntrySchema = z.object({
  id: z.string({ error: messageKey("common.missingId") }).min(1, messageKey("common.missingId")),
  type: z.enum(["log", "slot"]).catch("log"),
});

export interface SetWaterGoalInput {
  dailyTargetMl: number;
  /** User-selected times in HH:mm format. Omit them for hourly reminders from 08:00 through 22:00. */
  slots?: string[];
}

export interface LogWaterInput {
  amountMl: number;
  loggedAt?: Date;
}
