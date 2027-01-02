import { getAcceptedFriendIds } from "@/features/friends/application/friendUseCases";
import { HttpError, badRequest, notFound } from "@/shared/application/errors";
import { ROUTES } from "@/shared/config/routes";
import { USER_EVENTS } from "@/shared/config/userEvents";
import { finishInBackground } from "@/shared/infrastructure/backgroundTask";
import { checkSharedRateLimit } from "@/shared/infrastructure/sharedRateLimiter";
import { sendUserEvent } from "@/shared/infrastructure/userEvents";
import { sendPushToUser } from "@/shared/infrastructure/webpush";
import { parseImageDataUrl } from "@/shared/domain/imageDataUrl";
import { conversationChannel } from "../domain/conversationChannel";
import { encodeChatImage, previewChatMessage, replaceChatImageWithUrl, splitChatImage } from "../domain/chatImage";
import { byLatestActivity, uniqueDirectConversations, unreadCount } from "../domain/conversationList";
import { conversationRepository, type NewMessage } from "../infrastructure/conversationRepository";
import { generateGroupChatReply } from "./groupChatAssistant";
import type { CreateConversationInput, MessageRangeInput, SendMessageInput } from "./socialSchemas";

/** Far above what a person types. Counted per conversation. */
const MAX_MESSAGES_PER_MINUTE = 30;
const ASSISTANT_LIMITS = [
  { name: "min", maxRequests: 6, windowMs: 60_000 },
  { name: "day", maxRequests: 100, windowMs: 24 * 60 * 60_000 },
];
const ASSISTANT_LIMIT_REPLY = "Bé Sao trả lời nhiều quá nên cần nghỉ một chút, lát nữa hỏi lại nha! ✨";
const DEFAULT_GROUP_TITLE = "Nhóm bạn mới";
/** A group needs at least this many people besides its creator. */
const MIN_GROUP_PEERS = 2;
const PUSH_PREVIEW_LENGTH = 80;
const ASSISTANT_MENTION = /@star\b/i;

/** The user's membership. Reports 404 to outsiders, so they cannot tell whether the conversation exists. */
export async function requireConversationMember(conversationId: string, userId: string) {
  const member = await conversationRepository.findConversationMember(conversationId, userId);
  if (!member) throw notFound("common.notFound");
  return member;
}

// ---------- Conversations ----------

/** The user's conversations with their last message and unread state, newest activity first. */
export async function listConversations(userId: string) {
  const conversations = await conversationRepository.findUserConversations(userId);
  return uniqueDirectConversations(conversations, userId)
    .sort(byLatestActivity)
    .map((conversation) => {
      const unread = unreadCount(conversation, userId);
      return { ...conversation, unreadCount: unread, hasUnread: unread > 0 };
    });
}

/** Open the direct conversation with a friend, creating it if needed, or create a group of friends. */
export async function createConversation(userId: string, input: CreateConversationInput) {
  const friendIds = await getAcceptedFriendIds(userId);
  const peerIds = [...new Set(input.memberIds)].filter((id) => id !== userId && friendIds.includes(id));
  if (peerIds.length === 0) throw badRequest("common.invalidData");

  if (input.type === "DIRECT") {
    const [peerId] = peerIds;
    const existing = await conversationRepository.findDirectConversation(userId, peerId);
    return existing ?? conversationRepository.createConversation({ type: "DIRECT", createdBy: userId, peerIds: [peerId] });
  }

  if (peerIds.length < MIN_GROUP_PEERS) throw badRequest("common.invalidData");
  return conversationRepository.createConversation({
    type: "GROUP",
    title: input.title || DEFAULT_GROUP_TITLE,
    createdBy: userId,
    peerIds,
  });
}

// ---------- Messages ----------

/** Part of a conversation the user belongs to. Loading its newest messages marks them as read. */
export async function readMessages(conversationId: string, userId: string, { after, before, limit }: MessageRangeInput) {
  // Loaded together to save a round trip. An outsider still gets 404, because the messages are then discarded.
  const [member, messages] = await Promise.all([
    requireConversationMember(conversationId, userId),
    conversationRepository.listConversationMessages(conversationId, { after, before, take: limit }),
  ]);
  const newest = messages.at(-1)?.seq ?? 0;
  if (newest > member.lastReadSeq) {
    finishInBackground(conversationRepository.markRead(conversationId, userId, newest));
  }
  return messages;
}

/** Record reading of messages that arrived live, without loading anything. Has no effect for outsiders. */
export async function markRead(conversationId: string, userId: string, seq: number) {
  await conversationRepository.markRead(conversationId, userId, seq);
  return { ok: true };
}

/** Decode and return the binary image attached to a chat message for a conversation member. */
export async function getMessageImage(conversationId: string, messageId: string, userId: string) {
  const [, row] = await Promise.all([
    requireConversationMember(conversationId, userId),
    conversationRepository.findMessageContent(conversationId, messageId),
  ]);
  if (!row) throw notFound("common.notFound");
  const { imageDataUrl } = splitChatImage(row.content);
  const image = imageDataUrl ? parseImageDataUrl(imageDataUrl) : null;
  if (!image) throw notFound("common.notFound");
  return image;
}

