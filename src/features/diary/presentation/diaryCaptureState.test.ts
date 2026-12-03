import { describe, expect, it } from "vitest";
import type { Transaction } from "@/features/budget/presentation/types";
import {
  buildPendingMeal,
  buildPendingTransaction,
  buildPhotoPayload,
  diaryCaptureReducer,
  initialDiaryCaptureState,
  type DiaryCaptureAction,
  type DiaryCaptureState,
  type RecentMeal,
} from "./diaryCaptureState";

// Tests run with TZ=UTC.
const NOW = new Date("2026-03-04T08:15:00.000Z");

const start = () => initialDiaryCaptureState(NOW);
const run = (state: DiaryCaptureState, ...actions: DiaryCaptureAction[]) => actions.reduce(diaryCaptureReducer, state);
const set = <K extends keyof DiaryCaptureState>(field: K, value: DiaryCaptureState[K]) => ({ type: "set", field, value }) as DiaryCaptureAction;

const meal: RecentMeal = { id: "m1", mealName: "Phở", calories: 450, grams: 300, note: "Sáng" };
const tx = { id: "t1", amount: 50000, type: "EXPENSE" } as Transaction;

describe("initial state", () => {
  it("suggests the category and time for the current hour", () => {
    const s = start();
    expect(s.mealCategory).toBe("Sáng");
    expect(s.mealTime).toBe("08:15");
    expect(s.txDate).toBe("2026-03-04");
  });

  it("starts with no photo, no links and both panels closed", () => {
    const s = start();
    expect(s).toMatchObject({ imageData: null, activePanel: null, linkedMeal: null, pendingNewMeal: null, linkedTx: null, pendingNewTx: null });
  });
});

describe("panels", () => {
  it("opens a panel, closes it when toggled again, and switches between panels", () => {
    expect(run(start(), { type: "togglePanel", panel: "meal" }).activePanel).toBe("meal");
    expect(run(start(), { type: "togglePanel", panel: "meal" }, { type: "togglePanel", panel: "meal" }).activePanel).toBeNull();
    expect(run(start(), { type: "togglePanel", panel: "meal" }, { type: "togglePanel", panel: "budget" }).activePanel).toBe("budget");
  });
});

describe("meal form", () => {
  it("moves the time to the usual time of the chosen category", () => {
    const s = run(start(), { type: "selectMealCategory", category: "Tối" });
    expect(s.mealCategory).toBe("Tối");
    expect(s.mealTime).toBe("18:00");
  });

  it("does nothing when the meal has no name", () => {
    const empty = start();
    expect(run(empty, { type: "applyMeal", now: NOW })).toBe(empty);
    const blank = run(start(), set("mealName", "   "));
    expect(run(blank, { type: "applyMeal", now: NOW }).pendingNewMeal).toBeNull();
  });

  it("makes a pending meal from the form, closes the panel and drops an existing link", () => {
    const s = run(
      start(),
      { type: "linkMeal", meal },
      { type: "togglePanel", panel: "meal" },
      set("mealName", "  Cơm  "),
      set("mealGrams", "250"),
      set("mealCalories", "612.6"),
      { type: "applyMeal", now: NOW },
    );
    expect(s.linkedMeal).toBeNull();
    expect(s.activePanel).toBeNull();
    expect(s.pendingNewMeal).toEqual({ mealName: "Cơm", grams: 250, calories: 613, note: "Sáng", eatenAt: "2026-03-04T08:15:00.000Z" });
  });

  it("uses the time typed in the form for the pending meal", () => {
    const s = run(start(), set("mealName", "Cơm"), set("mealTime", "12:30"), { type: "applyMeal", now: NOW });
    expect(s.pendingNewMeal?.eatenAt).toBe("2026-03-04T12:30:00.000Z");
  });

  it("treats empty grams and calories as zero and never goes negative", () => {
    expect(buildPendingMeal(run(start(), set("mealName", "x")), NOW)).toMatchObject({ grams: 0, calories: 0 });
    expect(buildPendingMeal(run(start(), set("mealName", "x"), set("mealGrams", "-5"), set("mealCalories", "-9")), NOW)).toMatchObject({ grams: 0, calories: 0 });
  });

  it("linking an existing meal replaces a pending one and closes the panel", () => {
    const s = run(start(), set("mealName", "Cơm"), { type: "applyMeal", now: NOW }, { type: "togglePanel", panel: "meal" }, { type: "linkMeal", meal });
    expect(s.pendingNewMeal).toBeNull();
    expect(s.linkedMeal).toBe(meal);
    expect(s.activePanel).toBeNull();
  });

  it("removes either kind of meal link", () => {
    expect(run(start(), { type: "linkMeal", meal }, { type: "removeMealLink" }).linkedMeal).toBeNull();
    expect(run(start(), set("mealName", "Cơm"), { type: "applyMeal", now: NOW }, { type: "removeMealLink" }).pendingNewMeal).toBeNull();
  });
});

