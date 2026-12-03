import { z } from "zod";
import { messageKey } from "@/shared/application/errors";
import { toOptionalNumber, type ProfileFormInput } from "../domain/profileData";
import { AGE_YEARS, HEIGHT_CM, MAX_NAME_LENGTH, WEIGHT_KG, isWithin } from "@/shared/domain/limits";

/** Largest avatar the server will store. The client shrinks avatars, so a real one is far below this. */
const MAX_AVATAR_CHARS = 400_000;
const AVATAR_PATTERN = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

/**
 * A body measurement, or null when blank. A value outside a plausible range is rejected instead of stored, because it
 * flows into the calorie and water goals and an absurd value overflows their integer columns.
 */
const measurement = (range: { min: number; max: number }) =>
  z
    .unknown()
    .transform(toOptionalNumber)
    .refine((value) => value === null || isWithin(value, range), messageKey("profile.invalidMeasurement"))
    .optional();

/** A display name: real text, trimmed. null and objects used to be stored as the strings "null" and "[object Object]". */
const displayName = z
  .string({ error: messageKey("profile.invalidName") })
  .trim()
  .max(MAX_NAME_LENGTH, messageKey("profile.invalidName"))
  .optional();

/** An avatar is a small data URL of a real image type, or empty to remove it. */
const avatar = z
  .union([z.literal(""), z.null(), z.string()])
  .refine((value) => !value || (value.length <= MAX_AVATAR_CHARS && AVATAR_PATTERN.test(value)), messageKey("profile.invalidImage"))
  .transform((value) => value || null)
  .optional();

export const updateProfileSchema = z.object(
  {
    name: displayName,
    image: avatar,
    gender: z.string({ error: messageKey("profile.invalidGender") }).nullish(),
    activityLevel: z.string({ error: messageKey("profile.invalidActivityLevel") }).nullish(),
    weightKg: measurement(WEIGHT_KG),
    heightCm: measurement(HEIGHT_CM),
    age: measurement(AGE_YEARS),
  },
  { error: messageKey("common.invalidBody") },
);

export interface UpdateProfileInput extends ProfileFormInput {
  /** Omit the name to preserve it. */
  name?: string;
  /** Omit the image to preserve it or send null to clear it. */
  image?: string | null;
}
