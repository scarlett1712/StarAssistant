import { postChatCompletion } from "@/shared/infrastructure/llmGateway";
import type { MonthlyBriefStats } from "../domain/monthlyBriefStats";

const GEMINI_MODELS = ["gemini-2.5-flash-lite", "gemini-2.5-flash"];

/** A plain summary of the numbers, used when no AI text is available. */
export function buildFallbackNarrative(stats: MonthlyBriefStats): string {
  const fmt = (n: number) => `${Math.round(n).toLocaleString("vi-VN")}đ`;
  const parts = [
    `Tổng kết tháng ${stats.month}/${stats.year} cùng Bé Sao nè! ✨`,
    `📸 Locket: ${stats.locket.photoCount} ảnh, ${stats.locket.journalDays} ngày viết nhật ký${
      stats.locket.topMood ? ` (tâm trạng chính: ${stats.locket.topMood})` : ""
    }.`,
    `🍽️ Sức khỏe: ${stats.health.mealsCount} bữa ăn (~${stats.health.avgCaloriesPerActiveDay} kcal/ngày có ghi)${
      stats.health.topMealName ? `, món quen thuộc: ${stats.health.topMealName}` : ""
    }; uống ~${stats.health.avgWaterMlPerActiveDay} ml nước/ngày.`,
    `📅 Lịch & Việc: ${stats.schedule.eventsCount} sự kiện, hoàn thành ${stats.schedule.tasksCompleted}/${stats.schedule.tasksTotal} nhiệm vụ (${stats.schedule.completionRate}%).`,
    `💰 Tài chính: Thu ${fmt(stats.finance.income)}, Chi ${fmt(stats.finance.expense)}, Còn lại ${fmt(stats.finance.net)} (tiết kiệm ${stats.finance.savingsRate}%).${
      stats.finance.overspentCategories.length > 0
        ? ` Lưu ý danh mục vượt dự định: ${stats.finance.overspentCategories.join(", ")}.`
        : ""
    }`,
  ];
  return parts.join("\n");
}

/** Ask the model for a friendly summary, falling back to the plain one on any failure. */
export async function generateNarrative(stats: MonthlyBriefStats): Promise<string> {
  try {
    const res = await postChatCompletion({
      geminiModels: GEMINI_MODELS,
      payload: {
        messages: [
          {
            role: "system",
            content:
              "Bạn là Bé Sao (Star AI) đáng yêu, ấm áp. Hãy viết bản tổng kết tháng ngắn gọn (5-7 câu tiếng Việt), ngọt ngào, khích lệ người dùng dựa đúng số liệu JSON được cung cấp. Không bịa số liệu.",
          },
          { role: "user", content: JSON.stringify(stats) },
        ],
        temperature: 0.5,
        max_tokens: 800,
      },
      logLabel: "monthly brief narrative",
    });
    if (!res.ok) return buildFallbackNarrative(stats);
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = data.choices?.[0]?.message?.content?.trim();
    return text || buildFallbackNarrative(stats);
  } catch {
    return buildFallbackNarrative(stats);
  }
}
