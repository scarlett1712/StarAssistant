import { db } from "@/shared/infrastructure/db";
import { userSummarySelect } from "./userSummarySelect";

/** Expenses shared inside a conversation, and each member's share. */
export const groupExpenseRepository = {
  listGroupExpenses(conversationId: string, take?: number) {
    return db.groupExpense.findMany({
      where: { conversationId },
      include: {
        paidBy: { select: userSummarySelect },
        shares: { include: { user: { select: userSummarySelect } } },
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
        paidBy: { select: userSummarySelect },
        shares: { include: { user: { select: userSummarySelect } } },
      },
    });
  },

  findGroupExpenseShare(shareId: string, conversationId: string) {
    return db.groupExpenseShare.findFirst({
      where: { id: shareId, expense: { conversationId } },
      include: { expense: { select: { paidByUserId: true } } },
    });
  },

  updateGroupExpenseShare(shareId: string, settled: boolean) {
    return db.groupExpenseShare.update({
      where: { id: shareId },
      data: { settled, settledAt: settled ? new Date() : null },
    });
  },
};
