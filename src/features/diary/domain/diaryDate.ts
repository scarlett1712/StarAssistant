import { appDayKey } from "@/shared/domain/time";

/** Validate a YYYY-MM-DD day key, rejecting impossible dates such as 2026-13-45 or 2026-02-30. */
export function isValidDateKey(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (month < 1 || month > 12 || day < 1) return false;
  // Day 0 of the following month is the last day of this month.
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= daysInMonth;
}

/** Validate a YYYY-MM month key. */
export function isValidMonthKey(value: string): boolean {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) return false;
  const month = Number(match[2]);
  return month >= 1 && month <= 12;
}

/** Format a Date into a YYYY-MM-DD key using local calendar components. For browser code showing the user's own day. */
export function toLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Format a Date into a YYYY-MM key using local calendar components. */
export function toLocalMonthKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

/**
 * The app-time-zone (Vietnam) day containing an instant, as YYYY-MM-DD. For server code: the server runs in UTC,
 * so toLocalDateKey would report the previous day between 00:00 and 07:00 in Vietnam.
 */
export function toAppDateKey(date: Date): string {
  return appDayKey(date);
}

/** The app-time-zone (Vietnam) month containing an instant, as YYYY-MM. For server code. */
export function toAppMonthKey(date: Date): string {
  return appDayKey(date).slice(0, 7);
}

/**
 * Format a compact VND tag for photo badges (e.g. "-50k", "+1.2tr", "-250đ").
 * Keeps the badge short enough to sit cleanly in the top-right corner of a photo.
 */
export function formatShortCurrencyTag(amount: number, type: "INCOME" | "EXPENSE" | "TRANSFER"): string {
  const prefix = type === "INCOME" ? "+" : type === "EXPENSE" ? "-" : "";
  const abs = Math.abs(amount);
  if (abs >= 1_000_000) {
    const millions = abs / 1_000_000;
    const formatted = Number.isInteger(millions) ? String(millions) : millions.toFixed(1).replace(/\.0$/, "");
    return `${prefix}${formatted}tr`;
  }
  if (abs >= 1_000) {
    const thousands = Math.round(abs / 1_000);
    return `${prefix}${thousands}k`;
  }
  return `${prefix}${Math.round(abs)}đ`;
}
