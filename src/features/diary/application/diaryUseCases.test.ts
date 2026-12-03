import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../infrastructure/diaryRepository", () => ({
  diaryRepository: {
    findMonthPhotos: vi.fn(async () => []),
    findMonthJournalKeys: vi.fn(async () => []),
    findEntry: vi.fn(async () => null),
    findDayPhotos: vi.fn(async () => []),
    upsertEntry: vi.fn(async (_u, dateKey, content, mood) => ({ id: "e1", dateKey, content, mood })),
    findMealOwned: vi.fn(async () => ({ id: "m1" })),
    findTransactionOwned: vi.fn(async () => ({ id: "t1" })),
    createPhoto: vi.fn(async (_u, data) => ({ id: "p1", ...data })),
    updatePhoto: vi.fn(async (_u, id, data) => ({ id, ...data })),
    deletePhoto: vi.fn(async () => true),
    findPhotoForDelete: vi.fn(async () => ({ id: "p1", mealId: "m1", transactionId: "t1" })),
    findPhotoImage: vi.fn(),
  },
}));

vi.mock("@/features/nutrition/application/mealUseCases", () => ({
  createMealEntry: vi.fn(async () => ({ id: "meal-new" })),
  deleteMealEntry: vi.fn(async () => undefined),
}));

vi.mock("@/features/budget/application/budgetUseCases", () => ({
  createTransaction: vi.fn(async () => ({ id: "tx-new" })),
  deleteTransaction: vi.fn(async () => undefined),
}));

import { createMealEntry, deleteMealEntry } from "@/features/nutrition/application/mealUseCases";
import { createTransaction, deleteTransaction } from "@/features/budget/application/budgetUseCases";
import { diaryRepository } from "../infrastructure/diaryRepository";
import { createDiaryPhoto, deleteDiaryPhoto, getDiaryDay, getDiaryMonth, getDiaryPhotoImage, saveDiaryEntry } from "./diaryUseCases";

describe("diaryUseCases", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects invalid month or date keys", async () => {
    await expect(getDiaryMonth("u1", "bad")).rejects.toThrow("diary.invalidDateKey");
    await expect(getDiaryDay("u1", "2026-11")).rejects.toThrow("diary.invalidDateKey");
  });

  it("saves a daily journal entry", async () => {
    const res = await saveDiaryEntry("u1", { dateKey: "2026-11-25", content: "Hôm nay vui", mood: "😊" });
    expect(res).toMatchObject({ dateKey: "2026-11-25", content: "Hôm nay vui", mood: "😊" });
  });

  it("creates a photo and logs new meal and transaction when requested", async () => {
    await createDiaryPhoto("u1", {
      imageData: "data:image/jpeg;base64,abc",
      caption: "Ăn tối",
      dateKey: "2026-11-25",
      newMeal: { mealName: "Bún bò", grams: 400, calories: 550, note: "dinner" },
      newTransaction: { amount: 50000, type: "EXPENSE", note: "Bún bò" },
    });

    expect(createMealEntry).toHaveBeenCalledOnce();
    expect(createTransaction).toHaveBeenCalledOnce();
    expect(diaryRepository.createPhoto).toHaveBeenCalledWith(
      "u1",
      expect.objectContaining({
        dateKey: "2026-11-25",
        caption: "Ăn tối",
        mealId: "meal-new",
        transactionId: "tx-new",
      }),
    );
  });

  it("rejects creating a photo on a future date", async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const futureKey = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;
    await expect(
      createDiaryPhoto("u1", {
        imageData: "data:image/jpeg;base64,abc",
        dateKey: futureKey,
      }),
    ).rejects.toThrow("diary.futureDateNotAllowed");
  });

  it("rejects linking an unowned meal", async () => {
    vi.mocked(diaryRepository.findMealOwned).mockResolvedValueOnce(null);
    await expect(
      createDiaryPhoto("u1", {
        imageData: "data:image/jpeg;base64,abc",
        mealId: "other-meal",
      }),
    ).rejects.toThrow("diary.mealNotFound");
  });
});

