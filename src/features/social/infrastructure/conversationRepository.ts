import { db } from "@/shared/infrastructure/db";
import { userSummarySelect } from "./userSummarySelect";

const messageInclude = {
  sender: { select: userSummarySelect },
  replyToPhoto: { select: { id: true, caption: true, dateKey: true } },
} as const;

/** Which part of a conversation to load. Without either bound, the newest messages. */
export interface MessageRange {
  /** Only messages with a higher number, the ones a device has missed. */
  after?: number;
  /** Only messages with a lower number, for scrolling back. */
  before?: number;
  take: number;
}

export interface NewMessage {
  conversationId: string;
  senderId: string;
  content: string;
  replyToPhotoId: string | null;
  clientId: string | null;
}

interface SavedMessageRow {
  isMember: boolean;
  isLimited: boolean;
  /** False when the same clientId was already saved. Null, like every field below, when nothing was saved. */
  isNew: boolean | null;
  id: string | null;
  content: string;
  seq: number;
  createdAt: Date;
  photoId: string | null;
  photoCaption: string | null;
  photoDateKey: string | null;
  senderName: string | null;
  senderUsername: string | null;
  senderImage: string | null;
  memberIds: string[];
}

interface LastMessageRow {
  id: string;
  conversationId: string;
  senderId: string | null;
  senderType: "USER" | "AI";
  content: string;
  seq: number;
  createdAt: Date;
  senderName: string | null;
}

const RATE_WINDOW_MS = 60_000;

