import { z } from "zod";
import { getAcceptedFriendIds } from "@/features/friends/application/friendUseCases";
import { socialRepository } from "@/features/social/infrastructure/socialRepository";
import { badRequest } from "@/shared/application/errors";
import { readJson, withUser } from "@/shared/presentation/http";

const ruleSchema = z.object({
  viewerId: z.string().min(1),
  level: z.enum(["NONE", "BUSY_ONLY", "FULL"]),
});

export const PUT = withUser(async (req, userId) => {
  const body = ruleSchema.parse(await readJson(req));
  const friendIds = await getAcceptedFriendIds(userId);
  if (!friendIds.includes(body.viewerId)) {
    throw badRequest("common.invalidData");
  }

  return socialRepository.upsertCalendarShareRule(userId, body.viewerId, body.level);
});
