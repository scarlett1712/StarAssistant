import { useState } from "react";
import { useTranslations } from "next-intl";
import { notifyDataChanged } from "@/shared/client/cacheSync";
import { apiErrorMessage, apiRequest } from "@/shared/client/api";
import { emitStarNotification } from "@/shared/client/appEvents";
import { API_ROUTES } from "@/shared/config/routes";
import { TOAST_DURATION, useToast } from "@/shared/ui/components";
import { MEAL_CATEGORIES } from "@/features/nutrition/domain/mealCategories";
import { buildMealPayload, formForHour, formFromMeal, realTimeDefaults, timeForCategory } from "@/features/nutrition/domain/mealCalendar";
import type { Meal } from "./components/mealTypes";

interface Options {
  selectedDate: Date;
  /** Reload the meal list after a save. */
  reloadMeals: () => void;
  /** Show a success toast with the screen's standard duration. */
  showToast: (message: string) => void;
}

/** State and actions of the add/edit meal dialog: the form fields, which meal is being edited, and saving. */
export function useMealForm({ selectedDate, reloadMeals, showToast }: Options) {
  const t = useTranslations("nutrition");
  const tc = useTranslations("common");
  const toast = useToast();

  const [showAddModal, setShowAddModal] = useState(false);
  const [editingMeal, setEditingMeal] = useState<Meal | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [mealName, setMealName] = useState("");
  const [grams, setGrams] = useState<number | "">("");
  const [calories, setCalories] = useState<number | "">("");
  const [category, setCategory] = useState<string>(MEAL_CATEGORIES.breakfast);
  const [mealTime, setMealTime] = useState("07:00");

  /** Picking a category also moves the time to that meal's usual time. */
  const selectCategory = (cat: string) => {
    setCategory(cat);
    setMealTime(timeForCategory(cat));
  };

  const closeFormModal = () => {
    setShowAddModal(false);
    setEditingMeal(null);
  };

  const openEditMeal = (meal: Meal) => {
    const form = formFromMeal(meal);
    setEditingMeal(meal);
    setMealName(form.mealName);
    setGrams(form.grams);
    setCalories(form.calories);
    setCategory(form.category);
    setMealTime(form.mealTime);
    setShowAddModal(true);
  };

  /** The "add meal" button: an empty form with the category and time suggested for right now. */
  const openNewMeal = () => {
    const defaults = realTimeDefaults(new Date());
    setMealName("");
    setGrams("");
    setCalories("");
    setEditingMeal(null);
    setCategory(defaults.category);
    setMealTime(defaults.time);
    setShowAddModal(true);
  };

  /** Clicking an empty hour on the time grid: an empty form for that hour. */
  const openNewMealAtHour = (hour: number) => {
    const form = formForHour(hour);
    setMealName(form.mealName);
    setGrams(form.grams);
    setCalories(form.calories);
    setCategory(form.category);
    setMealTime(form.mealTime);
    setShowAddModal(true);
  };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    if (!mealName.trim()) return;

    const method = editingMeal ? "PATCH" : "POST";
    const body = buildMealPayload({ mealName, grams, calories, category, mealTime }, { selectedDate, editing: editingMeal });

    setIsSubmitting(true);
    try {
      const saved = await apiRequest<{ id: string; mealName: string }>(API_ROUTES.meals.root, { method, body });

      setMealName("");
      setGrams("");
      setCalories("");
      setCategory(MEAL_CATEGORIES.breakfast);
      setEditingMeal(null);
      setShowAddModal(false);
      showToast(editingMeal ? t("meal.toast.updated") : tc("mealForm.saved"));
      notifyDataChanged("meals");
      reloadMeals();

      // Trigger Star AI calorie portion estimation
      if (method === "POST" && saved && saved.id) {
        emitStarNotification({
          type: "meal-estimate",
          message: tc("mealForm.loggedNotice", { mealName: saved.mealName }),
          mealId: saved.id,
          mealName: saved.mealName,
        });
      }
    } catch (e) {
      toast.error(apiErrorMessage(e, tc("mealForm.saveFailed")), { durationMs: TOAST_DURATION.long });
    } finally {
      setIsSubmitting(false);
    }
  }

  return {
    showAddModal, editingMeal, isSubmitting,
    mealName, setMealName, grams, setGrams, calories, setCalories, category, mealTime, setMealTime,
    selectCategory, closeFormModal, openEditMeal, openNewMeal, openNewMealAtHour, onSubmit,
  };
}
