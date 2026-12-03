/**
 * Plausible ranges for values users and the chatbot can submit.
 *
 * Without bounds, a value such as a body weight of 1e9 or a 1e300 payment passes validation, overflows an integer
 * column (a 500) or ruins every total it is added to. The same limits are used by the API schemas, the chatbot tools
 * and the forms, so they cannot drift apart.
 */

/** Body measurements. */
export const WEIGHT_KG = { min: 20, max: 400 } as const;
export const HEIGHT_CM = { min: 50, max: 250 } as const;
export const AGE_YEARS = { min: 1, max: 120 } as const;

/** Daily water goal and a single drink, in millilitres. */
export const WATER_GOAL_ML = { min: 500, max: 6000 } as const;
export const WATER_DRINK_ML = { min: 1, max: 5000 } as const;
/** Reminder times for one day. Hourly from morning to night is 15, so this is generous. */
export const MAX_WATER_SLOTS = 48;

/**
 * Money, in whole đồng. 1e12 is a thousand billion, far beyond any personal budget, and still far below
 * Number.MAX_SAFE_INTEGER, so sums of many such values stay exact.
 */
export const MAX_MONEY_VND = 1_000_000_000_000;

/** Free text. */
export const MAX_NAME_LENGTH = 100;
export const MAX_NOTE_LENGTH = 500;
export const MAX_DESCRIPTION_LENGTH = 2000;

/** A hex colour such as #A172FD. */
export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
/** A 24-hour clock time such as 07:30. */
export const CLOCK_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isWithin(value: number, range: { min: number; max: number }): boolean {
  return Number.isFinite(value) && value >= range.min && value <= range.max;
}
