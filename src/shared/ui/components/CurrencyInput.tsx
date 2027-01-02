"use client";

import { useLayoutEffect, useRef, type InputHTMLAttributes } from "react";
import { cn } from "./cn";
import { controlClasses } from "./Field";
import {
  MAX_CURRENCY_DIGITS,
  applyCurrencyEdit,
  formatCurrencyDigits,
  type CurrencyFormatOptions,
} from "./currencyInputMath";

export interface CurrencyInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue" | "onChange">,
    CurrencyFormatOptions {
  /** Numeric string (raw digits like "50000" or formatted like "50.000"). */
  value: string;
  /** Receives normalized unformatted digits (e.g. "50000", "-50000", or ""). */
  onValueChange: (digits: string) => void;
  /** Set true to skip default controlClasses when rendering a custom hero input (such as TransactionFormModal). */
  unstyled?: boolean;
}

/**
 * Vietnamese currency input with automatic dot thousands separators and exact caret preservation during fast typing,
 * mid-number edits, Backspace/Delete over separators, and paste.
 */
export function CurrencyInput({
  value,
  onValueChange,
  allowNegative = false,
  maxDigits = MAX_CURRENCY_DIGITS,
  unstyled = false,
  className,
  ...props
}: CurrencyInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pendingCaretRef = useRef<number | null>(null);

  const formattedValue = formatCurrencyDigits(value, { allowNegative, maxDigits });

  useLayoutEffect(() => {
    const caret = pendingCaretRef.current;
    if (caret === null) return;
    pendingCaretRef.current = null;
    const el = inputRef.current;
    if (el && document.activeElement === el) {
      try {
        el.setSelectionRange(caret, caret);
      } catch {
        // Ignore browsers/inputs that disallow selection ranges
      }
    }
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const el = e.target;
    const rawCaret = el.selectionStart ?? el.value.length;
    const inputType = (e.nativeEvent as InputEvent | undefined)?.inputType;
    const next = applyCurrencyEdit(formattedValue, el.value, rawCaret, inputType, {
      allowNegative,
      maxDigits,
    });
    pendingCaretRef.current = next.caret;
    onValueChange(next.digits);
  };

  return (
    <input
      {...props}
      ref={inputRef}
      type="text"
      inputMode={allowNegative ? "text" : "numeric"}
      autoComplete="off"
      value={formattedValue}
      onChange={handleChange}
      className={unstyled ? className : cn(controlClasses, className)}
    />
  );
}
