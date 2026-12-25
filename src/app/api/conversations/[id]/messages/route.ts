import { z } from "zod";
import { notFound } from "@/shared/application/errors";
import { db } from "@/shared/infrastructure/db";
import { postChatCompletion } from "@/shared/infrastructure/llmGateway";
import { broadcastSupabaseEvent } from "@/shared/infrastructure/supabaseRealtime";
import { readJson, withUser } from "@/shared/presentation/http";

const sendSchema = z.object({
  content: z.string().trim().min(1).max(2000),
  replyToPhotoId: z.string().min(1).optional().nullable(),
  askAi: z.boolean().optional(),
});

const GEMINI_MODELS = ["gemini-2.5-flash-lite", "gemini-2.5-flash"];

export const GET = withUser(async (req, userId) => {
  const segments = new URL(req.url).pathname.split("/").filter(Boolean);
  const conversationId = segments[segments.indexOf("conversations") + 1];

  const member = await db.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId, userId } },
  });
  if (!member) throw notFound("common.notFound");

  const messages = await db.message.findMany({
    where: { conversationId },
    include: {
      sender: { select: { id: true, name: true, username: true, image: true } },
      replyToPhoto: { select: { id: true, caption: true, dateKey: true } },
    },
    orderBy: { createdAt: "asc" },
    take: 150,
  });

  await db.conversationMember.update({
    where: { id: member.id },
    data: { lastReadAt: new Date() },
  });

  return messages;
});

export const POST = withUser(async (req, userId) => {
  const segments = new URL(req.url).pathname.split("/").filter(Boolean);
  const conversationId = segments[segments.indexOf("conversations") + 1];

  const member = await db.conversationMember.findUnique({
    where: { conversationId_userId: { conversationId, userId } },
  });
  if (!member) throw notFound("common.notFound");

  const body = sendSchema.parse(await readJson(req));

  const userMessage = await db.message.create({
    data: {
      conversationId,
      senderId: userId,
      senderType: "USER",
      content: body.content,
      replyToPhotoId: body.replyToPhotoId ?? null,
    },
    include: {
      sender: { select: { id: true, name: true, username: true, image: true } },
      replyToPhoto: { select: { id: true, caption: true, dateKey: true } },
    },
  });

  await db.conversation.update({
    where: { id: conversationId },
    data: { updatedAt: new Date() },
  });

  await broadcastSupabaseEvent(`conversation:${conversationId}`, "new_message", {
    message: userMessage,
  });

  const shouldCallAi = body.askAi === true || /@star\b/i.test(body.content);
  let aiMessage = null;

  if (shouldCallAi) {
    // Only feed recent group messages & group expenses — NEVER leak private health/wallet/hidden calendar data!
    const [recentMsgs, groupExpenses] = await Promise.all([
      db.message.findMany({
        where: { conversationId },
        include: { sender: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
        take: 15,
      }),
      db.groupExpense.findMany({
        where: { conversationId },
        include: { paidBy: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
    ]);

    const transcript = recentMsgs
      .reverse()
      .map((m) => `${m.senderType === "AI" ? "Star AI" : m.sender?.name || "Thành viên"}: ${m.content}`)
      .join("\n");

    const expenseSummary =
      groupExpenses.length > 0
        ? groupExpenses
            .map((e) => `- ${e.title}: ${Math.round(e.amount).toLocaleString("vi-VN")}đ (trả bởi ${e.paidBy.name || "Thành viên"})`)
            .join("\n")
        : "Chưa có khoản chi chung nào.";

    let replyText = "Bé Sao đang bận chút xíu, mọi người hỏi lại sau nha! ✨";
    try {
      const res = await postChatCompletion({
        geminiModels: GEMINI_MODELS,
        payload: {
          messages: [
            {
              role: "system",
              content:
                "Bạn là Star AI (Bé Sao) trong phòng chat nhóm bạn bè. Giúp mọi người lên kế hoạch đi chơi, dự trù ngân sách và chia tiền ngắn gọn, vui vẻ bằng tiếng Việt. TUYỆT ĐỐI không tiết lộ dữ liệu cá nhân/ví riêng/sức khỏe của bất kỳ thành viên nào.",
            },
            {
              role: "user",
              content: `Chi tiêu chung của nhóm:\n${expenseSummary}\n\nTin nhắn gần đây:\n${transcript}\n\nHãy trả lời câu hỏi mới nhất ngắn gọn, dễ thương.`,
            },
          ],
          temperature: 0.6,
        },
        logLabel: "group chat @Star",
      });
      if (res.ok) {
        const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
        const txt = data.choices?.[0]?.message?.content?.trim();
        if (txt) replyText = txt;
      }
    } catch {
      // keep fallback replyText
    }

    aiMessage = await db.message.create({
      data: {
        conversationId,
        senderId: null,
        senderType: "AI",
        content: replyText,
      },
      include: {
        sender: { select: { id: true, name: true, username: true, image: true } },
        replyToPhoto: { select: { id: true, caption: true, dateKey: true } },
      },
    });

    await broadcastSupabaseEvent(`conversation:${conversationId}`, "new_message", {
      message: aiMessage,
    });
  }

  return { message: userMessage, aiMessage };
});
