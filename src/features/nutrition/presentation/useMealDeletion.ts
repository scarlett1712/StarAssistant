import { useState } from "react";
import { useTranslations } from "next-intl";
import { notifyDataChanged } from "@/shared/client/cacheSync";
import { API_ROUTES, withQuery } from "@/shared/config/routes";
import { TOAST_DURATION, useConfirm, useToast } from "@/shared/ui/components";
import type { Meal } from "./components/mealTypes";

interface Options {
  meals: Meal[];
  reloadMeals: () => void;
  showToast: (message: string) => void;
  /** Called after a meal was deleted, for example to close its details dialog. */
  onDeleted: () => void;
}

/**
 * Deleting a meal. A meal with linked diary photos asks whether to delete the photos too, in a dialog the screen
 * renders from `deletingMeal`. Other meals use a plain confirmation.
 */
export function useMealDeletion({ meals, reloadMeals, showToast, onDeleted }: Options) {
  const t = useTranslations("nutrition");
  const tc = useTranslations("common");
  const toast = useToast();
  const confirm = useConfirm();
  const [deletingMeal, setDeletingMeal] = useState<Meal | null>(null);

  async function executeDeleteMeal(id: string, deletePhotos: boolean) {
    try {
      const res = await fetch(withQuery(API_ROUTES.meals.root, { id, deletePhotos: deletePhotos ? "1" : undefined }), {
        method: "DELETE",
      });
      if (res.ok) {
        onDeleted();
        showToast(t("meal.toast.deleted"));
        notifyDataChanged("meals");
        if (deletePhotos) notifyDataChanged("diary");
        reloadMeals();
      }
    } catch (e) {
      console.error(e);
      toast.error(t("meal.toast.deleteFailed"), { durationMs: TOAST_DURATION.long });
    }
  }

  async function deleteMeal(id: string) {
    const meal = meals.find((m) => m.id === id);
    if (meal && (meal._count?.diaryPhotos ?? 0) > 0) {
      setDeletingMeal(meal);
      return;
    }
    const confirmed = await confirm({
      title: t("meal.deleteConfirm.title"),
      message: t("meal.deleteConfirm.message"),
      cancelLabel: tc("action.close"),
    });
    if (!confirmed) return;
    await executeDeleteMeal(id, false);
  }

  return { deletingMeal, setDeletingMeal, deleteMeal, executeDeleteMeal };
}
