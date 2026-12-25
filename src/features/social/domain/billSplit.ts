export interface ExpenseShareInput {
  userId: string;
  shareAmount: number;
  settled?: boolean;
}

export interface GroupExpenseLike {
  paidByUserId: string;
  amount: number;
  shares: ExpenseShareInput[];
}

export interface SettlementTransfer {
  fromUserId: string;
  toUserId: string;
  amount: number;
}

/** Split a total amount evenly in whole VND across memberIds, distributing remainder to the first members. */
export function splitEqual(totalAmount: number, memberIds: string[]): { userId: string; shareAmount: number }[] {
  const n = memberIds.length;
  if (n === 0) return [];
  const roundedTotal = Math.round(totalAmount);
  const base = Math.floor(roundedTotal / n);
  const remainder = roundedTotal - base * n;
  return memberIds.map((userId, idx) => ({
    userId,
    shareAmount: base + (idx < remainder ? 1 : 0),
  }));
}

/**
 * Compute minimal transfers so all unsettled group expenses balance to zero.
 * Positive net balance = creditor (should receive); negative = debtor (should pay).
 */
export function calculateSettlements(expenses: readonly GroupExpenseLike[]): SettlementTransfer[] {
  const net = new Map<string, number>();

  for (const exp of expenses) {
    for (const share of exp.shares) {
      if (share.settled || share.userId === exp.paidByUserId) continue;
      const amt = Math.round(share.shareAmount);
      if (amt <= 0) continue;
      net.set(exp.paidByUserId, (net.get(exp.paidByUserId) ?? 0) + amt);
      net.set(share.userId, (net.get(share.userId) ?? 0) - amt);
    }
  }

  const creditors: { userId: string; amount: number }[] = [];
  const debtors: { userId: string; amount: number }[] = [];
  for (const [userId, balance] of net) {
    if (balance > 0) creditors.push({ userId, amount: balance });
    else if (balance < 0) debtors.push({ userId, amount: -balance });
  }

  creditors.sort((a, b) => b.amount - a.amount);
  debtors.sort((a, b) => b.amount - a.amount);

  const transfers: SettlementTransfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].amount, creditors[j].amount);
    if (pay > 0) {
      transfers.push({
        fromUserId: debtors[i].userId,
        toUserId: creditors[j].userId,
        amount: pay,
      });
    }
    debtors[i].amount -= pay;
    creditors[j].amount -= pay;
    if (debtors[i].amount === 0) i++;
    if (creditors[j].amount === 0) j++;
  }

  return transfers;
}
