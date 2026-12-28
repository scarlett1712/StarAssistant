import { z } from "zod";
import { getAcceptedFriendIds } from "@/features/friends/application/friendUseCases";
import { socialRepository } from "@/features/social/infrastructure/socialRepository";
import { badRequest, notFound } from "@/shared/application/errors";
import { ROUTES } from "@/shared/config/routes";
import { sendPushToUser } from "@/shared/infrastructure/webpush";
import { readJson, withUser } from "@/shared/presentation/http";

const inviteSchema = z.object({
  eventId: z.string().min(1),
  userIds: z.array(z.string().min(1)).min(1),
});

const respondSchema = z.object({
  inviteId: z.string().min(1),
  status: z.enum(["ACCEPTED", "DECLINED"]),
});

export const GET = withUser(async (_req, userId) => socialRepository.findEventInvites(userId));

export const POST = withUser(async (req, userId) => {
  const body = inviteSchema.parse(await readJson(req));
  const event = await socialRepository.findOwnedEvent(body.eventId, userId);
  if (!event) throw notFound("common.notFound");

  const friendIds = await getAcceptedFriendIds(userId);
  const validIds = body.userIds.filter((id) => friendIds.includes(id));
  if (validIds.length === 0) throw badRequest("common.invalidData");

  const created = await socialRepository.createEventInvites(event.id, validIds);
  for (const uid of validIds) {
    sendPushToUser(uid, {
      title: "Lời mời lịch chung mới",
      body: `Bạn được mời tham gia "${event.title}"`,
      tag: `cal-invite-${event.id}`,
      data: { url: ROUTES.friends },
    }).catch(() => undefined);
  }
  return created;
});

export const PATCH = withUser(async (req, userId) => {
  const body = respondSchema.parse(await readJson(req));
  const invite = await socialRepository.findEventInvite(body.inviteId, userId);
  if (!invite) throw notFound("common.notFound");

  return socialRepository.updateEventInviteStatus(invite.id, body.status);
});