/** Conversations, their members and their messages. */
export const conversationRepository = {
  /** The user's conversations with the newest message of each. */
  async findUserConversations(userId: string) {
    const [conversations, lastMessages] = await Promise.all([
      db.conversation.findMany({
        where: { members: { some: { userId } } },
        include: { members: { include: { user: { select: userSummarySelect } } } },
        orderBy: { updatedAt: "desc" },
      }),
      // Written by hand because a nested `take: 1` makes Prisma load every message of every conversation.
      db.$queryRaw<LastMessageRow[]>`
        SELECT m."id", m."conversationId", m."senderId", m."senderType"::text AS "senderType", m."content", m."seq",
               m."createdAt", u."name" AS "senderName"
        FROM "ConversationMember" cm
        JOIN "Conversation" c ON c."id" = cm."conversationId"
        JOIN "Message" m ON m."conversationId" = c."id" AND m."seq" = c."lastSeq"
        LEFT JOIN "User" u ON u."id" = m."senderId"
        WHERE cm."userId" = ${userId}
      `,
    ]);
    const lastByConversation = new Map(
      lastMessages.map(({ senderName, ...message }) => [
        message.conversationId,
        { ...message, sender: message.senderId ? { id: message.senderId, name: senderName } : null },
      ]),
    );
    return conversations.map((conversation) => ({
      ...conversation,
      lastMessage: lastByConversation.get(conversation.id) ?? null,
    }));
  },

  /**
   * How many conversations have something unread. Several direct conversations with the same person count as one, the
   * most recently active, which is the only one the list shows.
   */
  async countUnreadConversations(userId: string): Promise<number> {
    const [{ count }] = await db.$queryRaw<{ count: number }[]>`
      SELECT COUNT(*) FILTER (WHERE "isUnread")::int AS count
      FROM (
        SELECT DISTINCT ON (COALESCE(peer."userId", c."id")) c."lastSeq" > cm."lastReadSeq" AS "isUnread"
        FROM "ConversationMember" cm
        JOIN "Conversation" c ON c."id" = cm."conversationId"
        LEFT JOIN "ConversationMember" peer
          ON c."type" = 'DIRECT' AND peer."conversationId" = c."id" AND peer."userId" <> cm."userId"
        WHERE cm."userId" = ${userId}
        ORDER BY COALESCE(peer."userId", c."id"), c."updatedAt" DESC
      ) AS listed
    `;
    return count;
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

  findConversationMeta(conversationId: string) {
    return db.conversation.findUnique({
      where: { id: conversationId },
      select: {
        id: true,
        type: true,
        members: { select: { userId: true } },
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

  /** Part of a conversation, oldest first as a chat shows it. */
  async listConversationMessages(conversationId: string, { after, before, take }: MessageRange) {
    if (after !== undefined) {
      return db.message.findMany({
        where: { conversationId, seq: { gt: after } },
        include: messageInclude,
        orderBy: { seq: "asc" },
        take,
      });
    }
    const newestFirst = await db.message.findMany({
      where: { conversationId, ...(before !== undefined && { seq: { lt: before } }) },
      include: messageInclude,
      orderBy: { seq: "desc" },
      take,
    });
    return newestFirst.reverse();
  },

  listRecentConversationMessages(conversationId: string, take = 15) {
    return db.message.findMany({
      where: { conversationId },
      include: { sender: { select: { name: true } } },
      orderBy: { seq: "desc" },
      take,
    });
  },

  /** Record that the member has read up to a message. Never moves backwards, nor past the newest message. */
  async markRead(conversationId: string, userId: string, seq: number) {
    await db.$executeRaw`
      UPDATE "ConversationMember" cm
      SET "lastReadSeq" = LEAST(${seq}, c."lastSeq"), "lastReadAt" = ${new Date()}
      FROM "Conversation" c
      WHERE c."id" = cm."conversationId" AND cm."conversationId" = ${conversationId} AND cm."userId" = ${userId}
        AND cm."lastReadSeq" < LEAST(${seq}, c."lastSeq")
    `;
  },

  /**
   * Save a member's message and return it with everyone who should receive it. One statement does what used to take
   * about seven round trips: check membership and the sending limit, insert, and read the sender, photo and members.
   * A message whose clientId was already saved is returned again instead of being added twice.
   */
  async saveMessage(input: NewMessage, maxPerMinute: number) {
    const { conversationId, senderId, content, replyToPhotoId, clientId } = input;
    const now = new Date();
    const [row] = await db.$queryRaw<SavedMessageRow[]>`
      WITH member AS (
        SELECT 1 FROM "ConversationMember" WHERE "conversationId" = ${conversationId} AND "userId" = ${senderId}
      ), recent AS (
        SELECT COUNT(*) >= ${maxPerMinute} AS "isLimited" FROM "Message"
        WHERE "conversationId" = ${conversationId} AND "senderId" = ${senderId}
          AND "createdAt" > ${new Date(now.getTime() - RATE_WINDOW_MS)}
      ), existing AS (
        SELECT "id", "content", "seq", "createdAt", "replyToPhotoId" FROM "Message"
        WHERE "conversationId" = ${conversationId} AND "senderId" = ${senderId} AND "clientId" = ${clientId}::text
      ), inserted AS (
        INSERT INTO "Message" ("id", "conversationId", "senderId", "content", "replyToPhotoId", "clientId", "createdAt")
        SELECT ${crypto.randomUUID()}, ${conversationId}, ${senderId}, ${content},
               (
                 SELECT dp."id" FROM "DiaryPhoto" dp
                 WHERE dp."id" = ${replyToPhotoId}::text
                   AND (
                     dp."userId" = ${senderId}
                     OR dp."visibility" = 'PUBLIC'
                     OR (
                       dp."visibility" = 'FRIENDS'
                       AND EXISTS (
                         SELECT 1 FROM "Friendship" f
                         WHERE f."status" = 'ACCEPTED'
                           AND ((f."requesterId" = ${senderId} AND f."addresseeId" = dp."userId")
                             OR (f."requesterId" = dp."userId" AND f."addresseeId" = ${senderId}))
                       )
                     )
                     OR (
                       dp."visibility" = 'CUSTOM'
                       AND EXISTS (
                         SELECT 1 FROM "DiaryPhotoAudience" a
                         WHERE a."photoId" = dp."id" AND a."userId" = ${senderId}
                       )
                       AND EXISTS (
                         SELECT 1 FROM "Friendship" f
                         WHERE f."status" = 'ACCEPTED'
                           AND ((f."requesterId" = ${senderId} AND f."addresseeId" = dp."userId")
                             OR (f."requesterId" = dp."userId" AND f."addresseeId" = ${senderId}))
                       )
                     )
                   )
               ), ${clientId}::text, ${now}
        FROM member, recent
        WHERE NOT recent."isLimited" AND NOT EXISTS (SELECT 1 FROM existing)
        RETURNING "id", "content", "seq", "createdAt", "replyToPhotoId"
      ), saved AS (
        SELECT *, TRUE AS "isNew" FROM inserted
        UNION ALL
        SELECT existing.*, FALSE AS "isNew" FROM existing, member
      )
      SELECT EXISTS (SELECT 1 FROM member) AS "isMember", recent."isLimited",
             saved."isNew", saved."id", saved."content", saved."seq", saved."createdAt",
             photo."id" AS "photoId", photo."caption" AS "photoCaption", photo."dateKey" AS "photoDateKey",
             sender."name" AS "senderName", sender."username" AS "senderUsername", sender."image" AS "senderImage",
             ARRAY(SELECT "userId" FROM "ConversationMember" WHERE "conversationId" = ${conversationId}) AS "memberIds"
      FROM recent
      LEFT JOIN saved ON TRUE
      LEFT JOIN "User" sender ON sender."id" = ${senderId}
      LEFT JOIN "DiaryPhoto" photo ON photo."id" = saved."replyToPhotoId"
    `;
    if (!row.isMember) return { status: "notMember" as const };
    if (row.id === null) return { status: "limited" as const };
    return {
      status: "saved" as const,
      isNew: row.isNew === true,
      memberIds: row.memberIds,
      message: {
        id: row.id,
        conversationId,
        senderId,
        senderType: "USER" as const,
        content: row.content,
        replyToPhotoId: row.photoId,
        seq: row.seq,
        clientId,
        createdAt: row.createdAt,
        sender: { id: senderId, name: row.senderName, username: row.senderUsername, image: row.senderImage },
        replyToPhoto:
          row.photoId && row.photoDateKey ? { id: row.photoId, caption: row.photoCaption, dateKey: row.photoDateKey } : null,
      },
    };
  },

  createAssistantMessage(conversationId: string, content: string) {
    return db.message.create({
      data: { conversationId, senderId: null, senderType: "AI", content },
      include: messageInclude,
    });
  },

  findMessageContent(conversationId: string, messageId: string) {
    return db.message.findFirst({
      where: { id: messageId, conversationId },
      select: { id: true, content: true },
    });
  },
};
