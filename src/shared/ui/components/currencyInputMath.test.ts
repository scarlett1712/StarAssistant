import { describe, expect, it } from "vitest";
import {
  MAX_CURRENCY_DIGITS,
  applyCurrencyEdit,
  formatCurrencyDigits,
  normalizeCurrencyDigits,
} from "./currencyInputMath";

describe("currencyInputMath", () => {
  it("normalizes digits, strips leading zeros and caps at MAX_CURRENCY_DIGITS", () => {
    expect(normalizeCurrencyDigits("")).toBe("");
    expect(normalizeCurrencyDigits("000")).toBe("0");
    expect(normalizeCurrencyDigits("0050.000")).toBe("50000");
    expect(normalizeCurrencyDigits("1".repeat(20))).toHaveLength(MAX_CURRENCY_DIGITS);
    expect(normalizeCurrencyDigits("-25.000", { allowNegative: true })).toBe("-25000");
    expect(normalizeCurrencyDigits("-25.000", { allowNegative: false })).toBe("25000");
  });

  it("formats digits with Vietnamese dot thousands separators", () => {
    expect(formatCurrencyDigits("50000")).toBe("50.000");
    expect(formatCurrencyDigits("1250000")).toBe("1.250.000");
    expect(formatCurrencyDigits("-1250000", { allowNegative: true })).toBe("-1.250.000");
  });

  it("preserves caret position when typing rapidly at the end or middle", () => {
    // Typing "0" at the end of "5.000" -> raw "5.0000" (caret 6) -> formatted "50.000" (caret 6)
    const endEdit = applyCurrencyEdit("5.000", "5.0000", 6, "insertText");
    expect(endEdit).toEqual({ digits: "50000", formatted: "50.000", caret: 6 });

    // Inserting "9" after "1" in "12.345" -> raw "192.345" (caret 2) -> formatted "192.345" (caret 2)
    const midEdit = applyCurrencyEdit("12.345", "192.345", 2, "insertText");
    expect(midEdit).toEqual({ digits: "192345", formatted: "192.345", caret: 2 });

    // Inserting "9" after "1" in "123.456" -> raw "1923.456" (caret 2, 2 digits before caret) -> "1.923.456" (caret 3, after "1.9")
    const shiftSeparator = applyCurrencyEdit("123.456", "1923.456", 2, "insertText");
    expect(shiftSeparator).toEqual({ digits: "1923456", formatted: "1.923.456", caret: 3 });
  });

  it("deletes the preceding digit when pressing Backspace across a dot separator", () => {
    // "12.345" with cursor after "." -> Backspace produces raw "12345" with caret at 2
    const bsEdit = applyCurrencyEdit("12.345", "12345", 2, "deleteContentBackward");
    expect(bsEdit).toEqual({ digits: "1345", formatted: "1.345", caret: 1 });
  });

  it("deletes the following digit when pressing Delete across a dot separator", () => {
    // "12.345" with cursor before "." -> Delete produces raw "12345" with caret at 2
    const delEdit = applyCurrencyEdit("12.345", "12345", 2, "deleteContentForward");
    expect(delEdit).toEqual({ digits: "1245", formatted: "1.245", caret: 3 });
  });
});
