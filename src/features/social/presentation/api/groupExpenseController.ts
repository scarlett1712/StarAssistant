import { readJson, withUser } from "@/shared/presentation/http";
import { requireConversationMember } from "../../application/conversationUseCases";
import { createGroupExpense, getGroupExpenses, settleShare } from "../../application/groupExpenseUseCases";
import { createGroupExpenseSchema, settleShareSchema } from "../../application/socialSchemas";
import { pathParamAfter } from "./requestParams";

/** The conversation in the URL. Checked before the body is read, so an outsider always gets 404. */
async function memberConversationId(url: string, userId: string): Promise<string> {
  const conversationId = pathParamAfter(url, "conversations");
  await requireConversationMember(conversationId, userId);
  return conversationId;
}

export const GET = withUser(
  async (req, userId) => getGroupExpenses(await memberConversationId(req.url, userId)),
  { avatarUrls: true },
);

export const POST = withUser(async (req, userId) => {
  const conversationId = await memberConversationId(req.url, userId);
  return createGroupExpense(conversationId, userId, createGroupExpenseSchema.parse(await readJson(req)));
}, { avatarUrls: true });

export const PATCH = withUser(async (req, userId) => {
  const conversationId = await memberConversationId(req.url, userId);
  return settleShare(conversationId, settleShareSchema.parse(await readJson(req)));
});
