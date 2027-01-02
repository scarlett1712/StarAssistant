/** Helpers for keyboard-friendly dd/mm/yyyy date inputs backed by yyyy-MM-dd ISO date strings. */

const pad2 = (n: number) => String(n).padStart(2, "0");

export function daysInCalendarMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function isValidCalendarYmd(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < 1900 || year > 2100) return false;
  if (month < 1 || month > 12) return false;
  return day >= 1 && day <= daysInCalendarMonth(year, month);
}

/** Convert "yyyy-MM-dd" -> "dd/mm/yyyy" for display. Returns "" for empty or malformed values. */
export function isoToDisplayDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return "";
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/**
 * Parse a complete or slash-separated dd/mm/yyyy string (e.g. "02/01/2027" or "2/1/2027") into "yyyy-MM-dd".
 * Returns null if incomplete or not a real calendar date.
 */
export function parseDisplayDateToIso(display: string): string | null {
  const trimmed = display.trim();
  const slashMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  let day: number;
  let month: number;
  let year: number;

  if (slashMatch) {
    day = Number(slashMatch[1]);
    month = Number(slashMatch[2]);
    year = Number(slashMatch[3]);
  } else {
    const compactMatch = /^(\d{2})(\d{2})(\d{4})$/.exec(trimmed);
    if (!compactMatch) return null;
    day = Number(compactMatch[1]);
    month = Number(compactMatch[2]);
    year = Number(compactMatch[3]);
  }

  if (!isValidCalendarYmd(year, month, day)) return null;
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/** Format up to 8 digits as dd/mm/yyyy mask ("02" -> "02", "0201" -> "02/01", "02012027" -> "02/01/2027"). */
export function maskDateDigits(digitsOnly: string): string {
  const d = digitsOnly.replace(/\D/g, "").slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

export function caretForDateDigits(masked: string, digitsBeforeCaret: number): number {
  if (digitsBeforeCaret <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < masked.length; i++) {
    if (masked[i] >= "0" && masked[i] <= "9") {
      seen++;
      if (seen === digitsBeforeCaret) return i + 1;
    }
  }
  return masked.length;
}

export interface DateMaskEditResult {
  display: string;
  caret: number;
  /** Non-null when `display` represents a complete, valid calendar date ("yyyy-MM-dd"). */
  iso: string | null;
}

/**
 * Apply a keyboard edit to a dd/mm/yyyy text input:
 * - Auto-inserts "/" as digits are typed
 * - Allows natural single-digit day/month when the user types "/" manually (e.g. "2/" -> "02/")
 * - Handles Backspace/Delete over "/" so the cursor never gets stuck
 */
export function applyDateMaskEdit(
  prevDisplay: string,
  nextRaw: string,
  rawCaret: number,
  inputType?: string,
): DateMaskEditResult {
  // Handle single-digit day or month followed by an explicit "/" (e.g. "2/" -> "02/", "02/1/" -> "02/01/")
  if (/^\d\/$/.test(nextRaw)) {
    const display = `0${nextRaw[0]}/`;
    return { display, caret: display.length, iso: null };
  }
  const singleMonthMatch = /^(\d{2})\/(\d)\/$/.exec(nextRaw);
  if (singleMonthMatch) {
    const display = `${singleMonthMatch[1]}/0${singleMonthMatch[2]}/`;
    return { display, caret: display.length, iso: null };
  }

  let workingRaw = nextRaw;
  let workingCaret = rawCaret;

  const prevDigits = prevDisplay.replace(/\D/g, "");
  const nextDigits = nextRaw.replace(/\D/g, "");

  // Backspace/Delete over a "/" separator deletes the adjacent digit as well.
  if (prevDigits === nextDigits && nextRaw.length === prevDisplay.length - 1) {
    if (inputType === "deleteContentBackward" && rawCaret > 0) {
      workingRaw = nextRaw.slice(0, rawCaret - 1) + nextRaw.slice(rawCaret);
      workingCaret = rawCaret - 1;
    } else if (inputType === "deleteContentForward" && rawCaret < nextRaw.length) {
      workingRaw = nextRaw.slice(0, rawCaret) + nextRaw.slice(rawCaret + 1);
      workingCaret = rawCaret;
    }
  }

  const digitsBefore = workingRaw.slice(0, Math.max(0, workingCaret)).replace(/\D/g, "").length;
  const digits = workingRaw.replace(/\D/g, "").slice(0, 8);
  const display = maskDateDigits(digits);
  const caret = caretForDateDigits(display, Math.min(digitsBefore, digits.length));
  const iso = display.length === 10 ? parseDisplayDateToIso(display) : null;

  return { display, caret, iso };
}
