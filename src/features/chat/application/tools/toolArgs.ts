import type { ZodError } from "zod";
import { isWithin } from "@/shared/domain/limits";
import { getApiTranslator, type ApiMessageKey } from "@/shared/i18n/apiTranslator";

/** Tool arguments from the LLM are arbitrary JSON. Each handler validates its own fields. */
export type ToolArgs = Record<string, unknown>;

export interface ToolContext {
  args: ToolArgs;
  userId: string;
  sessionId: string;
}

export type ToolHandlers = Record<string, (context: ToolContext) => Promise<unknown>>;

/** A non-empty string, or undefined for anything else. */
export const str = (value: unknown) => (typeof value === "string" && value ? value : undefined);

/** Return a finite number inside the range, or treat the value as omitted. Rejects 1e9 kg and similar nonsense. */
export const inRange = (value: unknown, range: { min: number; max: number }) => {
  const n = Number(value);
  return isWithin(n, range) ? n : undefined;
};

/** Constrain an integer to the accepted range, using fallback for invalid input. */
export const clampInt = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) && n >= min ? Math.min(n, max) : fallback;
};

/** Return a valid date or the fallback date. */
export const dateOr = (value: unknown, fallback: Date) => {
  const date = value ? new Date(String(value)) : null;
  return date && !Number.isNaN(date.getTime()) ? date : fallback;
};

export const daysAgo = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date;
};

/** Translate schema validation codes into error messages for the LLM when available. */
export const invalidArgs = (error: ZodError) => {
  const t = getApiTranslator();
  const message = error.issues[0]?.message ?? "";
  return { error: t.has(message as ApiMessageKey) ? t(message as ApiMessageKey, undefined as never) : message || "Tham số không hợp lệ" };
};
