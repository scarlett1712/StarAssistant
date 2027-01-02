/** Maximum integer digits for VND amounts (up to 999.999.999.999.999, safely within Number.MAX_SAFE_INTEGER). */
export const MAX_CURRENCY_DIGITS = 15;

export interface CurrencyFormatOptions {
  allowNegative?: boolean;
  maxDigits?: number;
}

/** Extract normalized digits (and optional leading minus sign) from any raw input string. */
export function normalizeCurrencyDigits(raw: string, options: CurrencyFormatOptions = {}): string {
  const { allowNegative = false, maxDigits = MAX_CURRENCY_DIGITS } = options;
  const trimmed = raw.trim();
  const isNegative = allowNegative && trimmed.startsWith("-");
  const onlyDigits = trimmed.replace(/\D/g, "");
  if (!onlyDigits) return isNegative ? "-" : "";

  // Strip leading zeros while keeping a single "0" when the user explicitly entered zero.
  const stripped = onlyDigits.replace(/^0+/, "") || "0";
  const capped = stripped.slice(0, maxDigits);
  if (capped === "0") return "0";
  return isNegative ? `-${capped}` : capped;
}

/** Format a normalized or raw numeric string with Vietnamese dot thousands separators (e.g. "1250000" -> "1.250.000"). */
export function formatCurrencyDigits(raw: string, options: CurrencyFormatOptions = {}): string {
  const normalized = normalizeCurrencyDigits(raw, options);
  if (!normalized || normalized === "-") return normalized;
  const isNegative = normalized.startsWith("-");
  const digits = isNegative ? normalized.slice(1) : normalized;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return isNegative ? `-${grouped}` : grouped;
}

/** Map a count of digits (and optional minus sign) from the left to the corresponding caret index in a formatted string. */
export function caretForCurrencyTokens(formatted: string, tokensBeforeCaret: number): number {
  if (tokensBeforeCaret <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    const ch = formatted[i];
    if ((ch >= "0" && ch <= "9") || (i === 0 && ch === "-")) {
      seen++;
      if (seen === tokensBeforeCaret) return i + 1;
    }
  }
  return formatted.length;
}

function countTokensBefore(str: string, caret: number, allowNegative: boolean): number {
  const slice = str.slice(0, Math.max(0, caret));
  let count = 0;
  for (let i = 0; i < slice.length; i++) {
    const ch = slice[i];
    if ((ch >= "0" && ch <= "9") || (allowNegative && i === 0 && ch === "-")) count++;
  }
  return count;
}

export interface CurrencyEditResult {
  /** Normalized numeric value without thousands separators (e.g. "50000" or "-50000" or ""). */
  digits: string;
  /** Display string with dot thousands separators (e.g. "50.000"). */
  formatted: string;
  /** Caret offset within `formatted` that keeps the cursor anchored to the same digit. */
  caret: number;
}

/**
 * Compute the next value, formatted string and caret position after a user edit on a formatted currency input.
 * Handles Backspace/Delete across dot thousands separators so the cursor never gets stuck on a separator.
 */
export function applyCurrencyEdit(
  prevFormatted: string,
  nextRaw: string,
  rawCaret: number,
  inputType?: string,
  options: CurrencyFormatOptions = {},
): CurrencyEditResult {
  const allowNegative = options.allowNegative ?? false;
  const maxDigits = options.maxDigits ?? MAX_CURRENCY_DIGITS;

  let workingRaw = nextRaw;
  let workingCaret = rawCaret;

  const prevTokens = prevFormatted.replace(allowNegative ? /[^0-9-]/g : /\D/g, "");
  const nextTokens = nextRaw.replace(allowNegative ? /[^0-9-]/g : /\D/g, "");

  // User pressed Backspace or Delete directly on a "." thousands separator: remove the adjacent digit too.
  if (prevTokens === nextTokens && nextRaw.length === prevFormatted.length - 1) {
    if (inputType === "deleteContentBackward" && rawCaret > 0) {
      workingRaw = nextRaw.slice(0, rawCaret - 1) + nextRaw.slice(rawCaret);
      workingCaret = rawCaret - 1;
    } else if (inputType === "deleteContentForward" && rawCaret < nextRaw.length) {
      workingRaw = nextRaw.slice(0, rawCaret) + nextRaw.slice(rawCaret + 1);
      workingCaret = rawCaret;
    }
  }

  // Count how many significant tokens (digits + optional leading '-') preceded the caret, adjusting for stripped leading zeros.
  const rawPrefix = workingRaw.slice(0, Math.max(0, workingCaret));
  const hasLeadingMinus = allowNegative && workingRaw.trim().startsWith("-");
  const allDigitsRaw = workingRaw.replace(/\D/g, "");
  const leadingZerosRemoved =
    allDigitsRaw.length > 1 ? allDigitsRaw.length - (allDigitsRaw.replace(/^0+/, "") || "0").length : 0;

  let tokensBefore = countTokensBefore(rawPrefix, rawPrefix.length, allowNegative);
  const digitsBefore = rawPrefix.replace(/\D/g, "").length;
  if (leadingZerosRemoved > 0 && digitsBefore > 0) {
    const adjustedDigitsBefore = Math.max(allDigitsRaw.replace(/^0+/, "") === "" ? 1 : 0, digitsBefore - leadingZerosRemoved);
    tokensBefore = adjustedDigitsBefore + (hasLeadingMinus && rawPrefix.includes("-") ? 1 : 0);
  }

  const digits = normalizeCurrencyDigits(workingRaw, { allowNegative, maxDigits });
  const formatted = formatCurrencyDigits(digits, { allowNegative, maxDigits });
  const maxTokens = digits.replace(/\./g, "").length;
  const caret = caretForCurrencyTokens(formatted, Math.min(tokensBefore, maxTokens));

  return { digits, formatted, caret };
}
