import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../infrastructure/mealRepository", () => ({
  mealRepository: {
    findRecent: vi.fn(),
    findBetween: vi.fn(),
    findSince: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}));
vi.mock("../infrastructure/nutritionAiClient", () => ({
  nutritionAiClient: { complete: vi.fn() },
}));

import { HttpError } from "@/shared/application/errors";
import { DEFAULT_PORTIONS } from "../domain/aiResponse";
import { mealRepository } from "../infrastructure/mealRepository";
import { nutritionAiClient } from "../infrastructure/nutritionAiClient";
import { createMealSchema, estimateMealCaloriesSchema, listMealsQuerySchema, updateMealSchema } from "./mealSchemas";
import { createMealEntry, estimateMealCalories, listRecentMeals, suggestPortions } from "./mealUseCases";

const meal = { id: "m1", userId: "u1", mealName: "Phở bò", grams: 300, calories: 0 };

describe("meal use cases", () => {
  beforeEach(() => vi.clearAllMocks());

  it("listRecentMeals reads the last 50 meals", async () => {
    await listRecentMeals("u1");
    expect(mealRepository.findRecent).toHaveBeenCalledWith("u1", 50);
  });

  it("listRecentMeals returns every meal in the window when a range is given", async () => {
    const from = new Date("2026-11-01T00:00:00Z");
    const to = new Date("2026-11-30T23:59:59Z");

    await listRecentMeals("u1", { from, to });

    expect(mealRepository.findBetween).toHaveBeenCalledWith("u1", from, to);
    expect(mealRepository.findRecent).not.toHaveBeenCalled();
  });

  it("createMealEntry defaults eatenAt to now and note to null", async () => {
    const before = Date.now();
    await createMealEntry("u1", { mealName: "Cơm", grams: 200, calories: 400 });

    const [userId, data] = vi.mocked(mealRepository.create).mock.calls[0];
    expect(userId).toBe("u1");
    expect(data).toMatchObject({ mealName: "Cơm", grams: 200, calories: 400, note: null });
    expect(data.eatenAt.getTime()).toBeGreaterThanOrEqual(before);
  });

  it("estimateMealCalories throws 404 when the meal is not the user's", async () => {
    vi.mocked(mealRepository.findById).mockResolvedValue(null);
    await expect(estimateMealCalories("u1", { mealId: "m1", portionLabel: "Bát vừa" })).rejects.toMatchObject({
      status: 404,
      code: "nutrition.mealNotFound",
    });
    expect(HttpError).toBeDefined();
  });

  it("estimateMealCalories saves the AI estimate", async () => {
    vi.mocked(mealRepository.findById).mockResolvedValue(meal as never);
    vi.mocked(nutritionAiClient.complete).mockResolvedValue('{"calories": 480, "explanation": "Star nè 🍜"}');
    vi.mocked(mealRepository.update).mockResolvedValue({ ...meal, calories: 480 } as never);

    const result = await estimateMealCalories("u1", { mealId: "m1", portionLabel: "Bát vừa", portionValue: "medium" });

    expect(vi.mocked(nutritionAiClient.complete).mock.calls[0][0].userPrompt).toContain('Món ăn: "Phở bò"');
    expect(mealRepository.update).toHaveBeenCalledWith("u1", "m1", { calories: 480 });
    expect(result).toEqual({ success: true, source: "ai", meal: { ...meal, calories: 480 }, calories: 480, explanation: "Star nè 🍜" });
  });

  it("estimateMealCalories estimates by mealName without a mealId and saves nothing", async () => {
    vi.mocked(nutritionAiClient.complete).mockResolvedValue('{"calories": 350, "explanation": "Ước lượng nhanh"}');

    const result = await estimateMealCalories("u1", { mealName: "Bún chả", portionLabel: "Phần vừa" });

    expect(mealRepository.findById).not.toHaveBeenCalled();
    expect(vi.mocked(nutritionAiClient.complete).mock.calls[0][0].userPrompt).toContain('Món ăn: "Bún chả"');
    expect(mealRepository.update).not.toHaveBeenCalled();
    expect(result).toEqual({ success: true, source: "ai", calories: 350, explanation: "Ước lượng nhanh" });
  });

  it("estimateMealCalories falls back to the heuristic when the AI fails", async () => {
    vi.mocked(mealRepository.findById).mockResolvedValue(meal as never);
    vi.mocked(nutritionAiClient.complete).mockResolvedValue(null);

    const result = await estimateMealCalories("u1", { mealId: "m1", portionLabel: "Bát lớn", portionValue: "large" });

    // Noodle soup (300) plus beef (200), scaled by 1.35, gives 675.
    expect(mealRepository.update).toHaveBeenCalledWith("u1", "m1", { calories: 675 });
    expect(result.explanation).toContain("675 kcal");
  });

  it("suggestPortions returns defaults when the AI fails", async () => {
    vi.mocked(nutritionAiClient.complete).mockResolvedValue(null);
    expect(await suggestPortions("Phở")).toEqual({ portions: DEFAULT_PORTIONS });
  });
});

