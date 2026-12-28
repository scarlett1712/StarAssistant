import { badRequest, notFound } from "@/shared/application/errors";
import { createMealEntry, deleteMealEntry } from "@/features/nutrition/application/mealUseCases";
import { createTransaction, deleteTransaction } from "@/features/budget/application/budgetUseCases";
import { parseImageDataUrl } from "@/shared/domain/imageDataUrl";
import { isValidDateKey, isValidMonthKey, toAppDateKey } from "../domain/diaryDate";
import { diaryRepository } from "../infrastructure/diaryRepository";
import type { CreateDiaryPhotoInput, UpdateDiaryPhotoInput, UpsertDiaryEntryInput } from "./diarySchemas";

export async function getDiaryMonth(userId: string, monthKey: string) {
  if (!isValidMonthKey(monthKey)) throw badRequest("diary.invalidDateKey");
  const [photos, journalDateKeys] = await Promise.all([
    diaryRepository.findMonthPhotos(userId, monthKey),
    diaryRepository.findMonthJournalKeys(userId, monthKey),
  ]);
  return { monthKey, photos, journalDateKeys };
}

export async function getDiaryDay(userId: string, dateKey: string) {
  if (!isValidDateKey(dateKey)) throw badRequest("diary.invalidDateKey");
  const [entry, photos] = await Promise.all([
    diaryRepository.findEntry(userId, dateKey),
    diaryRepository.findDayPhotos(userId, dateKey),
  ]);
  return { dateKey, entry, photos };
}

/** Decode the stored data URL of an owned photo into bytes and a content type. */
export async function getDiaryPhotoImage(userId: string, id: string) {
  const photo = await diaryRepository.findPhotoImage(userId, id);
  if (!photo) throw notFound("diary.photoNotFound");
  const image = parseImageDataUrl(photo.imageData);
  if (!image) throw notFound("diary.photoNotFound");
  return image;
}

export async function saveDiaryEntry(userId: string, input: UpsertDiaryEntryInput) {
  return diaryRepository.upsertEntry(userId, input.dateKey, input.content, input.mood ?? null);
}

/**
 * Save a diary photo, optionally creating a linked meal and transaction.
 *
 * The meal, the transaction (which moves account balances) and the photo are written by three different features,
 * each in its own database transaction. To avoid leaving a meal or a changed balance behind when a later step
 * fails, every check runs first, and if saving the photo fails the meal and transaction created here are undone.
 */
export async function createDiaryPhoto(userId: string, input: CreateDiaryPhotoInput) {
  const takenAt = input.takenAt ? new Date(input.takenAt) : new Date();
  // The server runs in UTC, so use the app time zone. Otherwise 00:00-07:00 in Vietnam would still count as yesterday.
  const dateKey = input.dateKey ?? toAppDateKey(takenAt);
  if (dateKey > toAppDateKey(new Date())) throw badRequest("diary.futureDateNotAllowed");

  // Validate every existing reference before creating anything.
  const existingMealId = input.mealId ?? null;
  if (existingMealId && !(await diaryRepository.findMealOwned(userId, existingMealId))) {
    throw badRequest("diary.mealNotFound");
  }
  const existingTransactionId = input.transactionId ?? null;
  if (existingTransactionId && !(await diaryRepository.findTransactionOwned(userId, existingTransactionId))) {
    throw badRequest("diary.transactionNotFound");
  }

  let mealId = existingMealId;
  let createdMealId: string | null = null;
  let transactionId = existingTransactionId;
  let createdTransactionId: string | null = null;

  try {
    if (!mealId && input.newMeal) {
      const createdMeal = await createMealEntry(userId, {
        mealName: input.newMeal.mealName,
        grams: input.newMeal.grams,
        calories: input.newMeal.calories,
        note: input.newMeal.note ?? null,
        eatenAt: input.newMeal.eatenAt ? new Date(input.newMeal.eatenAt) : takenAt,
      });
      mealId = createdMealId = createdMeal.id;
    }

    if (!transactionId && input.newTransaction) {
      const createdTx = await createTransaction(userId, {
        amount: input.newTransaction.amount,
        type: input.newTransaction.type,
        categoryId: input.newTransaction.categoryId ?? undefined,
        fromAccountId: input.newTransaction.fromAccountId ?? undefined,
        toAccountId: input.newTransaction.toAccountId ?? undefined,
        note: input.newTransaction.note ?? undefined,
        occurredAt: input.newTransaction.occurredAt ? new Date(input.newTransaction.occurredAt) : takenAt,
      });
      transactionId = createdTransactionId = createdTx.id;
    }

    return await diaryRepository.createPhoto(userId, {
      dateKey,
      takenAt,
      imageData: input.imageData,
      caption: input.caption?.trim() || null,
      mealId,
      transactionId,
    });
  } catch (error) {
    // Undo what this call created. deleteTransaction also reverts the balance change.
    if (createdTransactionId) {
      await deleteTransaction(userId, createdTransactionId).catch((e) => console.error("Failed to undo diary transaction", e));
    }
    if (createdMealId) {
      await deleteMealEntry(userId, createdMealId).catch((e) => console.error("Failed to undo diary meal", e));
    }
    throw error;
  }
}

export async function updateDiaryPhoto(userId: string, input: UpdateDiaryPhotoInput) {
  if (input.mealId) {
    const meal = await diaryRepository.findMealOwned(userId, input.mealId);
    if (!meal) throw badRequest("diary.mealNotFound");
  }
  if (input.transactionId) {
    const tx = await diaryRepository.findTransactionOwned(userId, input.transactionId);
    if (!tx) throw badRequest("diary.transactionNotFound");
  }

  const updated = await diaryRepository.updatePhoto(userId, input.id, {
    ...(input.caption !== undefined ? { caption: input.caption?.trim() || null } : {}),
    ...(input.mealId !== undefined ? { mealId: input.mealId } : {}),
    ...(input.transactionId !== undefined ? { transactionId: input.transactionId } : {}),
  });
  if (!updated) throw notFound("diary.photoNotFound");
  return updated;
}

export async function deleteDiaryPhoto(
  userId: string,
  id: string,
  options?: { deleteMeal?: boolean; deleteTransaction?: boolean },
) {
  if (!id) throw badRequest("diary.photoNotFound");
  const photo = await diaryRepository.findPhotoForDelete(userId, id);
  if (!photo) throw notFound("diary.photoNotFound");

  // Remove the linked records first and the photo last. If a step fails the photo still exists, so the user can retry.
  // Errors are not swallowed, so a failed transaction delete is never reported as success.
  if (options?.deleteTransaction && photo.transactionId) {
    await deleteTransaction(userId, photo.transactionId);
  }
  if (options?.deleteMeal && photo.mealId) {
    await deleteMealEntry(userId, photo.mealId);
  }

  const deleted = await diaryRepository.deletePhoto(userId, id);
  if (!deleted) throw notFound("diary.photoNotFound");
  return { ok: true };
}
