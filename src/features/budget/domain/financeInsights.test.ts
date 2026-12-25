import { describe, expect, it } from "vitest";
import { buildFinanceInsights } from "./financeInsights";

describe("buildFinanceInsights", () => {
  it("flags overspent categories, burn rate, and mom spikes", () => {
    const report = buildFinanceInsights({
      year: 2026,
      month: 12,
      now: new Date(2026, 11, 15),
      categories: [
        { id: "food", name: "Ăn uống", color: "#f00", type: "EXPENSE" },
        { id: "fun", name: "Giải trí", color: "#00f", type: "EXPENSE" },
      ],
      goals: [{ categoryId: "food", amount: 1000000 }],
      transactions: [
        { type: "INCOME", amount: 2000000, categoryId: null, occurredAt: "2026-12-01T00:00:00Z" },
        { type: "EXPENSE", amount: 1200000, categoryId: "food", occurredAt: "2026-12-10T00:00:00Z" },
        { type: "EXPENSE", amount: 300000, categoryId: "fun", occurredAt: "2026-12-12T00:00:00Z" },
      ],
      previousTransactions: [
        { type: "EXPENSE", amount: 100000, categoryId: "fun", occurredAt: "2026-11-12T00:00:00Z" },
      ],
    });

    expect(report.alerts.map((a) => [a.categoryId, a.status])).toEqual([
      ["food", "over"],
      ["fun", "spike"],
    ]);
    expect(report.burnRatePerDay).toBe(100000);
    expect(report.projectedMonthExpense).toBe(3100000);
    expect(report.suggestions.some((s) => s.id === "burn-rate-warning")).toBe(true);
  });
});
