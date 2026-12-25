import { z } from "zod";
import { notFound } from "@/shared/application/errors";
import { db } from "@/shared/infrastructure/db";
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
  const photo = await db.diaryPhoto.findFirst({ where: { id: body.photoId, userId }, select: { id: true } });
  if (!photo) throw notFound("common.notFound");

  const updated = await db.$transaction(async (tx) => {
    if (body.visibility === "CUSTOM" && body.audienceUserIds) {
      await tx.diaryPhotoAudience.deleteMany({ where: { photoId: photo.id } });
      if (body.audienceUserIds.length > 0) {
        await tx.diaryPhotoAudience.createMany({
          data: body.audienceUserIds.map((uid) => ({ photoId: photo.id, userId: uid })),
          skipDuplicates: true,
        });
      }
    } else if (body.visibility !== "CUSTOM") {
      await tx.diaryPhotoAudience.deleteMany({ where: { photoId: photo.id } });
    }

    return tx.diaryPhoto.update({
      where: { id: photo.id },
      data: {
        visibility: body.visibility,
        ...(body.hideMealCalories !== undefined && { hideMealCalories: body.hideMealCalories }),
        ...(body.hideTransactionAmount !== undefined && { hideTransactionAmount: body.hideTransactionAmount }),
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

  return updated;
});
