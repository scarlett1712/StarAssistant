import { db } from "@/shared/infrastructure/db";

export const socialRepository = {
  // --- Friend Profile ---
  findUserSummary(id: string) {
    return db.user.findUnique({
      where: { id },
      select: { id: true, name: true, username: true, image: true },
    });
  },

  findFriendVisiblePhotos(ownerId: string, viewerId: string, limit = 30) {
    return db.diaryPhoto.findMany({
      where: {
        userId: ownerId,
        OR: [
          { visibility: "PUBLIC" },
          { visibility: "FRIENDS" },
          { visibility: "CUSTOM", audiences: { some: { userId: viewerId } } },
        ],
      },
      select: {
        id: true,
        dateKey: true,
        takenAt: true,
        caption: true,
        hideMealCalories: true,
        hideTransactionAmount: true,
        meal: { select: { id: true, mealName: true, calories: true, note: true } },
        transaction: { select: { id: true, type: true, amount: true, note: true } },
      },
      orderBy: { takenAt: "desc" },
      take: limit,
    });
  },

  // --- Diary Feed & Share ---
  findFeedPhotos(userId: string, friendIds: string[], limit: number) {
    return db.diaryPhoto.findMany({
      where: {
        OR: [
          { userId },
          { visibility: "PUBLIC" },
          ...(friendIds.length > 0 ? [{ userId: { in: friendIds }, visibility: "FRIENDS" as const }] : []),
          { visibility: "CUSTOM", audiences: { some: { userId } } },
        ],
      },
      select: {
        id: true,
        userId: true,
        dateKey: true,
        takenAt: true,
        caption: true,
        visibility: true,
        hideMealCalories: true,
        hideTransactionAmount: true,
        user: { select: { id: true, name: true, username: true, image: true } },
        meal: { select: { id: true, mealName: true, calories: true, note: true } },
        transaction: { select: { id: true, type: true, amount: true, note: true } },
      },
      orderBy: { takenAt: "desc" },
      take: limit,
    });
  },

  findOwnedPhoto(photoId: string, userId: string) {
    return db.diaryPhoto.findFirst({ where: { id: photoId, userId }, select: { id: true } });
  },

  updatePhotoShare(params: {
    photoId: string;
    visibility: "PRIVATE" | "FRIENDS" | "CUSTOM" | "PUBLIC";
    audienceUserIds?: string[];
    hideMealCalories?: boolean;
    hideTransactionAmount?: boolean;
  }) {
    return db.$transaction(async (tx) => {
      if (params.visibility === "CUSTOM" && params.audienceUserIds) {
        await tx.diaryPhotoAudience.deleteMany({ where: { photoId: params.photoId } });
        if (params.audienceUserIds.length > 0) {
          await tx.diaryPhotoAudience.createMany({
            data: params.audienceUserIds.map((uid) => ({ photoId: params.photoId, userId: uid })),
            skipDuplicates: true,
          });
        }
      } else if (params.visibility !== "CUSTOM") {
        await tx.diaryPhotoAudience.deleteMany({ where: { photoId: params.photoId } });
      }

      return tx.diaryPhoto.update({
        where: { id: params.photoId },
        data: {
          visibility: params.visibility,
          ...(params.hideMealCalories !== undefined && { hideMealCalories: params.hideMealCalories }),
          ...(params.hideTransactionAmount !== undefined && { hideTransactionAmount: params.hideTransactionAmount }),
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
  },

  // --- Shared Calendar ---
  getCalendarShareRules(userId: string) {
    return Promise.all([
      db.calendarShareRule.findMany({ where: { ownerId: userId } }),
      db.calendarShareRule.findMany({ where: { viewerId: userId } }),
    ]);
  },

  getCalendarShareRule(ownerId: string, viewerId: string) {
    return db.calendarShareRule.findUnique({
      where: { ownerId_viewerId: { ownerId, viewerId } },
    });
  },

  upsertCalendarShareRule(ownerId: string, viewerId: string, level: "NONE" | "BUSY_ONLY" | "FULL") {
    return db.calendarShareRule.upsert({
      where: { ownerId_viewerId: { ownerId, viewerId } },
      create: { ownerId, viewerId, level },
      update: { level },
    });
  },

  findSharedCalendarEvents(friendId: string, start: Date, end: Date) {
    return db.calendarEvent.findMany({
      where: {
        userId: friendId,
        startAt: { lte: end },
        endAt: { gte: start },
        visibility: { not: "PRIVATE" },
      },
      orderBy: { startAt: "asc" },
    });
  },

  findEventInvites(userId: string) {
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
  },

  findOwnedEvent(eventId: string, userId: string) {
    return db.calendarEvent.findFirst({ where: { id: eventId, userId } });
  },

  async createEventInvites(eventId: string, userIds: string[]) {
    await db.calendarEventParticipant.createMany({
      data: userIds.map((uid) => ({
        eventId,
        userId: uid,
        role: "MEMBER",
        status: "INVITED",
      })),
      skipDuplicates: true,
    });
    return db.calendarEventParticipant.findMany({
      where: { eventId },
      include: { user: { select: { id: true, name: true, username: true, image: true } } },
    });
  },

  findEventInvite(inviteId: string, userId: string) {
    return db.calendarEventParticipant.findFirst({ where: { id: inviteId, userId } });
  },

  updateEventInviteStatus(inviteId: string, status: "ACCEPTED" | "DECLINED") {
    return db.calendarEventParticipant.update({ where: { id: inviteId }, data: { status } });
  },

  // --- Conversations & Messages ---
  findUserConversations(userId: string) {
    return db.conversation.findMany({
      where: { members: { some: { userId } } },
      include: {
        members: {
          include: { user: { select: { id: true, name: true, username: true, image: true } } },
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

  findDirectConversation(userId: string, peerId: string) {
    return db.conversation.findFirst({
      where: {
        type: "DIRECT",
        AND: [{ members: { some: { userId } } }, { members: { some: { userId: peerId } } }],
      },
      include: {
        members: {
          include: { user: { select: { id: true, name: true, username: true, image: true } } },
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
          include: { user: { select: { id: true, name: true, username: true, image: true } } },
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

  listConversationMessages(conversationId: string, take = 150) {
    return db.message.findMany({
      where: { conversationId },
      include: {
        sender: { select: { id: true, name: true, username: true, image: true } },
        replyToPhoto: { select: { id: true, caption: true, dateKey: true } },
      },
      orderBy: { createdAt: "asc" },
      take,
    });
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
        sender: { select: { id: true, name: true, username: true, image: true } },
        replyToPhoto: { select: { id: true, caption: true, dateKey: true } },
      },
    });
  },

  touchConversation(conversationId: string) {
    return db.conversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } });
  },

  // --- Group Expenses ---
  listGroupExpenses(conversationId: string, take?: number) {
    return db.groupExpense.findMany({
      where: { conversationId },
      include: {
        paidBy: { select: { id: true, name: true, username: true, image: true } },
        shares: { include: { user: { select: { id: true, name: true, username: true, image: true } } } },
      },
      orderBy: { createdAt: "desc" },
      ...(take ? { take } : {}),
    });
  },

  createGroupExpense(params: {
    conversationId: string;
    paidByUserId: string;
    title: string;
    amount: number;
    splitType: "EQUAL" | "EXACT";
    note?: string | null;
    shares: { userId: string; shareAmount: number }[];
  }) {
    return db.groupExpense.create({
      data: {
        conversationId: params.conversationId,
        paidByUserId: params.paidByUserId,
        title: params.title,
        amount: Math.round(params.amount),
        splitType: params.splitType,
        note: params.note ?? null,
        shares: {
          create: params.shares.map((s) => ({
            userId: s.userId,
            shareAmount: Math.round(s.shareAmount),
            settled: s.userId === params.paidByUserId,
            settledAt: s.userId === params.paidByUserId ? new Date() : null,
          })),
        },
      },
      include: {
        paidBy: { select: { id: true, name: true, username: true, image: true } },
        shares: { include: { user: { select: { id: true, name: true, username: true, image: true } } } },
      },
    });
  },

  findGroupExpenseShare(shareId: string, conversationId: string) {
    return db.groupExpenseShare.findFirst({ where: { id: shareId, expense: { conversationId } } });
  },

  updateGroupExpenseShare(shareId: string, settled: boolean) {
    return db.groupExpenseShare.update({
      where: { id: shareId },
      data: { settled, settledAt: settled ? new Date() : null },
    });
  },
};
