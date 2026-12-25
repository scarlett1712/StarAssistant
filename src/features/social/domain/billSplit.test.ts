import { describe, expect, it } from "vitest";
import { calculateSettlements, splitEqual } from "./billSplit";

describe("billSplit", () => {
  it("splits evenly and distributes remainder VND to the first members", () => {
    expect(splitEqual(100000, ["a", "b", "c"])).toEqual([
      { userId: "a", shareAmount: 33334 },
      { userId: "b", shareAmount: 33333 },
      { userId: "c", shareAmount: 33333 },
    ]);
  });

  it("computes minimal settlement transfers ignoring settled shares", () => {
    const transfers = calculateSettlements([
      {
        paidByUserId: "a",
        amount: 300000,
        shares: [
          { userId: "a", shareAmount: 100000, settled: true },
          { userId: "b", shareAmount: 100000, settled: false },
          { userId: "c", shareAmount: 100000, settled: false },
        ],
      },
      {
        paidByUserId: "b",
        amount: 100000,
        shares: [
          { userId: "a", shareAmount: 50000, settled: false },
          { userId: "b", shareAmount: 50000, settled: true },
        ],
      },
    ]);

    expect(transfers).toEqual([
      { fromUserId: "c", toUserId: "a", amount: 100000 },
      { fromUserId: "b", toUserId: "a", amount: 50000 },
    ]);
  });
});
