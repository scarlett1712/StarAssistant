import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/shared/infrastructure/llmGateway", () => ({ postChatCompletion: vi.fn() }));
vi.mock("../infrastructure/monthlyBriefRepository", () => ({
  monthlyBriefRepository: { findBrief: vi.fn(async () => null), upsertBrief: vi.fn(), loadMonthData: vi.fn() },
}));

import { postChatCompletion } from "@/shared/infrastructure/llmGateway";
import { monthlyBriefRepository } from "../infrastructure/monthlyBriefRepository";
import { getMonthlyBrief, regenerateMonthlyBrief } from "./monthlyBriefUseCases";

const noon = (day: number) => new Date(Date.UTC(2026, 11, day, 5));
const activity = {
  photos: [1, 2, 3, 4, 5].map((n) => ({ id: `p${n}` })),
  diaryEntries: [{ mood: "vui", content: "a" }, { mood: "vui", content: " " }, { mood: "buồn", content: "b" }],
  meals: [{ mealName: "Phở", calories: 500, eatenAt: noon(1) }, { mealName: "Phở ", calories: 300, eatenAt: noon(1) }, { mealName: "Cơm", calories: 600, eatenAt: noon(2) }],
  waterLogs: [{ amountMl: 1500, loggedAt: noon(1) }],
  events: 3,
  tasks: [{ completed: true }, { completed: false }, { completed: false }],
  categories: [{ id: "food", name: "Ăn uống", type: "EXPENSE" }],
  goals: [{ categoryId: "food", amount: 1000 }],
  transactions: [{ type: "INCOME", amount: 10_000, categoryId: null }, { type: "EXPENSE", amount: 2500, categoryId: "food" }],
};

describe("monthly brief", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(monthlyBriefRepository.loadMonthData).mockResolvedValue(activity as never);
    vi.mocked(monthlyBriefRepository.upsertBrief).mockImplementation(
      (async (_user: string, year: number, month: number, _stats: unknown, narrative: string) => ({ year, month, narrative })) as never,
    );
  });

  it("tính số liệu của tháng và dùng bản tóm tắt thường ở lần xem đầu", async () => {
    const { stats, narrative } = await getMonthlyBrief("me", 2026, 12);
    expect(stats.locket).toEqual({ photoCount: 5, journalDays: 2, topMood: "vui", highlightPhotoIds: ["p1", "p2", "p3", "p4"] });
    expect(stats.health).toMatchObject({ mealsCount: 3, avgCaloriesPerActiveDay: 700, topMealName: "Phở", avgWaterMlPerActiveDay: 1500 });
    expect(stats.schedule).toEqual({ eventsCount: 3, tasksTotal: 3, tasksCompleted: 1, completionRate: 33 });
    expect(stats.finance).toMatchObject({ net: 7500, savingsRate: 75, overspentCategories: ["Ăn uống"] });
    expect(narrative).toContain("Tổng kết tháng 12/2026");
    expect(postChatCompletion).not.toHaveBeenCalled();
  });

  it("trả bản đã lưu mà không tính lại", async () => {
    vi.mocked(monthlyBriefRepository.findBrief).mockResolvedValueOnce({ year: 2026, month: 12, statsJson: {}, narrative: "Đã lưu" } as never);
    expect((await getMonthlyBrief("me", 2026, 12)).narrative).toBe("Đã lưu");
    expect(monthlyBriefRepository.loadMonthData).not.toHaveBeenCalled();
  });

  it("tạo lại bằng AI, và dùng bản thường khi AI lỗi", async () => {
    vi.mocked(postChatCompletion).mockResolvedValueOnce(Response.json({ choices: [{ message: { content: " Tháng tuyệt vời " } }] }));
    expect((await regenerateMonthlyBrief("me", 2026, 12)).narrative).toBe("Tháng tuyệt vời");
    vi.mocked(postChatCompletion).mockRejectedValueOnce(new Error("down"));
    expect((await regenerateMonthlyBrief("me", 2026, 12)).narrative).toContain("Tổng kết tháng 12/2026");
  });
});
