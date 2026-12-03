import type { MealResponse } from "@/shared/client/apiTypes";

/** Meal as returned by /api/meals. The note field stores the meal category (see MEAL_CATEGORIES). */
export type Meal = MealResponse;

/** Meal category display settings: label, emoji, Tailwind classes and time grid color. */
export type MealCategoryDetails = { label: string; emoji: string; bg: string; fill: string; border: string; text: string };
