import { z } from "zod";
import { socialRepository } from "@/features/social/infrastructure/socialRepository";
import { notFound } from "@/shared/application/errors";
import { ROUTES } from "@/shared/config/routes";
import { postChatCompletion } from "@/shared/infrastructure/llmGateway";
import { broadcastSupabaseEvent } from "@/shared/infrastructure/supabaseRealtime";
import { sendPushToUser } from "@/shared/infrastructure/webpush";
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

  const member = await socialRepository.findConversationMember(conversationId, userId);
  if (!member) throw notFound("common.notFound");

  const messages = await socialRepository.listConversationMessages(conversationId, 150);
  await socialRepository.markConversationRead(member.id);

  return messages;
});

export const POST = withUser(async (req, userId) => {
  const segments = new URL(req.url).pathname.split("/").filter(Boolean);
  const conversationId = segments[segments.indexOf("conversations") + 1];

  const member = await socialRepository.findConversationMember(conversationId, userId);
  if (!member) throw notFound("common.notFound");

  const body = sendSchema.parse(await readJson(req));

  const userMessage = await socialRepository.createMessage({
    conversationId,
    senderId: userId,
    senderType: "USER",
    content: body.content,
    replyToPhotoId: body.replyToPhotoId ?? null,
  });

  await socialRepository.touchConversation(conversationId);

  await broadcastSupabaseEvent(`conversation:${conversationId}`, "new_message", {
    message: userMessage,
  });

  // Notify all other conversation members via Web Push (non-blocking).
  socialRepository
    .listConversationMembers(conversationId)
    .then((members) => {
      const senderName = userMessage.sender?.name || userMessage.sender?.username || "Bạn bè";
      const preview = body.content.length > 80 ? `${body.content.slice(0, 80)}…` : body.content;
      for (const m of members) {
        if (m.userId === userId) continue;
        sendPushToUser(m.userId, {
          title: `Tin nhắn từ ${senderName}`,
          body: preview,
          tag: `msg-${conversationId}`,
          data: { url: ROUTES.messages },
        }).catch(() => undefined);
      }
    })
    .catch(() => undefined);

  const shouldCallAi = body.askAi === true || /@star\b/i.test(body.content);
  let aiMessage = null;

  if (shouldCallAi) {
    // Only feed recent group messages & group expenses — NEVER leak private health/wallet/hidden calendar data!
    const [recentMsgs, groupExpenses] = await Promise.all([
      socialRepository.listRecentConversationMessages(conversationId, 15),
      socialRepository.listGroupExpenses(conversationId, 20),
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

    aiMessage = await socialRepository.createMessage({
      conversationId,
      senderId: null,
      senderType: "AI",
      content: replyText,
    });

    await broadcastSupabaseEvent(`conversation:${conversationId}`, "new_message", {
      message: aiMessage,
    });
  }

  return { message: userMessage, aiMessage };
});
