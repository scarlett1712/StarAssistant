import { format } from "date-fns";
import { defaultMealTime, mealCategoryForHour } from "@/features/nutrition/domain/mealCategories";
import { fromDateInputValue, toDateInputValue } from "@/shared/domain/time";
import type { Account, Transaction, TransactionType } from "@/features/budget/presentation/types";

/**
 * State of the "take a photo" dialog as a reducer, so each user action is one named, testable step. A photo can be linked
 * to a meal and a transaction, either an existing one or a new one that is created only when the photo is saved.
 */

export interface RecentMeal {
  id: string;
  mealName: string;
  calories: number;
  grams: number;
  note: string | null;
}

export interface PendingNewMeal {
  mealName: string;
  grams: number;
  calories: number;
  note: string;
  eatenAt: string;
}

export interface PendingNewTransaction {
  amount: number;
  type: TransactionType;
  categoryId: string | null;
  fromAccountId: string | null;
  toAccountId: string | null;
  note: string | null;
  occurredAt: string;
}

export type Panel = "meal" | "budget";
export type LinkMode = "new" | "existing";
export type TxMenu = "category" | "from" | "to";

export interface DiaryCaptureState {
  imageData: string | null;
  caption: string;
  activePanel: Panel | null;
  mealMode: LinkMode;
  txMode: LinkMode;

  // Linked existing OR pending new (only persisted when Save Photo is clicked)
  linkedMeal: RecentMeal | null;
  pendingNewMeal: PendingNewMeal | null;
  linkedTx: Transaction | null;
  pendingNewTx: PendingNewTransaction | null;

  // Inline meal form
  mealName: string;
  mealCategory: string;
  mealTime: string;
  mealGrams: string;
  mealCalories: string;

  // Inline transaction form
  txType: TransactionType;
  txAmount: string;
  txFromAccountId: string;
  txToAccountId: string;
  txCategoryId: string;
  txDate: string;
  txNote: string;
  txMenu: TxMenu | null;
}

export function initialDiaryCaptureState(now: Date): DiaryCaptureState {
  return {
    imageData: null,
    caption: "",
    activePanel: null,
    mealMode: "new",
    txMode: "new",
    linkedMeal: null,
    pendingNewMeal: null,
    linkedTx: null,
    pendingNewTx: null,
    mealName: "",
    mealCategory: mealCategoryForHour(now.getHours()),
    mealTime: format(now, "HH:mm"),
    mealGrams: "",
    mealCalories: "",
    txType: "EXPENSE",
    txAmount: "",
    txFromAccountId: "",
    txToAccountId: "",
    txCategoryId: "",
    txDate: toDateInputValue(now),
    txNote: "",
    txMenu: null,
  };
}

/** One "set this field" action per field, so a plain input needs no action of its own. */
export type SetField = { [K in keyof DiaryCaptureState]: { type: "set"; field: K; value: DiaryCaptureState[K] } }[keyof DiaryCaptureState];

/** Build the action that sets `field` to `value`. The generic ties the two together, so a wrong value type is a compile error. */
export function setField<K extends keyof DiaryCaptureState>(field: K, value: DiaryCaptureState[K]): DiaryCaptureAction {
  return { type: "set", field, value } as SetField;
}

export type DiaryCaptureAction =
  | SetField
  /** Clear the photo, caption, links and typed text after saving or closing. Modes, category, time and date are kept. */
  | { type: "reset" }
  | { type: "togglePanel"; panel: Panel }
  | { type: "selectMealCategory"; category: string }
  | { type: "changeTxType"; txType: TransactionType }
  /** Choose a category or account from a dropdown, which closes the dropdown. */
  | { type: "pickTxOption"; field: "txCategoryId" | "txFromAccountId" | "txToAccountId"; id: string }
  | { type: "applyMeal"; now: Date }
  | { type: "applyTx"; now: Date }
  | { type: "linkMeal"; meal: RecentMeal }
  | { type: "linkTx"; tx: Transaction }
  | { type: "removeMealLink" }
  | { type: "removeTxLink" }
  /** The accounts arrived: default the source to the first and the destination to the second (or the first). */
  | { type: "seedAccounts"; accounts: Account[] };

