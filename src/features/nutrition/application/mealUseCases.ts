import { notFound } from "@/shared/application/errors";
import { parseCalorieEstimate, parsePortionSuggestions, type PortionOption } from "../domain/aiResponse";
import { estimateCaloriesHeuristically } from "../domain/calorieHeuristic";
import { mealRepository } from "../infrastructure/mealRepository";
import { nutritionAiClient } from "../infrastructure/nutritionAiClient";
import type { CreateMealInput, EstimateMealCaloriesInput, ListMealsQuery, UpdateMealInput } from "./mealSchemas";
import {
  CALORIE_SYSTEM_PROMPT,
  PORTIONS_SYSTEM_PROMPT,
  buildCalorieEstimationPrompt,
  buildPortionSuggestionPrompt,
} from "./nutritionPrompts";

const RECENT_MEAL_LIMIT = 50;

/**
 * Meals for the nutrition and dashboard screens. With a window, every meal inside it (newest first) so that month and
 * week views are complete. Without one, the most recent meals.
 */
export function listRecentMeals(userId: string, range?: ListMealsQuery) {
  if (range?.from && range.to) return mealRepository.findBetween(userId, range.from, range.to);
  return mealRepository.findRecent(userId, RECENT_MEAL_LIMIT);
}

/** Meals since the supplied timestamp, newest first, for the chatbot's nutrition history. */
export function listMealsSince(userId: string, since: Date) {
  return mealRepository.findSince(userId, since);
}

/** Log a meal from either the nutrition screen or the chatbot's log_meal tool. */
export function createMealEntry(userId: string, input: CreateMealInput) {
  return mealRepository.create(userId, {
    mealName: input.mealName,
    grams: input.grams,
    calories: input.calories,
    eatenAt: input.eatenAt ?? new Date(),
    note: input.note ?? null,
  });
}

export function updateMealEntry(userId: string, id: string, input: UpdateMealInput) {
  return mealRepository.update(userId, id, input);
}

export async function deleteMealEntry(userId: string, id: string, options?: { deletePhotos?: boolean }) {
  if (options?.deletePhotos) {
    await mealRepository.deleteLinkedPhotos(userId, id);
  }
  return mealRepository.delete(userId, id);
}

/** Estimate calories with AI or a fallback heuristic, updating the meal if mealId is provided. */
export async function estimateMealCalories(userId: string, input: EstimateMealCaloriesInput) {
  const meal = input.mealId ? await mealRepository.findById(userId, input.mealId) : null;
  if (input.mealId && !meal) throw notFound("nutrition.mealNotFound");

  const targetName = meal?.mealName || input.mealName || "";
  const portionLabel = input.portionLabel || "1 phần vừa";

  const text = await nutritionAiClient.complete({
    systemPrompt: CALORIE_SYSTEM_PROMPT,
    userPrompt: buildCalorieEstimationPrompt(targetName, portionLabel, input.portionValue),
    purpose: "calorie estimation",
  });

  let estimate = parseCalorieEstimate(text ?? "");
  let source: "ai" | "heuristic" = "ai";
  if (estimate.calories <= 0) {
    source = "heuristic";
    estimate = estimateCaloriesHeuristically(targetName, portionLabel, input.portionValue);
  }

  if (meal) {
    const updatedMeal = await mealRepository.update(userId, meal.id, { calories: estimate.calories });
    return { success: true, source, meal: updatedMeal, calories: estimate.calories, explanation: estimate.explanation };
  }
  return { success: true, source, calories: estimate.calories, explanation: estimate.explanation };
}

/** Suggest three portions with AI, falling back to the default portions on failure. */
export async function suggestPortions(mealName: string): Promise<{ portions: PortionOption[] }> {
  const text = await nutritionAiClient.complete({
    systemPrompt: PORTIONS_SYSTEM_PROMPT,
    userPrompt: buildPortionSuggestionPrompt(mealName),
    purpose: "portions suggestion",
  });
  return { portions: parsePortionSuggestions(text ?? "") };
}
