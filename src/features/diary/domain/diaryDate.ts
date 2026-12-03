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

export const IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type ImageMimeType = (typeof IMAGE_MIME_TYPES)[number];

/** First bytes of each allowed format. A data URL's declared type is only a claim, the bytes are the proof. */
function detectImageType(bytes: Uint8Array): ImageMimeType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  // WebP is a RIFF container: "RIFF" <size> "WEBP".
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

/**
 * Decode a base64 data URL such as "data:image/jpeg;base64,...." into bytes.
 * Returns null unless it is strictly valid base64 whose bytes really are a JPEG, PNG or WebP that matches the
 * declared type, so arbitrary text cannot be stored or served as an image.
 */
export function parseImageDataUrl(value: string): { contentType: ImageMimeType; bytes: Buffer } | null {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) return null;
  const [, declared, payload] = match;
  if (payload.length % 4 !== 0) return null;

  const bytes = Buffer.from(payload, "base64");
  if (bytes.length === 0) return null;
  const detected = detectImageType(bytes);
  if (detected !== declared) return null;
  return { contentType: detected, bytes };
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
