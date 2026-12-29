import { wantsEmbeddedAvatars } from "@/shared/presentation/avatarUrls";
import { readJson, withUser } from "@/shared/presentation/http";
import { replaceChatImageWithUrl } from "../../domain/chatImage";
import {
  createConversation,
  listConversations,
  markRead,
  readMessages,
  requireConversationMember,
  sendMessage,
} from "../../application/conversationUseCases";
import { createConversationSchema, markReadSchema, messageRangeSchema, sendMessageSchema } from "../../application/socialSchemas";
import { pathParamAfter } from "./requestParams";

export const getConversations = withUser((_req, userId) => listConversations(userId), { avatarUrls: true });

export const postConversation = withUser(
  async (req, userId) => createConversation(userId, createConversationSchema.parse(await readJson(req))),
  { avatarUrls: true },
);

export const getMessages = withUser(
  async (req, userId) => {
    const range = messageRangeSchema.parse(Object.fromEntries(new URL(req.url).searchParams));
    const messages = await readMessages(pathParamAfter(req.url, "conversations"), userId, range);
    return wantsEmbeddedAvatars(req) ? messages : messages.map(replaceChatImageWithUrl);
  },
  { avatarUrls: true },
);

export const postMessage = withUser(async (req, userId) => {
  const conversationId = pathParamAfter(req.url, "conversations");
  const input = sendMessageSchema.safeParse(await readJson(req).catch(() => undefined));
  if (!input.success) {
    // Saving checks membership itself. Here nothing is saved, so check it now: an outsider always gets 404.
    await requireConversationMember(conversationId, userId);
    throw input.error;
  }
  const result = await sendMessage(conversationId, userId, input.data);
  if (wantsEmbeddedAvatars(req)) return result;
  return { ...result, message: replaceChatImageWithUrl(result.message) };
}, { avatarUrls: true });

export const postRead = withUser(async (req, userId) =>
  markRead(pathParamAfter(req.url, "conversations"), userId, markReadSchema.parse(await readJson(req)).seq),
);