/** The meal typed into the form, ready to be created with the photo. Null when it has no name. */
export function buildPendingMeal(state: DiaryCaptureState, now: Date): PendingNewMeal | null {
  const name = state.mealName.trim();
  if (!name) return null;
  const eatenAt = new Date(now);
  const [h, m] = (state.mealTime || "07:00").split(":");
  eatenAt.setHours(Number(h), Number(m), 0, 0);
  return {
    mealName: name,
    grams: state.mealGrams === "" ? 0 : Math.max(0, Number(state.mealGrams)),
    calories: state.mealCalories === "" ? 0 : Math.max(0, Math.round(Number(state.mealCalories))),
    note: state.mealCategory,
    eatenAt: eatenAt.toISOString(),
  };
}

/** The transaction typed into the form. Null when the amount is not a positive number. Fields that do not apply to the type are null. */
export function buildPendingTransaction(state: DiaryCaptureState, now: Date): PendingNewTransaction | null {
  const amount = Number(state.txAmount);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const { txType } = state;
  return {
    amount,
    type: txType,
    categoryId: txType !== "TRANSFER" ? state.txCategoryId || null : null,
    fromAccountId: txType !== "INCOME" ? state.txFromAccountId || null : null,
    toAccountId: txType !== "EXPENSE" ? state.txToAccountId || null : null,
    note: state.txNote.trim() || null,
    occurredAt: fromDateInputValue(state.txDate, now).toISOString(),
  };
}

export function diaryCaptureReducer(state: DiaryCaptureState, action: DiaryCaptureAction): DiaryCaptureState {
  switch (action.type) {
    case "set":
      return { ...state, [action.field]: action.value };

    case "reset":
      return {
        ...state,
        imageData: null,
        caption: "",
        activePanel: null,
        linkedMeal: null,
        pendingNewMeal: null,
        linkedTx: null,
        pendingNewTx: null,
        mealName: "",
        mealGrams: "",
        mealCalories: "",
        txAmount: "",
        txNote: "",
        txMenu: null,
      };

    case "togglePanel":
      return { ...state, activePanel: state.activePanel === action.panel ? null : action.panel };

    case "selectMealCategory":
      return { ...state, mealCategory: action.category, mealTime: defaultMealTime(action.category) };

    case "changeTxType":
      return { ...state, txType: action.txType, txCategoryId: "", txMenu: null };

    case "pickTxOption":
      return { ...state, [action.field]: action.id, txMenu: null };

    case "applyMeal": {
      const meal = buildPendingMeal(state, action.now);
      if (!meal) return state;
      return { ...state, linkedMeal: null, pendingNewMeal: meal, activePanel: null };
    }

    case "applyTx": {
      const tx = buildPendingTransaction(state, action.now);
      if (!tx) return state;
      return { ...state, linkedTx: null, pendingNewTx: tx, activePanel: null };
    }

    case "linkMeal":
      return { ...state, pendingNewMeal: null, linkedMeal: action.meal, activePanel: null };

    case "linkTx":
      return { ...state, pendingNewTx: null, linkedTx: action.tx, activePanel: null };

    case "removeMealLink":
      return { ...state, linkedMeal: null, pendingNewMeal: null };

    case "removeTxLink":
      return { ...state, linkedTx: null, pendingNewTx: null };

    case "seedAccounts": {
      const [first, second] = action.accounts;
      if (!first?.id) return state;
      return {
        ...state,
        txFromAccountId: state.txFromAccountId || first.id,
        txToAccountId: state.txToAccountId || (second?.id ?? first.id),
      };
    }
  }
}

/** The request body for saving the photo with whatever is linked to it. */
export function buildPhotoPayload(state: DiaryCaptureState, dateKey: string) {
  return {
    imageData: state.imageData,
    caption: state.caption.trim() || null,
    dateKey,
    mealId: state.linkedMeal?.id ?? null,
    newMeal: state.pendingNewMeal ?? null,
    transactionId: state.linkedTx?.id ?? null,
    newTransaction: state.pendingNewTx ?? null,
  };
}
