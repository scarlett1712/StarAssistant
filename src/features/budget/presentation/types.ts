import type { AccountResponse, CategoryResponse } from "@/shared/client/apiTypes";

export type Account = AccountResponse;

export type Category = CategoryResponse;

export type Goal = {
  id: string;
  categoryId: string;
  amount: number;
  year: number;
  month: number;
};

export type Transaction = {
  id: string;
  amount: number;
  type: "INCOME" | "EXPENSE" | "TRANSFER";
  categoryId: string | null;
  fromAccountId: string | null;
  toAccountId: string | null;
  note: string | null;
  occurredAt: string;
  category?: Category | null;
  fromAccount?: Account | null;
  toAccount?: Account | null;
  _count?: { diaryPhotos?: number };
};

export type TransactionType = Transaction["type"];