describe("transaction form", () => {
  const filled = () =>
    run(start(), set("txAmount", "75000"), set("txCategoryId", "c1"), set("txFromAccountId", "a1"), set("txToAccountId", "a2"), set("txNote", " cà phê "));

  it("does nothing for a missing, zero, negative or invalid amount", () => {
    for (const amount of ["", "0", "-3", "abc"]) {
      const s = run(start(), set("txAmount", amount));
      expect(run(s, { type: "applyTx", now: NOW })).toBe(s);
    }
  });

  it("an expense keeps the category and source account, and drops the destination", () => {
    const s = run(filled(), { type: "applyTx", now: NOW });
    expect(s.pendingNewTx).toEqual({
      amount: 75000, type: "EXPENSE", categoryId: "c1", fromAccountId: "a1", toAccountId: null, note: "cà phê", occurredAt: "2026-03-04T08:15:00.000Z",
    });
  });

  it("income keeps the category and destination, and drops the source", () => {
    const s = run(filled(), set("txType", "INCOME"), { type: "applyTx", now: NOW });
    expect(s.pendingNewTx).toMatchObject({ type: "INCOME", categoryId: "c1", fromAccountId: null, toAccountId: "a2" });
  });

  it("a transfer has no category and keeps both accounts", () => {
    const s = run(filled(), set("txType", "TRANSFER"), { type: "applyTx", now: NOW });
    expect(s.pendingNewTx).toMatchObject({ type: "TRANSFER", categoryId: null, fromAccountId: "a1", toAccountId: "a2" });
  });

  it("an empty note becomes null", () => {
    expect(buildPendingTransaction(run(filled(), set("txNote", "   ")), NOW)?.note).toBeNull();
  });

  it("changing the type clears the category and closes any dropdown", () => {
    const s = run(filled(), set("txMenu", "category"), { type: "changeTxType", txType: "INCOME" });
    expect(s).toMatchObject({ txType: "INCOME", txCategoryId: "", txMenu: null });
  });

  it("picking from a dropdown sets the value and closes it", () => {
    expect(run(start(), set("txMenu", "from"), { type: "pickTxOption", field: "txFromAccountId", id: "a9" })).toMatchObject({ txFromAccountId: "a9", txMenu: null });
    expect(run(start(), set("txMenu", "category"), { type: "pickTxOption", field: "txCategoryId", id: "c9" })).toMatchObject({ txCategoryId: "c9", txMenu: null });
  });

  it("linking an existing transaction replaces a pending one", () => {
    const s = run(filled(), { type: "applyTx", now: NOW }, { type: "linkTx", tx });
    expect(s.pendingNewTx).toBeNull();
    expect(s.linkedTx).toBe(tx);
  });

  it("removes either kind of transaction link", () => {
    expect(run(start(), { type: "linkTx", tx }, { type: "removeTxLink" }).linkedTx).toBeNull();
    expect(run(filled(), { type: "applyTx", now: NOW }, { type: "removeTxLink" }).pendingNewTx).toBeNull();
  });
});

describe("seedAccounts", () => {
  const account = (id: string) => ({ id, name: id, balance: 0, color: "#000000" });

  it("defaults the source to the first account and the destination to the second", () => {
    const s = run(start(), { type: "seedAccounts", accounts: [account("a1"), account("a2")] });
    expect(s).toMatchObject({ txFromAccountId: "a1", txToAccountId: "a2" });
  });

  it("uses the first account for both when there is only one", () => {
    expect(run(start(), { type: "seedAccounts", accounts: [account("a1")] })).toMatchObject({ txFromAccountId: "a1", txToAccountId: "a1" });
  });

  it("does not overwrite accounts the user already chose", () => {
    const s = run(start(), set("txFromAccountId", "mine"), { type: "seedAccounts", accounts: [account("a1"), account("a2")] });
    expect(s.txFromAccountId).toBe("mine");
    expect(s.txToAccountId).toBe("a2");
  });

  it("does nothing without accounts", () => {
    const s = start();
    expect(run(s, { type: "seedAccounts", accounts: [] })).toBe(s);
  });
});

describe("reset", () => {
  it("clears the photo, links and typed text but keeps the remembered choices", () => {
    const s = run(
      start(),
      set("imageData", "data:image/jpeg;base64,xx"),
      set("caption", "hi"),
      { type: "linkMeal", meal },
      set("mealName", "Cơm"),
      set("txAmount", "5"),
      set("txFromAccountId", "a1"),
      set("mealMode", "existing"),
      { type: "selectMealCategory", category: "Tối" },
      { type: "reset" },
    );
    expect(s).toMatchObject({ imageData: null, caption: "", linkedMeal: null, mealName: "", txAmount: "", txMenu: null, activePanel: null });
    expect(s).toMatchObject({ txFromAccountId: "a1", mealMode: "existing", mealCategory: "Tối", mealTime: "18:00" });
  });
});

describe("buildPhotoPayload", () => {
  it("sends the photo with a trimmed caption and nothing linked", () => {
    const s = run(start(), set("imageData", "data:x"), set("caption", "  hello  "));
    expect(buildPhotoPayload(s, "2026-03-04")).toEqual({
      imageData: "data:x", caption: "hello", dateKey: "2026-03-04", mealId: null, newMeal: null, transactionId: null, newTransaction: null,
    });
  });

  it("sends an empty caption as null", () => {
    expect(buildPhotoPayload(run(start(), set("caption", "   ")), "2026-03-04").caption).toBeNull();
  });

  it("sends existing links by id and new ones in full", () => {
    const s = run(start(), { type: "linkMeal", meal }, set("txAmount", "9"), { type: "applyTx", now: NOW });
    const payload = buildPhotoPayload(s, "2026-03-04");
    expect(payload.mealId).toBe("m1");
    expect(payload.newMeal).toBeNull();
    expect(payload.transactionId).toBeNull();
    expect(payload.newTransaction).toMatchObject({ amount: 9 });
  });
});