describe("createDiaryPhoto atomicity", () => {
  const base = { imageData: "data:image/jpeg;base64,abc", dateKey: "2026-11-25" };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("undoes the meal and the transaction when saving the photo fails", async () => {
    vi.mocked(diaryRepository.createPhoto).mockRejectedValueOnce(new Error("payload too large"));

    await expect(
      createDiaryPhoto("u1", {
        ...base,
        newMeal: { mealName: "Bún bò", grams: 400, calories: 550 },
        newTransaction: { amount: 50000, type: "EXPENSE", fromAccountId: "a", categoryId: "c" },
      }),
    ).rejects.toThrow("payload too large");

    // deleteTransaction reverts the account balance.
    expect(deleteTransaction).toHaveBeenCalledWith("u1", "tx-new");
    expect(deleteMealEntry).toHaveBeenCalledWith("u1", "meal-new");
  });

  it("undoes the meal if creating the transaction fails", async () => {
    vi.mocked(createTransaction).mockRejectedValueOnce(new Error("account not owned"));

    await expect(
      createDiaryPhoto("u1", {
        ...base,
        newMeal: { mealName: "Bún bò", grams: 400, calories: 550 },
        newTransaction: { amount: 50000, type: "EXPENSE" },
      }),
    ).rejects.toThrow("account not owned");

    expect(deleteMealEntry).toHaveBeenCalledWith("u1", "meal-new");
    expect(deleteTransaction).not.toHaveBeenCalled();
    expect(diaryRepository.createPhoto).not.toHaveBeenCalled();
  });

  it("never deletes records it did not create", async () => {
    vi.mocked(diaryRepository.createPhoto).mockRejectedValueOnce(new Error("boom"));

    await expect(createDiaryPhoto("u1", { ...base, mealId: "m-existing", transactionId: "t-existing" })).rejects.toThrow("boom");

    expect(deleteMealEntry).not.toHaveBeenCalled();
    expect(deleteTransaction).not.toHaveBeenCalled();
  });

  it("checks existing references before creating anything", async () => {
    vi.mocked(diaryRepository.findTransactionOwned).mockResolvedValueOnce(null);

    await expect(
      createDiaryPhoto("u1", {
        ...base,
        transactionId: "foreign",
        newMeal: { mealName: "Bún bò", grams: 400, calories: 550 },
      }),
    ).rejects.toThrow("diary.transactionNotFound");

    expect(createMealEntry).not.toHaveBeenCalled();
  });

  it("accepts today's date key in Vietnam time right after Vietnamese midnight", async () => {
    vi.useFakeTimers();
    try {
      // 18:30 UTC on Dec 3 is 01:30 on Dec 4 in Vietnam. The client already sends 2026-12-04.
      vi.setSystemTime(new Date("2026-12-03T18:30:00Z"));
      await expect(createDiaryPhoto("u1", { ...base, dateKey: "2026-12-04" })).resolves.toBeDefined();
      await expect(createDiaryPhoto("u1", { ...base, dateKey: "2026-12-05" })).rejects.toThrow("diary.futureDateNotAllowed");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("deleteDiaryPhoto", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does not report success when deleting the linked transaction fails, and keeps the photo", async () => {
    vi.mocked(deleteTransaction).mockRejectedValueOnce(new Error("db down"));

    await expect(deleteDiaryPhoto("u1", "p1", { deleteTransaction: true })).rejects.toThrow("db down");
    expect(diaryRepository.deletePhoto).not.toHaveBeenCalled();
  });

  it("deletes linked records first and the photo last", async () => {
    const order: string[] = [];
    vi.mocked(deleteTransaction).mockImplementationOnce(async () => void order.push("transaction"));
    vi.mocked(deleteMealEntry).mockImplementationOnce(async () => void order.push("meal"));
    vi.mocked(diaryRepository.deletePhoto).mockImplementationOnce(async () => (order.push("photo"), true));

    await deleteDiaryPhoto("u1", "p1", { deleteMeal: true, deleteTransaction: true });

    expect(order).toEqual(["transaction", "meal", "photo"]);
  });
});

describe("getDiaryPhotoImage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns decoded bytes for the owner's photo", async () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString("base64");
    vi.mocked(diaryRepository.findPhotoImage).mockResolvedValueOnce({ imageData: `data:image/jpeg;base64,${jpeg}`, updatedAt: new Date() });

    const image = await getDiaryPhotoImage("u1", "p1");
    expect(image.contentType).toBe("image/jpeg");
    expect(image.bytes.length).toBe(6);
    expect(diaryRepository.findPhotoImage).toHaveBeenCalledWith("u1", "p1");
  });

  it("is not found for another user's photo or corrupt stored data", async () => {
    vi.mocked(diaryRepository.findPhotoImage).mockResolvedValueOnce(null);
    await expect(getDiaryPhotoImage("u1", "other")).rejects.toMatchObject({ status: 404, code: "diary.photoNotFound" });

    vi.mocked(diaryRepository.findPhotoImage).mockResolvedValueOnce({ imageData: "data:image/jpeg;base64,abc", updatedAt: new Date() });
    await expect(getDiaryPhotoImage("u1", "p1")).rejects.toMatchObject({ status: 404 });
  });
});
