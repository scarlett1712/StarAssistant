import { getAcceptedFriendIds } from "@/features/friends/application/friendUseCases";
import { notFound } from "@/shared/application/errors";
import { visibleMeal, visibleTransaction } from "../domain/photoPrivacy";
import { sharedDiaryRepository } from "../infrastructure/sharedDiaryRepository";
import type { SharePhotoInput } from "./socialSchemas";

/** The user's own photos and those shared with them, newest first, without the figures their owners hid. */
export async function getDiaryFeed(userId: string, limit: number) {
  const friendIds = await getAcceptedFriendIds(userId);
  const photos = await sharedDiaryRepository.findFeedPhotos(userId, friendIds, limit);
  return photos.map((photo) => {
    const isOwner = photo.userId === userId;
    return {
      ...photo,
      isOwner,
      meal: visibleMeal(photo, isOwner),
      transaction: visibleTransaction(photo, isOwner),
    };
  });
}

/** Change who can see an owned photo and which of its figures are hidden. Custom audiences must be accepted friends. */
export async function sharePhoto(userId: string, input: SharePhotoInput) {
  const [photo, friendIds] = await Promise.all([
    sharedDiaryRepository.findOwnedPhoto(input.photoId, userId),
    input.visibility === "CUSTOM" ? getAcceptedFriendIds(userId) : Promise.resolve<string[]>([]),
  ]);
  if (!photo) throw notFound("common.notFound");
  const validAudienceIds =
    input.visibility === "CUSTOM" && input.audienceUserIds
      ? [...new Set(input.audienceUserIds)].filter((id) => friendIds.includes(id))
      : undefined;
  return sharedDiaryRepository.updatePhotoShare({
    ...input,
    photoId: photo.id,
    audienceUserIds: validAudienceIds,
  });
}
