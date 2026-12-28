import {
  createMealEntry,
  deleteMealEntry,
  listMealsSince,
  updateMealEntry,
} from "@/features/nutrition/application/mealUseCases";
import { createMealSchema, updateMealSchema } from "@/features/nutrition/application/mealSchemas";
import { getHealthProfile, recalculateProfileGoals } from "@/features/profile/application/profileUseCases";
import { logWaterSchema } from "@/features/water/application/waterSchemas";
import { logWater } from "@/features/water/application/waterUseCases";
import { AGE_YEARS, HEIGHT_CM, WEIGHT_KG } from "@/shared/domain/limits";
import { chatRepository } from "../../infrastructure/chatRepository";
import { clampInt, daysAgo, inRange, invalidArgs, str, type ToolHandlers } from "./toolArgs";

const MAX_HISTORY_DAYS = 90;
const DEFAULT_HISTORY_DAYS = 7;

/** Health profile, water and meals. */
export const healthTools = {
  async get_profile({ userId }) {
    const profile = await getHealthProfile(userId);
    return profile || { message: "Chưa có thông tin hồ sơ sức khỏe." };
  },
  async update_profile_and_recalculate_goals({ args, userId }) {
    const { dailyCalories, dailyTargetMl } = await recalculateProfileGoals(userId, {
      gender: str(args.gender),
      weightKg: inRange(args.weightKg, WEIGHT_KG),
      heightCm: inRange(args.heightCm, HEIGHT_CM),
      age: inRange(args.age, AGE_YEARS),
      activityLevel: str(args.activityLevel),
    });
    return {
      success: true,
      dailyCalories,
      dailyTargetMl,
      message: `Đã cập nhật mục tiêu mới: Calo là ${dailyCalories} kcal, nước uống là ${dailyTargetMl} ml nha bạn iu! 🌟`,
    };
  },
  async log_water({ args, userId, sessionId }) {
    const parsed = logWaterSchema.safeParse({ amountMl: args.amountMl });
    if (!parsed.success) return invalidArgs(parsed.error);
    const { amountMl } = parsed.data;
    const log = await logWater(userId, { amountMl });
    await chatRepository.logAction(sessionId, "LOG_WATER", log);
    return { success: true, amountMl, message: `Đã ghi nhận bạn iu uống ${amountMl}ml nước nha! 💧` };
  },
  async get_water_history({ args, userId }) {
    const days = clampInt(args.days, 1, MAX_HISTORY_DAYS, DEFAULT_HISTORY_DAYS);
    const waterLogs = await chatRepository.waterLogsSince(userId, daysAgo(days));
    return { success: true, days, logsCount: waterLogs.length, waterLogs };
  },
  async log_meal({ args, userId, sessionId }) {
    const mealName = str(args.mealName);
    if (!mealName) return { error: "Thiếu tên món ăn" };
    const parsed = createMealSchema.safeParse({
      mealName,
      calories: args.calories,
      grams: args.grams || 100,
      note: str(args.note) || "Vặt",
    });
    if (!parsed.success) return invalidArgs(parsed.error);
    const meal = await createMealEntry(userId, parsed.data);
    await chatRepository.logAction(sessionId, "ADD_MEAL", meal);
    const { calories } = parsed.data;
    return { success: true, mealName, calories, message: `Đã ghi nhận món "${mealName}" (${calories} kcal) rồi nè! 🍛` };
  },
  async get_nutrition_history({ args, userId }) {
    const days = clampInt(args.days, 1, MAX_HISTORY_DAYS, DEFAULT_HISTORY_DAYS);
    const meals = await listMealsSince(userId, daysAgo(days));
    return { success: true, days, mealsCount: meals.length, meals };
  },
  async update_meal({ args, userId, sessionId }) {
    const id = str(args.id);
    if (!id) return { error: "Thiếu ID bữa ăn" };
    const parsed = updateMealSchema.safeParse({
      mealName: str(args.mealName),
      calories: args.calories !== undefined ? Number(args.calories) : undefined,
      grams: args.grams !== undefined ? Number(args.grams) : undefined,
      note: str(args.note),
    });
    if (!parsed.success) return invalidArgs(parsed.error);
    const updated = await updateMealEntry(userId, id, parsed.data);
    await chatRepository.logAction(sessionId, "UPDATE_MEAL", updated);
    return { success: true, meal: updated, message: "Đã cập nhật bữa ăn rồi nha! 🍽️" };
  },
  async delete_meal({ args, userId, sessionId }) {
    const id = str(args.id);
    if (!id) return { error: "Thiếu ID bữa ăn" };
    await deleteMealEntry(userId, id);
    await chatRepository.logAction(sessionId, "DELETE_MEAL", { id });
    return { success: true, id, message: "Đã xóa bữa ăn rồi nha! 🗑️" };
  },
} satisfies ToolHandlers;
