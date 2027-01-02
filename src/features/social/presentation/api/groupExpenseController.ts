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
  async (req, userId) => {
    // Loaded together to save a round trip. For an outsider the check fails and the expenses are discarded.
    const [, expenses] = await Promise.all([
      memberConversationId(req.url, userId),
      getGroupExpenses(pathParamAfter(req.url, "conversations")),
    ]);
    return expenses;
  },
  { avatarUrls: true },
);

export const POST = withUser(async (req, userId) => {
  const conversationId = await memberConversationId(req.url, userId);
  return createGroupExpense(conversationId, userId, createGroupExpenseSchema.parse(await readJson(req)));
}, { avatarUrls: true });

export const PATCH = withUser(async (req, userId) => {
  const conversationId = await memberConversationId(req.url, userId);
  return settleShare(conversationId, userId, settleShareSchema.parse(await readJson(req)));
});