describe("meal schemas", () => {
  it("createMealSchema coerces numbers and treats empty eatenAt as missing", () => {
    expect(createMealSchema.parse({ mealName: "Cơm", grams: "150", calories: 300, eatenAt: "" })).toEqual({
      mealName: "Cơm",
      grams: 150,
      calories: 300,
      note: null,
    });
  });

  it("createMealSchema rejects non-numeric calories", () => {
    expect(() => createMealSchema.parse({ mealName: "Cơm", grams: 1, calories: "abc" })).toThrow("nutrition.invalidCalories");
  });

  it("createMealSchema rejects decimal or oversized calories that the Int column cannot store", () => {
    expect(() => createMealSchema.parse({ mealName: "Cơm", grams: 1, calories: 12.5 })).toThrow("nutrition.invalidCalories");
    expect(() => createMealSchema.parse({ mealName: "Cơm", grams: 1, calories: 1e12 })).toThrow("nutrition.invalidCalories");
    expect(() => createMealSchema.parse({ mealName: "Cơm", grams: 1, calories: -1 })).toThrow("nutrition.invalidCalories");
  });

  it("meal names must be non-empty text and are trimmed", () => {
    expect(() => createMealSchema.parse({ mealName: "   ", grams: 1, calories: 1 })).toThrow("nutrition.invalidMealName");
    expect(() => createMealSchema.parse({ mealName: null, grams: 1, calories: 1 })).toThrow("nutrition.invalidMealName");
    expect(createMealSchema.parse({ mealName: "  Phở  ", grams: 1, calories: 1 }).mealName).toBe("Phở");
  });

  it("updateMealSchema no longer turns null into the string 'null' or accepts an empty name", () => {
    expect(() => updateMealSchema.parse({ id: "m1", mealName: null })).toThrow("nutrition.invalidMealName");
    expect(() => updateMealSchema.parse({ id: "m1", mealName: "" })).toThrow("nutrition.invalidMealName");
    expect(updateMealSchema.parse({ id: "m1" })).toEqual({ id: "m1" });
  });

  it("updateMealSchema keeps only provided fields and trims the name", () => {
    expect(updateMealSchema.parse({ id: "m1", mealName: "  Phở  ", grams: "200" })).toEqual({
      id: "m1",
      mealName: "Phở",
      grams: 200,
    });
    expect(() => updateMealSchema.parse({ mealName: "x" })).toThrow("nutrition.missingMealId");
  });

  it("estimateMealCaloriesSchema requires a mealId or a mealName", () => {
    expect(() => estimateMealCaloriesSchema.parse({ portionLabel: "Bát vừa" })).toThrow(
      "nutrition.missingEstimateFields",
    );
  });

  it("estimateMealCaloriesSchema accepts a mealName without a mealId", () => {
    expect(estimateMealCaloriesSchema.parse({ mealName: "Bún chả", portionLabel: "Phần vừa" })).toMatchObject({
      mealName: "Bún chả",
    });
  });
});

describe("listMealsQuerySchema", () => {
  it("allows no window, which keeps the recent-meals behaviour", () => {
    expect(listMealsQuerySchema.parse({ from: null, to: null })).toEqual({ from: undefined, to: undefined });
    expect(listMealsQuerySchema.parse({ from: "", to: "" })).toEqual({ from: undefined, to: undefined });
  });

  it("parses a valid window", () => {
    const parsed = listMealsQuerySchema.parse({ from: "2026-11-01T00:00:00.000Z", to: "2026-11-30T23:59:59.000Z" });
    expect(parsed.from).toEqual(new Date("2026-11-01T00:00:00.000Z"));
    expect(parsed.to).toEqual(new Date("2026-11-30T23:59:59.000Z"));
  });

  it("requires both ends together", () => {
    expect(() => listMealsQuerySchema.parse({ from: "2026-11-01T00:00:00Z", to: null })).toThrow("common.invalidDateRange");
    expect(() => listMealsQuerySchema.parse({ from: null, to: "2026-11-30T00:00:00Z" })).toThrow("common.invalidDateRange");
  });

  it("rejects a reversed or oversized window and invalid dates", () => {
    expect(() => listMealsQuerySchema.parse({ from: "2026-11-30T00:00:00Z", to: "2026-11-01T00:00:00Z" })).toThrow("common.invalidDateRange");
    expect(() => listMealsQuerySchema.parse({ from: "2020-01-01T00:00:00Z", to: "2026-01-01T00:00:00Z" })).toThrow("common.invalidDateRange");
    expect(() => listMealsQuerySchema.parse({ from: "nope", to: "2026-01-01T00:00:00Z" })).toThrow("common.invalidDate");
  });
});
