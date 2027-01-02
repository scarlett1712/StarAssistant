import { badRequest, notFound } from "@/shared/application/errors";
import { USER_EVENTS } from "@/shared/config/userEvents";
import { finishInBackground } from "@/shared/infrastructure/backgroundTask";
import { sendUserEvent } from "@/shared/infrastructure/userEvents";
import { calculateSettlements, splitEqual } from "../domain/billSplit";
import { conversationChannel } from "../domain/conversationChannel";
import { conversationRepository } from "../infrastructure/conversationRepository";
import { groupExpenseRepository } from "../infrastructure/groupExpenseRepository";
import type { CreateGroupExpenseInput, SettleShareInput } from "./socialSchemas";

// Callers must have checked membership with requireConversationMember before using these.

/** All shared expenses, and who should pay whom to settle the open ones. */
export async function getGroupExpenses(conversationId: string) {
  const expenses = await groupExpenseRepository.listGroupExpenses(conversationId);
  return { expenses, settlements: calculateSettlements(expenses) };
}

/** Record an expense and split it between members. The payer defaults to the user who records it. */
export async function createGroupExpense(conversationId: string, userId: string, input: CreateGroupExpenseInput) {
  const members = await conversationRepository.listConversationMembers(conversationId);
  const memberIds = new Set(members.map((member) => member.userId));

  const shares = splitExpense(input, memberIds);
  if (shares.length === 0) throw badRequest("common.invalidData");

  const expense = await groupExpenseRepository.createGroupExpense({
    conversationId,
    paidByUserId: input.paidByUserId && memberIds.has(input.paidByUserId) ? input.paidByUserId : userId,
    title: input.title,
    amount: input.amount,
    splitType: input.splitType,
    note: input.note ?? null,
    shares,
  });
  finishInBackground(announceExpenseUpdate(conversationId, { expenseId: expense.id }));
  return expense;
}

/** Mark one member's share as paid or unpaid. Only the payer or the debtor may update a share. */
export async function settleShare(conversationId: string, userId: string, input: SettleShareInput) {
  const share = await groupExpenseRepository.findGroupExpenseShare(input.shareId, conversationId);
  if (!share) throw notFound("common.notFound");
  if (share.userId !== userId && share.expense.paidByUserId !== userId) {
    throw badRequest("common.unauthorized");
  }

  const updated = await groupExpenseRepository.updateGroupExpenseShare(share.id, input.settled);
  finishInBackground(announceExpenseUpdate(conversationId, { shareId: updated.id }));
  return updated;
}

/**
 * Each member's share. An EXACT split validates that every userId is unique, belongs to the conversation, and sums to
 * the exact total amount. Otherwise the total is split equally between the chosen members, or everyone when none were chosen.
 */
function splitExpense(input: CreateGroupExpenseInput, memberIds: ReadonlySet<string>) {
  if (input.splitType === "EXACT") {
    const exact = input.exactShares ?? [];
    if (exact.length === 0) throw badRequest("common.invalidData");
    const seen = new Set<string>();
    let total = 0;
    for (const share of exact) {
      if (!memberIds.has(share.userId) || seen.has(share.userId)) {
        throw badRequest("common.invalidData");
      }
      seen.add(share.userId);
      total += share.shareAmount;
    }
    if (total !== input.amount) throw badRequest("common.invalidData");
    return exact;
  }
  const participants = input.memberIds?.length ? [...new Set(input.memberIds)].filter((id) => memberIds.has(id)) : [...memberIds];
  return splitEqual(input.amount, participants);
}

async function announceExpenseUpdate(conversationId: string, change: { expenseId: string } | { shareId: string }) {
  const members = await conversationRepository.listConversationMembers(conversationId);
  await sendUserEvent(members.map((member) => member.userId), USER_EVENTS.expenseUpdated, { conversationId }, [
    { topic: conversationChannel(conversationId), event: USER_EVENTS.expenseUpdated, payload: change },
  ]);
}
