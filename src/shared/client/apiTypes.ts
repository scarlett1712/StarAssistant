/**
 * Shapes of API responses that more than one feature reads. Dates arrive as ISO strings because they have been through JSON.
 * Feature type files re-export from here, so a screen keeps importing from its own feature.
 */

/** GET /api/profile: the health profile row, or null fields before the user fills it in. */
export type ProfileResponse = {
  gender: string | null;
  heightCm: number | null;
  weightKg: number | null;
  age: number | null;
  activityLevel: string | null;
  dailyCalories: number | null;
  /** The user's avatar, as a data URL. */
  image?: string | null;
};

/** One meal from /api/meals. `note` stores the meal category. */
export type MealResponse = {
  id: string;
  mealName: string;
  calories: number;
  grams: number;
  eatenAt: string;
  note?: string | null;
  _count?: { diaryPhotos?: number };
};

export type WaterGoal = { dailyTargetMl: number };
export type WaterLog = { id: string; amountMl: number; loggedAt: string };
export type WaterSlot = { id: string; slotTime: string; amountMl: number };

/** GET /api/water. */
export type WaterResponse = { goal: WaterGoal | null; logs: WaterLog[]; slots?: WaterSlot[] };

export type AccountResponse = {
  id: string;
  name: string;
  balance: number;
  color: string;
  startingBalance?: number;
};

export type CategoryResponse = {
  id: string;
  name: string;
  type: "INCOME" | "EXPENSE";
  color: string;
};

/** One hit from GET /api/search. */
export type SearchResultResponse = {
  id: string;
  title: string;
  type: string;
  href: string;
  desc: string;
};
