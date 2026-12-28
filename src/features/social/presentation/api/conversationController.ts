import { readJson, withUser } from "@/shared/presentation/http";
import {
  createConversation,
  listConversations,
  readMessages,
  requireConversationMember,
  sendMessage,
} from "../../application/conversationUseCases";
import { createConversationSchema, sendMessageSchema } from "../../application/socialSchemas";
import { pathParamAfter } from "./requestParams";

export const getConversations = withUser((_req, userId) => listConversations(userId), { avatarUrls: true });

export const postConversation = withUser(
  async (req, userId) => createConversation(userId, createConversationSchema.parse(await readJson(req))),
  { avatarUrls: true },
);

export const getMessages = withUser(
  (req, userId) => readMessages(pathParamAfter(req.url, "conversations"), userId),
  { avatarUrls: true },
);

export const postMessage = withUser(async (req, userId) => {
  const conversationId = pathParamAfter(req.url, "conversations");
  // Before reading the body, so an outsider always gets 404.
  await requireConversationMember(conversationId, userId);
  return sendMessage(conversationId, userId, sendMessageSchema.parse(await readJson(req)));
}, { avatarUrls: true });
