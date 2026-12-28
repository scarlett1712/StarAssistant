import { getAcceptedFriendIds } from "@/features/friends/application/friendUseCases";
import { socialRepository } from "@/features/social/infrastructure/socialRepository";
import { withUser } from "@/shared/presentation/http";

export const GET = withUser(async (req, userId) => {
  const limitRaw = Number(new URL(req.url).searchParams.get("limit") || 40);
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 100) : 40;

  const friendIds = await getAcceptedFriendIds(userId);
  const photos = await socialRepository.findFeedPhotos(userId, friendIds, limit);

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
