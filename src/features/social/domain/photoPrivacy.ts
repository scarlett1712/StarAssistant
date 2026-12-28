/** The parts of a shared photo that its owner may have chosen to hide from others. */
export interface PhotoWithHiddenFields {
  hideMealCalories: boolean;
  hideTransactionAmount: boolean;
  meal: { id: string; mealName: string; calories: number; note: string | null } | null;
  transaction: { id: string; type: string; amount: number; note: string | null } | null;
}

/** The photo's meal, with the calories removed when the owner hid them and the viewer is someone else. */
export function visibleMeal({ meal, hideMealCalories }: PhotoWithHiddenFields, isOwner: boolean) {
  if (!meal) return null;
  return {
    id: meal.id,
    mealName: meal.mealName,
    note: meal.note,
    calories: isOwner || !hideMealCalories ? meal.calories : null,
  };
}

/** The photo's transaction, with the amount removed when the owner hid it and the viewer is someone else. */
export function visibleTransaction({ transaction, hideTransactionAmount }: PhotoWithHiddenFields, isOwner: boolean) {
  if (!transaction) return null;
  return {
    id: transaction.id,
    type: transaction.type,
    note: transaction.note,
    amount: isOwner || !hideTransactionAmount ? transaction.amount : null,
  };
}
