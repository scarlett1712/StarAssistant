import { z } from "zod";
import { getAcceptedFriendIds } from "@/features/friends/application/friendUseCases";
import { badRequest, notFound } from "@/shared/application/errors";
import { db } from "@/shared/infrastructure/db";
import { readJson, withUser } from "@/shared/presentation/http";

const inviteSchema = z.object({
  eventId: z.string().min(1),
  userIds: z.array(z.string().min(1)).min(1),
});

const respondSchema = z.object({
  inviteId: z.string().min(1),
  status: z.enum(["ACCEPTED", "DECLINED"]),
});

export const GET = withUser(async (_req, userId) => {
  return db.calendarEventParticipant.findMany({
    where: { userId },
    include: {
      event: {
        include: {
          user: { select: { id: true, name: true, username: true, image: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
});

export const POST = withUser(async (req, userId) => {
  const body = inviteSchema.parse(await readJson(req));
  const event = await db.calendarEvent.findFirst({ where: { id: body.eventId, userId } });
  if (!event) throw notFound("common.notFound");

  const friendIds = await getAcceptedFriendIds(userId);
  const validIds = body.userIds.filter((id) => friendIds.includes(id));
  if (validIds.length === 0) throw badRequest("common.invalidData");

  await db.calendarEventParticipant.createMany({
    data: validIds.map((uid) => ({
      eventId: event.id,
      userId: uid,
      role: "MEMBER",
      status: "INVITED",
    })),
    skipDuplicates: true,
  });

  return db.calendarEventParticipant.findMany({
    where: { eventId: event.id },
    include: { user: { select: { id: true, name: true, username: true, image: true } } },
  });
});

export const PATCH = withUser(async (req, userId) => {
  const body = respondSchema.parse(await readJson(req));
  const invite = await db.calendarEventParticipant.findFirst({
    where: { id: body.inviteId, userId },
  });
  if (!invite) throw notFound("common.notFound");

  return db.calendarEventParticipant.update({
    where: { id: invite.id },
    data: { status: body.status },
  });
});
