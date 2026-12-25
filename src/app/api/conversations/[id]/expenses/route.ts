import { z } from "zod";
import { calculateSettlements, splitEqual } from "@/features/social/domain/billSplit";
import { badRequest, notFound } from "@/shared/application/errors";
import { db } from "@/shared/infrastructure/db";
import { broadcastSupabaseEvent } from "@/shared/infrastructure/supabaseRealtime";
import { readJson, withUser } from "@/shared/presentation/http";

const createExpenseSchema = z.object({
  title: z.string().trim().min(1).max(120),
  amount: z.number().positive(),
  paidByUserId: z.string().min(1).optional(),
  splitType: z.enum(["EQUAL", "EXACT"]).default("EQUAL"),
  memberIds: z.array(z.string().min(1)).optional(),
  exactShares: z.array(z.object({ userId: z.string().min(1), shareAmount: z.number().nonnegative() })).optional(),
  note: z.string().max(300).optional(),
});

const settleSchema = z.object({
  shareId: z.string().min(1),
  settled: z.boolean(),
});

function extractConversationId(url: string): string {
  const segments = new URL(url).pathname.split("/").filter(Boolean);
  return segments[segments.indexOf("conversations") + 1];
}

export const GET = withUser(async (req, userId) => {
  const conversationId = extractConversationId(req.url);
  const member = await db.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId, userId } },
  });
  if (!member) throw notFound("common.notFound");

  const expenses = await db.groupExpense.findMany({
    where: { conversationId },
    include: {
      paidBy: { select: { id: true, name: true, username: true, image: true } },
      shares: {
        include: {
          user: { select: { id: true, name: true, username: true, image: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const settlements = calculateSettlements(expenses);
  return { expenses, settlements };
});

export const POST = withUser(async (req, userId) => {
  const conversationId = extractConversationId(req.url);
  const member = await db.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId, userId } },
  });
  if (!member) throw notFound("common.notFound");

  const body = createExpenseSchema.parse(await readJson(req));
  const members = await db.conversationMember.findMany({
    where: { conversationId },
    select: { userId: true },
  });
  const allowedIds = new Set(members.map((m) => m.userId));
  const paidByUserId = body.paidByUserId && allowedIds.has(body.paidByUserId) ? body.paidByUserId : userId;

  let shares: { userId: string; shareAmount: number }[];
  if (body.splitType === "EXACT" && body.exactShares && body.exactShares.length > 0) {
    shares = body.exactShares.filter((s) => allowedIds.has(s.userId));
  } else {
    const targetIds = (body.memberIds && body.memberIds.length > 0
      ? body.memberIds.filter((id) => allowedIds.has(id))
      : [...allowedIds]);
    shares = splitEqual(body.amount, targetIds);
  }

  if (shares.length === 0) throw badRequest("common.invalidData");

  const expense = await db.groupExpense.create({
    data: {
      conversationId,
      paidByUserId,
      title: body.title,
      amount: Math.round(body.amount),
      splitType: body.splitType,
      note: body.note ?? null,
      shares: {
        create: shares.map((s) => ({
          userId: s.userId,
          shareAmount: Math.round(s.shareAmount),
          settled: s.userId === paidByUserId,
          settledAt: s.userId === paidByUserId ? new Date() : null,
        })),
      },
    },
    include: {
      paidBy: { select: { id: true, name: true, username: true, image: true } },
      shares: {
        include: {
          user: { select: { id: true, name: true, username: true, image: true } },
        },
      },
    },
  });

  await broadcastSupabaseEvent(`conversation:${conversationId}`, "expense_updated", {
    expenseId: expense.id,
  });

  return expense;
});

export const PATCH = withUser(async (req, userId) => {
  const conversationId = extractConversationId(req.url);
  const member = await db.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId, userId } },
  });
  if (!member) throw notFound("common.notFound");

  const body = settleSchema.parse(await readJson(req));
  const share = await db.groupExpenseShare.findFirst({
    where: { id: body.shareId, expense: { conversationId } },
  });
  if (!share) throw notFound("common.notFound");

  const updated = await db.groupExpenseShare.update({
    where: { id: share.id },
    data: {
      settled: body.settled,
      settledAt: body.settled ? new Date() : null,
    },
  });

  await broadcastSupabaseEvent(`conversation:${conversationId}`, "expense_updated", {
    shareId: updated.id,
  });

  return updated;
});
