import { getAcceptedFriendIds } from "@/features/friends/application/friendUseCases";
import { db } from "@/shared/infrastructure/db";
import { withUser } from "@/shared/presentation/http";

export const GET = withUser(async (req, userId) => {
  const limitRaw = Number(new URL(req.url).searchParams.get("limit") || 40);
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 100) : 40;

  const friendIds = await getAcceptedFriendIds(userId);

  const photos = await db.diaryPhoto.findMany({
    where: {
      OR: [
        { userId },
        { visibility: "PUBLIC" },
        ...(friendIds.length > 0 ? [{ userId: { in: friendIds }, visibility: "FRIENDS" as const }] : []),
        {
          visibility: "CUSTOM",
          audiences: { some: { userId } },
        },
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
      user: { select: { id: true, name: true, username: true, image: true } },
      meal: { select: { id: true, mealName: true, calories: true, note: true } },
      transaction: { select: { id: true, type: true, amount: true, note: true } },
    },
    orderBy: { takenAt: "desc" },
    take: limit,
  });

  return photos.map((p) => {
    const isOwner = p.userId === userId;
    return {
      ...p,
      isOwner,
      meal: p.meal
        ? {
            id: p.meal.id,
            mealName: p.meal.mealName,
            note: p.meal.note,
            calories: isOwner || !p.hideMealCalories ? p.meal.calories : null,
          }
        : null,
      transaction: p.transaction
        ? {
            id: p.transaction.id,
            type: p.transaction.type,
            note: p.transaction.note,
            amount: isOwner || !p.hideTransactionAmount ? p.transaction.amount : null,
          }
        : null,
    };
  });
});
