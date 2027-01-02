import { db } from "@/shared/infrastructure/db";
import { userSummarySelect } from "./userSummarySelect";

/** Diary photos seen through sharing: the feed, a friend's gallery and the share settings of an owned photo. */
export const sharedDiaryRepository = {
  findOwnPhotos(ownerId: string, limit = 30) {
    return db.diaryPhoto.findMany({
      where: { userId: ownerId },
      select: {
        id: true,
        dateKey: true,
        takenAt: true,
        caption: true,
        hideMealCalories: true,
        hideTransactionAmount: true,
        meal: { select: { id: true, mealName: true, calories: true, note: true } },
        transaction: { select: { id: true, type: true, amount: true, note: true } },
      },
      orderBy: { takenAt: "desc" },
      take: limit,
    });
  },

  findFriendVisiblePhotos(ownerId: string, viewerId: string, friendIds: string[] = [], limit = 30) {
    const isFriend = friendIds.includes(ownerId);
    return db.diaryPhoto.findMany({
      where: {
        userId: ownerId,
        OR: [
          { visibility: "PUBLIC" },
          ...(isFriend
            ? [
                { visibility: "FRIENDS" as const },
                { visibility: "CUSTOM" as const, audiences: { some: { userId: viewerId } } },
              ]
            : []),
        ],
      },
      select: {
        id: true,
        dateKey: true,
        takenAt: true,
        caption: true,
        hideMealCalories: true,
        hideTransactionAmount: true,
        meal: { select: { id: true, mealName: true, calories: true, note: true } },
        transaction: { select: { id: true, type: true, amount: true, note: true } },
      },
      orderBy: { takenAt: "desc" },
      take: limit,
    });
  },

  findFeedPhotos(userId: string, friendIds: string[], limit: number) {
    return db.diaryPhoto.findMany({
      where: {
        OR: [
          { userId },
          { visibility: "PUBLIC" },
          ...(friendIds.length > 0
            ? [
                { userId: { in: friendIds }, visibility: "FRIENDS" as const },
                { userId: { in: friendIds }, visibility: "CUSTOM" as const, audiences: { some: { userId } } },
              ]
            : []),
        ],
      },
      select: {
        id: true,
        userId: true,
        dateKey: true,
        takenAt: true,
        caption: true,
        visibility: true,
        hideMealCalories: true,
        hideTransactionAmount: true,
        user: { select: userSummarySelect },
        meal: { select: { id: true, mealName: true, calories: true, note: true } },
        transaction: { select: { id: true, type: true, amount: true, note: true } },
      },
      orderBy: { takenAt: "desc" },
      take: limit,
    });
  },

  findOwnedPhoto(photoId: string, userId: string) {
    return db.diaryPhoto.findFirst({ where: { id: photoId, userId }, select: { id: true } });
  },

  updatePhotoShare(params: {
    photoId: string;
    visibility: "PRIVATE" | "FRIENDS" | "CUSTOM" | "PUBLIC";
    audienceUserIds?: string[];
    hideMealCalories?: boolean;
    hideTransactionAmount?: boolean;
  }) {
    return db.$transaction(async (tx) => {
      if (params.visibility === "CUSTOM" && params.audienceUserIds) {
        await tx.diaryPhotoAudience.deleteMany({ where: { photoId: params.photoId } });
        if (params.audienceUserIds.length > 0) {
          await tx.diaryPhotoAudience.createMany({
            data: params.audienceUserIds.map((uid) => ({ photoId: params.photoId, userId: uid })),
            skipDuplicates: true,
          });
        }
      } else if (params.visibility !== "CUSTOM") {
        await tx.diaryPhotoAudience.deleteMany({ where: { photoId: params.photoId } });
      }

      return tx.diaryPhoto.update({
        where: { id: params.photoId },
        data: {
          visibility: params.visibility,
          ...(params.hideMealCalories !== undefined && { hideMealCalories: params.hideMealCalories }),
          ...(params.hideTransactionAmount !== undefined && { hideTransactionAmount: params.hideTransactionAmount }),
        },
        select: {
          id: true,
          visibility: true,
          hideMealCalories: true,
          hideTransactionAmount: true,
          audiences: { select: { userId: true } },
        },
      });
    });
  },
};
