import { z } from "zod";
import { getAcceptedFriendIds } from "@/features/friends/application/friendUseCases";
import { socialRepository } from "@/features/social/infrastructure/socialRepository";
import { badRequest } from "@/shared/application/errors";
import { readJson, withUser } from "@/shared/presentation/http";

const createSchema = z.object({
  type: z.enum(["DIRECT", "GROUP"]),
  title: z.string().trim().max(100).optional(),
  memberIds: z.array(z.string().min(1)).min(1),
});

export const GET = withUser(async (_req, userId) => {
  const conversations = await socialRepository.findUserConversations(userId);

  // Deduplicate DIRECT conversations per peer, keeping the most recently updated thread.
  const seenDirectPeers = new Set<string>();
  const unique = conversations.filter((c) => {
    if (c.type !== "DIRECT") return true;
    const peer = c.members.find((m) => m.userId !== userId);
    const peerKey = peer?.userId ?? c.id;
    if (seenDirectPeers.has(peerKey)) return false;
    seenDirectPeers.add(peerKey);
    return true;
  });

  const enriched = unique.map((c) => {
    const lastMessage = c.messages[0] ?? null;
    const me = c.members.find((m) => m.userId === userId);
    const hasUnread = Boolean(
      lastMessage &&
      lastMessage.senderId !== userId &&
      (!me?.lastReadAt || new Date(lastMessage.createdAt) > new Date(me.lastReadAt)),
    );
    return {
      ...c,
      lastMessage,
      hasUnread,
      messages: undefined,
    };
  });

  // Sort strictly by latest message timestamp descending (newest on top).
  return enriched.sort((a, b) => {
    const tA = new Date(a.lastMessage?.createdAt ?? a.updatedAt).getTime();
    const tB = new Date(b.lastMessage?.createdAt ?? b.updatedAt).getTime();
    return tB - tA;
  });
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
    const existing = await socialRepository.findDirectConversation(userId, peerId);
    if (existing) return existing;

    return socialRepository.createConversation({
      type: "DIRECT",
      createdBy: userId,
      peerIds: [peerId],
    });
  }

  if (body.type === "GROUP" && validTargets.length < 2) {
    throw badRequest("common.invalidData");
  }

  return socialRepository.createConversation({
    type: "GROUP",
    title: body.title || "Nhóm bạn mới",
    createdBy: userId,
    peerIds: validTargets,
  });
});
