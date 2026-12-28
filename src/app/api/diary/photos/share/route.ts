import { z } from "zod";
import { socialRepository } from "@/features/social/infrastructure/socialRepository";
import { notFound } from "@/shared/application/errors";
import { readJson, withUser } from "@/shared/presentation/http";

const shareSchema = z.object({
  photoId: z.string().min(1),
  visibility: z.enum(["PRIVATE", "FRIENDS", "CUSTOM", "PUBLIC"]),
  audienceUserIds: z.array(z.string().min(1)).optional(),
  hideMealCalories: z.boolean().optional(),
  hideTransactionAmount: z.boolean().optional(),
});

export const PATCH = withUser(async (req, userId) => {
  const body = shareSchema.parse(await readJson(req));
  const photo = await socialRepository.findOwnedPhoto(body.photoId, userId);
  if (!photo) throw notFound("common.notFound");

  return socialRepository.updatePhotoShare({
    photoId: photo.id,
    visibility: body.visibility,
    audienceUserIds: body.audienceUserIds,
    hideMealCalories: body.hideMealCalories,
    hideTransactionAmount: body.hideTransactionAmount,
  });
});
