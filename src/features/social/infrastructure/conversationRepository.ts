import { db } from "@/shared/infrastructure/db";
import { userSummarySelect } from "./userSummarySelect";

/** Conversations, their members and their messages. */
export const conversationRepository = {
  findUserConversations(userId: string) {
    return db.conversation.findMany({
      where: { members: { some: { userId } } },
      include: {
        members: {
          include: { user: { select: userSummarySelect } },
        },
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
          include: { sender: { select: { id: true, name: true } } },
        },
      },
      orderBy: { updatedAt: "desc" },
    });
  },

  /** Only what the unread count needs. Profiles are left out because avatars are large and nobody sees them here. */
  findConversationReadStates(userId: string) {
    return db.conversation.findMany({
      where: { members: { some: { userId } } },
      select: {
        id: true,
        type: true,
        updatedAt: true,
        members: { select: { userId: true, lastReadAt: true } },
        messages: { orderBy: { createdAt: "desc" }, take: 1, select: { senderId: true, createdAt: true } },
      },
      orderBy: { updatedAt: "desc" },
    });
  },

  findDirectConversation(userId: string, peerId: string) {
    return db.conversation.findFirst({
      where: {
        type: "DIRECT",
        AND: [{ members: { some: { userId } } }, { members: { some: { userId: peerId } } }],
      },
      include: {
        members: {
          include: { user: { select: userSummarySelect } },
        },
      },
    });
  },

  createConversation(params: {
    type: "DIRECT" | "GROUP";
    title?: string;
    createdBy: string;
    peerIds: string[];
  }) {
    return db.conversation.create({
      data: {
        type: params.type,
        title: params.title,
        createdBy: params.createdBy,
        members: {
          create: [
            { userId: params.createdBy, role: "ADMIN" },
            ...params.peerIds.map((id) => ({ userId: id, role: "MEMBER" as const })),
          ],
        },
      },
      include: {
        members: {
          include: { user: { select: userSummarySelect } },
        },
      },
    });
  },

  findConversationMember(conversationId: string, userId: string) {
    return db.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
    });
  },

  listConversationMembers(conversationId: string) {
    return db.conversationMember.findMany({ where: { conversationId }, select: { userId: true } });
  },

  /** The newest `take` messages, oldest first as a chat shows them. */
  async listConversationMessages(conversationId: string, take = 150) {
    const newestFirst = await db.message.findMany({
      where: { conversationId },
      include: {
        sender: { select: userSummarySelect },
        replyToPhoto: { select: { id: true, caption: true, dateKey: true } },
      },
      orderBy: { createdAt: "desc" },
      take,
    });
    return newestFirst.reverse();
  },

  listRecentConversationMessages(conversationId: string, take = 15) {
    return db.message.findMany({
      where: { conversationId },
      include: { sender: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take,
    });
  },

  markConversationRead(memberId: string) {
    return db.conversationMember.update({ where: { id: memberId }, data: { lastReadAt: new Date() } });
  },

  createMessage(params: {
    conversationId: string;
    senderId: string | null;
    senderType: "USER" | "AI";
    content: string;
    replyToPhotoId?: string | null;
  }) {
    return db.message.create({
      data: {
        conversationId: params.conversationId,
        senderId: params.senderId,
        senderType: params.senderType,
        content: params.content,
        replyToPhotoId: params.replyToPhotoId ?? null,
      },
      include: {
        sender: { select: userSummarySelect },
        replyToPhoto: { select: { id: true, caption: true, dateKey: true } },
      },
    });
  },

  touchConversation(conversationId: string) {
    return db.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } });
  },
};
