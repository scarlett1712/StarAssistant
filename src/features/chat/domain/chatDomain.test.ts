import { describe, expect, it } from "vitest";
import { buildGuestReply } from "./guestReply";
import { buildDynamicSystemPrompt, SYSTEM_PROMPT } from "./systemPrompt";

describe("buildGuestReply", () => {
  it("answers password questions", () => {
    expect(buildGuestReply("tôi quên mật khẩu")).toContain("Quên mật khẩu");
  });

  it("falls back to the guest-mode message", () => {
    expect(buildGuestReply("xin chào")).toContain("chế độ khách");
  });
});

describe("buildDynamicSystemPrompt", () => {
  it("summarises today's data after the static prompt", () => {
    const prompt = buildDynamicSystemPrompt(
      {
        userName: "An",
        profile: { gender: "MALE", weightKg: 60, heightCm: 170, dailyCalories: 2200 },
        todayMeals: [{ mealName: "Phở", calories: 450 }, { mealName: "Cơm", calories: null }],
        todayWater: [{ amountMl: 250 }, { amountMl: 300 }],
        pendingTasks: [{ title: "Học bài" }],
        accounts: [{ balance: 1000 }, { balance: 500 }],
      },
      new Date("2026-01-01T00:00:00Z"),
    );

    expect(prompt.startsWith(SYSTEM_PROMPT)).toBe(true);
    expect(prompt).toContain("Đã nạp 450 kcal (Gồm: Phở 450kcal, Cơm nullkcal) / Mục tiêu: 2200 kcal.");
    expect(prompt).toContain("Lượng nước uống hôm nay: 550 ml.");
    expect(prompt).toContain("Nhiệm vụ cần làm (1 việc, đây là những việc gấp nhất): Học bài.");
    expect(prompt).toContain("UTC: 2026-01-01T00:00:00.000Z");
  });

  const empty = { userName: null, profile: null, todayMeals: [], todayWater: [], accounts: [] };

  it("reports the real number of pending tasks, not just how many were listed", () => {
    const prompt = buildDynamicSystemPrompt({
      ...empty,
      pendingTasks: [{ title: "A" }, { title: "B" }],
      pendingTaskCount: 20,
    });

    expect(prompt).toContain("Nhiệm vụ cần làm (20 việc");
    expect(prompt).toContain("A, B (và 18 việc nữa");
    // It must not claim the two it lists are all there is.
    expect(prompt).not.toContain("(2 việc");
  });

  it("does not mention extra tasks when everything is listed", () => {
    const prompt = buildDynamicSystemPrompt({ ...empty, pendingTasks: [{ title: "A" }], pendingTaskCount: 1 });

    expect(prompt).not.toContain("việc nữa");
  });

  it("does not hard-code a year, which would be wrong from the next January", () => {
    const prompt = buildDynamicSystemPrompt({ ...empty, pendingTasks: [] }, new Date("2031-06-15T00:00:00Z"));

    expect(prompt).not.toContain("Hôm nay là năm 2026");
    expect(prompt).toContain("2031-06-15");
  });

  it("tells the model which update and delete tools it has and to look up IDs first", () => {
    const prompt = buildDynamicSystemPrompt({ ...empty, pendingTasks: [] });

    expect(prompt).toContain("update_task");
    expect(prompt).toContain("delete_transaction");
    expect(prompt).toContain("lấy đúng ID trước khi sửa hoặc xóa");
  });

  it("uses placeholders for a user without data", () => {
    const prompt = buildDynamicSystemPrompt({
      userName: null, profile: null, todayMeals: [], todayWater: [], pendingTasks: [], accounts: [],
    });
    expect(prompt).toContain("(Chưa ghi nhận món nào) / Mục tiêu: 2000 kcal.");
    expect(prompt).toContain("Đã xong hết việc!");
  });
});
