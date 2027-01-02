import { postChatCompletion } from "@/shared/infrastructure/llmGateway";
import { conversationRepository } from "../infrastructure/conversationRepository";
import { groupExpenseRepository } from "../infrastructure/groupExpenseRepository";

const GEMINI_MODELS = ["gemini-2.5-flash-lite", "gemini-2.5-flash"];
const TRANSCRIPT_MESSAGES = 15;
const SUMMARIZED_EXPENSES = 20;

const BUSY_REPLY = "Bé Sao đang bận chút xíu, mọi người hỏi lại sau nha! ✨";
const SYSTEM_PROMPT =
  "Bạn là Star AI (Bé Sao) trong phòng chat nhóm bạn bè. Giúp mọi người lên kế hoạch đi chơi, dự trù ngân sách và chia tiền ngắn gọn, vui vẻ bằng tiếng Việt. TUYỆT ĐỐI không tiết lộ dữ liệu cá nhân/ví riêng/sức khỏe của bất kỳ thành viên nào.";

type RecentMessage = Awaited<ReturnType<typeof conversationRepository.listRecentConversationMessages>>[number];
type GroupExpense = Awaited<ReturnType<typeof groupExpenseRepository.listGroupExpenses>>[number];

/**
 * The assistant's answer to the newest message of a group chat, or a "busy" reply when the model is unavailable.
 * The model only sees this conversation's messages and shared expenses. Never add private health, wallet or hidden
 * calendar data here: every member can read the answer.
 */
export async function generateGroupChatReply(conversationId: string): Promise<string> {
  const [newestFirst, expenses] = await Promise.all([
    conversationRepository.listRecentConversationMessages(conversationId, TRANSCRIPT_MESSAGES),
    groupExpenseRepository.listGroupExpenses(conversationId, SUMMARIZED_EXPENSES),
  ]);

  try {
    const response = await postChatCompletion({
      geminiModels: GEMINI_MODELS,
      payload: {
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: buildUserPrompt(newestFirst.reverse(), expenses) },
        ],
        temperature: 0.6,
        max_tokens: 700,
      },
      logLabel: "group chat @Star",
    });
    if (!response.ok) return BUSY_REPLY;
    const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    return data.choices?.[0]?.message?.content?.trim() || BUSY_REPLY;
  } catch {
    return BUSY_REPLY;
  }
}

function buildUserPrompt(messages: RecentMessage[], expenses: GroupExpense[]): string {
  const transcript = messages.map(describeMessage).join("\n");
  const expenseSummary = expenses.length > 0 ? expenses.map(describeExpense).join("\n") : "Chưa có khoản chi chung nào.";
  return `Chi tiêu chung của nhóm:\n${expenseSummary}\n\nTin nhắn gần đây:\n${transcript}\n\nHãy trả lời câu hỏi mới nhất ngắn gọn, dễ thương.`;
}

function describeMessage(message: RecentMessage): string {
  const author = message.senderType === "AI" ? "Star AI" : message.sender?.name || "Thành viên";
  return `${author}: ${message.content}`;
}

function describeExpense(expense: GroupExpense): string {
  const amount = Math.round(expense.amount).toLocaleString("vi-VN");
  return `- ${expense.title}: ${amount}đ (trả bởi ${expense.paidBy.name || "Thành viên"})`;
}
