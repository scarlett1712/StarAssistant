import { addDays, eachDayOfInterval, endOfDay, endOfMonth, endOfWeek, format, isSameDay, parseISO, startOfDay, startOfMonth, startOfWeek, subDays } from "date-fns";
import { MEAL_CATEGORIES, defaultMealTime, mealCategoryForHour } from "./mealCategories";

/**
 * Pure calculations for the meal screen: which days and meals are on show, totals, the 7-day chart and the form
 * defaults. They take every date as an argument, so they can be tested for any day.
 */

/** The meal fields these functions read. */
export interface CalendarMeal {
  eatenAt: string;
  calories: number;
}

/** Weeks start on Monday. */
const WEEK = { weekStartsOn: 1 } as const;

/** The seven days of the week that contains `date`. */
export function weekDaysOf(date: Date): Date[] {
  return eachDayOfInterval({ start: startOfWeek(date, WEEK), end: endOfWeek(date, WEEK) });
}

/** Every day on a month grid for `date`'s month, including the leading and trailing days of neighbouring months. */
export function monthGridDays(date: Date): Date[] {
  return eachDayOfInterval({ start: startOfWeek(startOfMonth(date), WEEK), end: endOfWeek(endOfMonth(date), WEEK) });
}

/**
 * The time window of meals to load: the month grid for `forDate`, widened to include the last 7 days used by the chart.
 * The unscoped list returns only the most recent meals, so earlier months and busy weeks would otherwise be incomplete.
 */
export function mealLoadWindow(forDate: Date, now: Date): { from: Date; to: Date } {
  const from = startOfDay(new Date(Math.min(startOfWeek(startOfMonth(forDate), WEEK).getTime(), subDays(now, 6).getTime())));
  const to = endOfDay(new Date(Math.max(endOfWeek(endOfMonth(forDate), WEEK).getTime(), now.getTime())));
  return { from, to };
}

/** The meals eaten on `day`. */
export function mealsOnDay<T extends CalendarMeal>(meals: T[], day: Date): T[] {
  return meals.filter((m) => isSameDay(parseISO(m.eatenAt), day));
}

export function totalCalories(meals: CalendarMeal[]): number {
  return meals.reduce((sum, m) => sum + m.calories, 0);
}

/** Progress towards the calorie target as a whole percentage, capped at 100. A missing or zero target is treated as 1. */
export function calorieProgressPercent(total: number, target: number): number {
  return Math.min(100, Math.round((total / Math.max(target, 1)) * 100));
}

/** Calories per day for the 7 days ending on `today`, oldest first, labelled dd/MM. */
export function lastSevenDaysChart(meals: CalendarMeal[], today: Date): { name: string; calories: number }[] {
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(today, i - 6);
    return { name: format(day, "dd/MM"), calories: totalCalories(mealsOnDay(meals, day)) };
  });
}

/** Vertical offset in pixels of a meal on a time grid, after removing the rows of hidden hours above it. */
export function mealTopOffset(eatenAtIso: string, hiddenHours: number[], hourRowPx: number): number {
  const d = new Date(eatenAtIso);
  const hours = d.getHours() + d.getMinutes() / 60;
  const hiddenBefore = hiddenHours.filter((h) => h < hours).length;
  return (hours - hiddenBefore) * hourRowPx;
}

/** A meal is shown unless its hour is hidden. */
export function isMealVisible(eatenAtIso: string, hiddenHours: number[]): boolean {
  return !hiddenHours.includes(new Date(eatenAtIso).getHours());
}

export interface MealFormValues {
  mealName: string;
  grams: number | "";
  calories: number | "";
  category: string;
  mealTime: string;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** An empty form for a new meal, with the category and time suggested for `hour` (":00"). */
export function formForHour(hour: number): MealFormValues {
  return { mealName: "", grams: "", calories: "", category: mealCategoryForHour(hour), mealTime: `${pad2(hour)}:00` };
}

/** The category and time to suggest for a new meal added right now. */
export function realTimeDefaults(now: Date): { time: string; category: string } {
  return { time: format(now, "HH:mm"), category: mealCategoryForHour(now.getHours()) };
}

/** The form for editing a saved meal. Zero grams and calories show as empty fields. */
export function formFromMeal(meal: { mealName: string; grams: number; calories: number; eatenAt: string; note?: string | null }): MealFormValues {
  const eaten = parseISO(meal.eatenAt);
  return {
    mealName: meal.mealName,
    grams: meal.grams > 0 ? meal.grams : "",
    calories: meal.calories > 0 ? meal.calories : "",
    category: meal.note || MEAL_CATEGORIES.breakfast,
    mealTime: `${pad2(eaten.getHours())}:${pad2(eaten.getMinutes())}`,
  };
}

/** The category's suggested time, used when the user picks another category. */
export const timeForCategory = defaultMealTime;

/**
 * The request body for saving a meal. Edits keep the meal's original date even when opened from the month grid;
 * new meals use `selectedDate`. The time of day always comes from the form.
 */
export function buildMealPayload(
  form: MealFormValues,
  { selectedDate, editing }: { selectedDate: Date; editing: { id: string; eatenAt: string } | null },
): Record<string, string | number> {
  const eatenAt = editing ? parseISO(editing.eatenAt) : new Date(selectedDate);
  const [h, m] = form.mealTime.split(":");
  eatenAt.setHours(Number(h), Number(m), 0, 0);
  const payload: Record<string, string | number> = {
    mealName: form.mealName.trim(),
    grams: form.grams === "" ? 0 : Number(form.grams),
    calories: form.calories === "" ? 0 : Number(form.calories),
    note: form.category,
    eatenAt: eatenAt.toISOString(),
  };
  if (editing) payload.id = editing.id;
  return payload;
}
