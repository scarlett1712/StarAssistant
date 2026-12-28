import { getAcceptedFriendIds } from "@/features/friends/application/friendUseCases";
import { badRequest, notFound } from "@/shared/application/errors";
import { ROUTES } from "@/shared/config/routes";
import { finishInBackground } from "@/shared/infrastructure/backgroundTask";
import { broadcastSupabaseEvent } from "@/shared/infrastructure/supabaseRealtime";
import { sendPushToUser } from "@/shared/infrastructure/webpush";
import { byLatestActivity, hasUnreadMessage, isUnread, uniqueDirectConversations } from "../domain/conversationList";
import { conversationRepository } from "../infrastructure/conversationRepository";
import { generateGroupChatReply } from "./groupChatAssistant";
import type { CreateConversationInput, SendMessageInput } from "./socialSchemas";

const MESSAGE_PAGE_SIZE = 150;
const DEFAULT_GROUP_TITLE = "Nhóm bạn mới";
/** A group needs at least this many people besides its creator. */
const MIN_GROUP_PEERS = 2;
const PUSH_PREVIEW_LENGTH = 80;
const ASSISTANT_MENTION = /@star\b/i;

/** Supabase Realtime channel of one conversation. */
export const conversationChannel = (conversationId: string) => `conversation:${conversationId}`;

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
    .map((conversation) => ({
      ...conversation,
      lastMessage: conversation.messages[0] ?? null,
      hasUnread: hasUnreadMessage(conversation, userId),
      messages: undefined,
    }));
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

/** Messages of a conversation the user belongs to. Reading them marks the conversation as read. */
export async function readMessages(conversationId: string, userId: string) {
  // Loaded together to save a round trip. An outsider still gets 404, because the messages are then discarded.
  const [member, messages] = await Promise.all([
    requireConversationMember(conversationId, userId),
    conversationRepository.listConversationMessages(conversationId, MESSAGE_PAGE_SIZE),
  ]);
  // An open chat reloads often, and usually there is nothing new to record.
  if (isUnread(messages.at(-1), member.lastReadAt, userId)) {
    await conversationRepository.markConversationRead(member.id);
  }
  return messages;
}

/**
 * Save a message, tell the other members, and let the assistant answer when it is asked or mentioned (@star).
 * The caller must have checked membership with requireConversationMember.
 */
export async function sendMessage(conversationId: string, userId: string, input: SendMessageInput) {
  const message = await conversationRepository.createMessage({
    conversationId,
    senderId: userId,
    senderType: "USER",
    content: input.content,
    replyToPhotoId: input.replyToPhotoId ?? null,
  });
  broadcastMessage(conversationId, message);

  const senderName = message.sender?.name || message.sender?.username || "Bạn bè";
  finishInBackground(notifyOtherMembers(conversationId, userId, senderName, input.content));

  const mentionsAssistant = input.askAi === true || ASSISTANT_MENTION.test(input.content);
  const [aiMessage] = await Promise.all([
    mentionsAssistant ? postAssistantReply(conversationId) : null,
    conversationRepository.touchConversation(conversationId),
  ]);
  return { message, aiMessage };
}

async function postAssistantReply(conversationId: string) {
  const content = await generateGroupChatReply(conversationId);
  const message = await conversationRepository.createMessage({
    conversationId,
    senderId: null,
    senderType: "AI",
    content,
  });
  broadcastMessage(conversationId, message);
  return message;
}

function broadcastMessage(conversationId: string, message: object) {
  finishInBackground(broadcastSupabaseEvent(conversationChannel(conversationId), "new_message", { message }));
}

async function notifyOtherMembers(conversationId: string, senderId: string, senderName: string, content: string) {
  const members = await conversationRepository.listConversationMembers(conversationId);
  const body = content.length > PUSH_PREVIEW_LENGTH ? `${content.slice(0, PUSH_PREVIEW_LENGTH)}…` : content;
  // One member's failed push must not stop the others.
  await Promise.allSettled(
    members
      .filter((member) => member.userId !== senderId)
      .map((member) =>
        sendPushToUser(member.userId, {
          title: `Tin nhắn từ ${senderName}`,
          body,
          tag: `msg-${conversationId}`,
          data: { url: ROUTES.messages },
        }),
      ),
  );
}
