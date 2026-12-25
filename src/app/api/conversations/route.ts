import { z } from "zod";
import { getAcceptedFriendIds } from "@/features/friends/application/friendUseCases";
import { badRequest } from "@/shared/application/errors";
import { db } from "@/shared/infrastructure/db";
import { readJson, withUser } from "@/shared/presentation/http";

const createSchema = z.object({
  type: z.enum(["DIRECT", "GROUP"]),
  title: z.string().trim().max(100).optional(),
  memberIds: z.array(z.string().min(1)).min(1),
});

export const GET = withUser(async (_req, userId) => {
  const conversations = await db.conversation.findMany({
    where: {
      members: { some: { userId } },
    },
    include: {
      members: {
        include: {
          user: { select: { id: true, name: true, username: true, image: true } },
        },
      },
      messages: {
        orderBy: { createdAt: "desc" },
        take: 1,
        include: {
          sender: { select: { id: true, name: true } },
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  return conversations.map((c) => ({
    ...c,
    lastMessage: c.messages[0] ?? null,
    messages: undefined,
  }));
});

export const POST = withUser(async (req, userId) => {
  const body = createSchema.parse(await readJson(req));
  const friendIds = await getAcceptedFriendIds(userId);
  const validTargets = [...new Set(body.memberIds)].filter((id) => id !== userId && friendIds.includes(id));

  if (validTargets.length === 0) {
    throw badRequest("common.invalidData");
  }

  if (body.type === "DIRECT") {
    const peerId = validTargets[0];
    const existing = await db.conversation.findFirst({
      where: {
        type: "DIRECT",
        AND: [
          { members: { some: { userId } } },
          { members: { some: { userId: peerId } } },
        ],
      },
      include: {
        members: {
          include: {
            user: { select: { id: true, name: true, username: true, image: true } },
          },
        },
      },
    });
    if (existing) return existing;

    return db.conversation.create({
      data: {
        type: "DIRECT",
        createdBy: userId,
        members: {
          create: [
            { userId, role: "ADMIN" },
            { userId: peerId, role: "MEMBER" },
          ],
        },
      },
      include: {
        members: {
          include: {
            user: { select: { id: true, name: true, username: true, image: true } },
          },
        },
      },
    });
  }

  return db.conversation.create({
    data: {
      type: "GROUP",
      title: body.title || "Nhóm bạn mới",
      createdBy: userId,
      members: {
        create: [
          { userId, role: "ADMIN" },
          ...validTargets.map((id) => ({ userId: id, role: "MEMBER" as const })),
        ],
      },
    },
    include: {
      members: {
        include: {
          user: { select: { id: true, name: true, username: true, image: true } },
        },
      },
    },
  });
});