/** Broadcast an ephemeral typing indicator to the other members of the conversation. */
export async function announceTyping(conversationId: string, userId: string) {
  await requireConversationMember(conversationId, userId);
  const members = await conversationRepository.listConversationMembers(conversationId);
  const recipientIds = members.map((member) => member.userId).filter((id) => id !== userId);
  if (recipientIds.length > 0) {
    finishInBackground(
      sendUserEvent(recipientIds, USER_EVENTS.typing, { conversationId, userId }, [
        { topic: conversationChannel(conversationId), event: USER_EVENTS.typing, payload: { conversationId, userId } },
      ]),
    );
  }
  return { ok: true };
}

/**
 * Save a member's message. Delivery to the other members happens after the response, and so does the assistant's answer
 * when it is asked or mentioned (@star): it arrives like any other message.
 */
export async function sendMessage(conversationId: string, userId: string, input: SendMessageInput) {
  if (input.imageDataUrl && !parseImageDataUrl(input.imageDataUrl)) {
    throw badRequest("common.invalidData");
  }
  // Block sending new messages in DIRECT conversations when the two users are no longer accepted friends.
  const meta = await conversationRepository.findConversationMeta(conversationId);
  if (!meta) throw notFound("common.notFound");
  if (!meta.members.some((m) => m.userId === userId)) throw notFound("common.notFound");
  if (meta.type === "DIRECT") {
    const peer = meta.members.find((m) => m.userId !== userId);
    if (peer) {
      const friendIds = await getAcceptedFriendIds(userId);
      if (!friendIds.includes(peer.userId)) throw badRequest("common.unauthorized");
    }
  }
  const encodedContent = encodeChatImage(input.content, input.imageDataUrl);
  const saved = await saveMessage({
    conversationId,
    senderId: userId,
    content: encodedContent,
    replyToPhotoId: input.replyToPhotoId ?? null,
    clientId: input.clientId ?? null,
  });
  if (saved.status === "notMember") throw notFound("common.notFound");
  if (saved.status === "limited") throw new HttpError(429, "common.tooManyRequests");

  const { message, memberIds } = saved;
  // A repeat of a message that was already saved has been delivered and answered before.
  if (saved.isNew) {
    finishInBackground(deliverMessage(message, memberIds));
    finishInBackground(pushToOtherMembers(message, memberIds));
    if (input.askAi === true || ASSISTANT_MENTION.test(input.content)) {
      const reply = postAssistantReply(conversationId, userId, memberIds);
      // Clients from before clientId existed, such as the mobile app, read the answer from this response.
      if (input.clientId === undefined) return { message, aiMessage: await reply };
      finishInBackground(reply);
    }
  }
  return { message, aiMessage: null };
}

async function saveMessage(message: NewMessage) {
  try {
    return await conversationRepository.saveMessage(message, MAX_MESSAGES_PER_MINUTE);
  } catch (error) {
    if (message.clientId === null) throw error;
    // Two copies of the same request ran at once and the other one won. This time its message is found.
    return conversationRepository.saveMessage(message, MAX_MESSAGES_PER_MINUTE);
  }
}

async function postAssistantReply(conversationId: string, userId: string, memberIds: string[]) {
  const content = (await mayAskAssistant(userId)) ? await generateGroupChatReply(conversationId) : ASSISTANT_LIMIT_REPLY;
  const message = await conversationRepository.createAssistantMessage(conversationId, content);
  finishInBackground(deliverMessage(message, memberIds));
  return message;
}

/** Every answer costs a model call, so one person can ask only so often, across all their conversations. */
async function mayAskAssistant(userId: string): Promise<boolean> {
  const results = await Promise.all(
    ASSISTANT_LIMITS.map(({ name, ...limit }) => checkSharedRateLimit(`star-chat-${name}:${userId}`, limit)),
  );
  return results.every((result) => result.success);
}

type DeliveredMessage = Omit<Awaited<ReturnType<typeof conversationRepository.createAssistantMessage>>, "senderType"> & {
  senderType: "USER" | "AI";
};

/** Send a message to every member's own channel, including the sender's, for their other devices. */
function deliverMessage(message: DeliveredMessage, memberIds: string[]) {
  // Leave out the 22 KB picture and replace embedded chat images with their cached URL.
  const { id, name, username } = message.sender ?? {};
  const lightMessage = replaceChatImageWithUrl(message);
  const payload = { message: { ...lightMessage, sender: id ? { id, name, username } : null } };
  return sendUserEvent(memberIds, USER_EVENTS.newMessage, payload, [
    // The website no longer listens to this shared channel. It remains for the mobile app.
    { topic: conversationChannel(message.conversationId), event: USER_EVENTS.newMessage, payload: { message } },
  ]);
}

async function pushToOtherMembers(message: DeliveredMessage, memberIds: string[]) {
  const { content, conversationId, sender } = message;
  const body = previewChatMessage(content, PUSH_PREVIEW_LENGTH);
  // One member's failed push must not stop the others.
  await Promise.allSettled(
    memberIds
      .filter((id) => id !== message.senderId)
      .map((id) =>
        sendPushToUser(id, {
          title: `Tin nhắn từ ${sender?.name || sender?.username || "Bạn bè"}`,
          body,
          tag: `msg-${conversationId}`,
          data: { url: ROUTES.messages },
        }),
      ),
  );
}
