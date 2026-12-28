import { getAcceptedFriendIds } from "@/features/friends/application/friendUseCases";
import { badRequest, notFound } from "@/shared/application/errors";
import { ROUTES } from "@/shared/config/routes";
import { broadcastSupabaseEvent } from "@/shared/infrastructure/supabaseRealtime";
import { sendPushToUser } from "@/shared/infrastructure/webpush";
import { byLatestActivity, hasUnreadMessage, uniqueDirectConversations } from "../domain/conversationList";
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
  const member = await requireConversationMember(conversationId, userId);
  const messages = await conversationRepository.listConversationMessages(conversationId, MESSAGE_PAGE_SIZE);
  await conversationRepository.markConversationRead(member.id);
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
  await conversationRepository.touchConversation(conversationId);
  await broadcastMessage(conversationId, message);

  const senderName = message.sender?.name || message.sender?.username || "Bạn bè";
  // Not awaited: a slow push service must not delay the sender.
  notifyOtherMembers(conversationId, userId, senderName, input.content).catch(() => undefined);

  const mentionsAssistant = input.askAi === true || ASSISTANT_MENTION.test(input.content);
  const aiMessage = mentionsAssistant ? await postAssistantReply(conversationId) : null;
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
  await broadcastMessage(conversationId, message);
  return message;
}

function broadcastMessage(conversationId: string, message: object) {
  return broadcastSupabaseEvent(conversationChannel(conversationId), "new_message", { message });
}

async function notifyOtherMembers(conversationId: string, senderId: string, senderName: string, content: string) {
  const members = await conversationRepository.listConversationMembers(conversationId);
  const body = content.length > PUSH_PREVIEW_LENGTH ? `${content.slice(0, PUSH_PREVIEW_LENGTH)}…` : content;
  for (const member of members) {
    if (member.userId === senderId) continue;
    sendPushToUser(member.userId, {
      title: `Tin nhắn từ ${senderName}`,
      body,
      tag: `msg-${conversationId}`,
      data: { url: ROUTES.messages },
    }).catch(() => undefined);
  }
}
