import { addMonths } from "date-fns";
import {
  createTransaction,
  deleteTransaction,
  findOrCreateAccountByName,
  findOrCreateCategoryByName,
  updateTransaction,
} from "@/features/budget/application/budgetUseCases";
import { TRANSACTION_TYPES, type TransactionKind } from "@/features/budget/domain/balance";
import { MAX_MONEY_VND } from "@/shared/domain/limits";
import { chatRepository } from "../../infrastructure/chatRepository";
import { clampInt, dateOr, str, type ToolArgs, type ToolHandlers } from "./toolArgs";

const MAX_TRANSACTIONS = 200;
const DEFAULT_TRANSACTIONS = 50;

/** Accounts, categories and transactions. */
export const financeTools = {
  async get_budget_status({ userId }) {
    const { accounts, categories } = await chatRepository.budgetStatus(userId);
    return { success: true, accounts, categories };
  },
  async get_transaction_history({ args, userId }) {
    const now = new Date();
    const windowStart = dateOr(args.startDate, addMonths(now, -1));
    const windowEnd = dateOr(args.endDate, now);
    const transactions = await chatRepository.transactionHistory(userId, {
      start: windowStart,
      end: windowEnd,
      type: isTransactionKind(args.type) ? args.type : undefined,
      take: clampInt(args.limit, 1, MAX_TRANSACTIONS, DEFAULT_TRANSACTIONS),
    });
    return {
      success: true,
      startDate: windowStart.toISOString(),
      endDate: windowEnd.toISOString(),
      count: transactions.length,
      transactions,
    };
  },
  async log_transaction({ args, userId, sessionId }) {
    const parsed = parseAmountAndType(args);
    if ("error" in parsed) return parsed;
    const { amount, type } = parsed;

    const transaction = await createTransaction(userId, {
      amount,
      type,
      ...(await resolveReferences(userId, type, args)),
      note: str(args.note),
    });
    await chatRepository.logAction(sessionId, "LOG_TRANSACTION", transaction);

    const signedAmount = `${type === "EXPENSE" ? "-" : ""}${amount.toLocaleString("vi-VN")}đ`;
    const categoryLabel = str(args.categoryName) || "chuyển khoản";
    const accountLabel = str(args.fromAccountName) || "hệ thống";
    return {
      success: true,
      transactionId: transaction.id,
      message: `Đã ghi nhận giao dịch: ${signedAmount} cho mục ${categoryLabel} từ tài khoản ${accountLabel} rồi nha! 🥰`,
    };
  },
  async update_transaction({ args, userId, sessionId }) {
    const id = str(args.id);
    if (!id) return { error: "Thiếu ID giao dịch" };
    const parsed = parseAmountAndType(args);
    if ("error" in parsed) return parsed;
    const { amount, type } = parsed;

    const updated = await updateTransaction(
      userId,
      {
        id,
        amount,
        type,
        ...(await resolveReferences(userId, type, args)),
        note: str(args.note),
      },
      { preserveOmitted: true },
    );
    await chatRepository.logAction(sessionId, "UPDATE_TRANSACTION", updated);
    return { success: true, transaction: updated, message: "Đã cập nhật giao dịch và tính lại số dư ví rồi nha! 💰" };
  },
  async delete_transaction({ args, userId, sessionId }) {
    const id = str(args.id);
    if (!id) return { error: "Thiếu ID giao dịch" };
    await deleteTransaction(userId, id);
    await chatRepository.logAction(sessionId, "DELETE_TRANSACTION", { id });
    return { success: true, id, message: "Đã xóa giao dịch và hoàn lại số dư ví rồi nha! 🗑️" };
  },
} satisfies ToolHandlers;

const isTransactionKind = (value: unknown): value is TransactionKind =>
  TRANSACTION_TYPES.includes(value as TransactionKind);

/** Require a whole, plausible amount and a known type, as the transaction API does. */
function parseAmountAndType(args: ToolArgs): { amount: number; type: TransactionKind } | { error: string } {
  const amount = Number(args.amount);
  // isNaN alone would let Infinity through.
  if (!args.amount || !Number.isSafeInteger(amount) || amount <= 0 || amount > MAX_MONEY_VND) {
    return { error: "Số tiền không hợp lệ (cần là số nguyên đồng, lớn hơn 0)" };
  }
  if (!isTransactionKind(args.type)) return { error: "Phân loại không hợp lệ" };
  return { amount, type: args.type };
}

/**
 * Turn the account and category names given by the LLM into IDs, creating the ones that do not exist yet.
 * Names that make no sense for the transaction type are ignored, so they never create a stray account or category.
 */
async function resolveReferences(userId: string, type: TransactionKind, args: ToolArgs) {
  const fromAccountName = type !== "INCOME" ? str(args.fromAccountName) : undefined;
  const toAccountName = type !== "EXPENSE" ? str(args.toAccountName) : undefined;
  const categoryName = str(args.categoryName);

  // One at a time: a transfer may name the same new account twice, which must not be created twice.
  // Leave omitted names as undefined so update_transaction preserves existing links from the database.
  const fromAccount = fromAccountName ? await findOrCreateAccountByName(userId, fromAccountName) : undefined;
  const toAccount = toAccountName ? await findOrCreateAccountByName(userId, toAccountName) : undefined;
  const category =
    type !== "TRANSFER" && categoryName ? await findOrCreateCategoryByName(userId, categoryName, type) : undefined;
  return { categoryId: category?.id, fromAccountId: fromAccount?.id, toAccountId: toAccount?.id };
}
