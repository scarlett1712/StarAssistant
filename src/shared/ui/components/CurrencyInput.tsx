"use client";

import { useRef, useState, type InputHTMLAttributes } from "react";
import { cn } from "./cn";
import { controlClasses } from "./Field";
import {
  MAX_CURRENCY_DIGITS,
  formatCurrencyDigits,
  normalizeCurrencyDigits,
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
 * Vietnamese currency input safe against Windows/macOS/mobile Vietnamese IMEs (Unikey, EVKey, Windows TSF Telex/VNI).
 *
 * Why raw digits while focused:
 * Mutating `input.value` to insert "." thousands separators (e.g. "2000" -> "2.000") or calling `setSelectionRange`
 * during active typing causes Chromium/WebKit IME adapters to flush and duplicate the composition prefix ("22200").
 * Keeping raw digits while focused avoids all DOM value/selection mutations mid-typing, then formats as "200.000" on blur.
 */
export function CurrencyInput({
  value,
  onValueChange,
  allowNegative = false,
  maxDigits = MAX_CURRENCY_DIGITS,
  unstyled = false,
  className,
  onFocus,
  onBlur,
  ...props
}: CurrencyInputProps) {
  const normalizedValue = normalizeCurrencyDigits(value, { allowNegative, maxDigits });
  const formattedValue = formatCurrencyDigits(normalizedValue, { allowNegative, maxDigits });

  const [focused, setFocused] = useState(false);
  const [composing, setComposing] = useState(false);
  const [rawDraft, setRawDraft] = useState(normalizedValue);
  const [lastEmitted, setLastEmitted] = useState(normalizedValue);
  const composingRef = useRef(false);

  // Sync draft if parent updated `value` externally while focused (e.g. +00 / +000 buttons or form reset).
  if (focused && !composing && normalizedValue !== lastEmitted) {
    setLastEmitted(normalizedValue);
    setRawDraft(normalizedValue);
  }

  const validRawPattern = allowNegative
    ? new RegExp(`^-?(?:0|[1-9]\\d{0,${maxDigits - 1}})?$`)
    : new RegExp(`^(?:0|[1-9]\\d{0,${maxDigits - 1}})?$`);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const isComposing = composingRef.current || Boolean((e.nativeEvent as InputEvent | undefined)?.isComposing);

    if (isComposing) {
      // Never rewrite input.value during an active IME composition session.
      setRawDraft(raw);
      const digits = normalizeCurrencyDigits(raw, { allowNegative, maxDigits });
      setLastEmitted(digits);
      onValueChange(digits);
      return;
    }

    const digits = normalizeCurrencyDigits(raw, { allowNegative, maxDigits });
    setLastEmitted(digits);
    // Keep exact user string when already clean digits so the browser never resets caret/IME buffer.
    setRawDraft(validRawPattern.test(raw) ? raw : digits);
    onValueChange(digits);
  };

  const handleCompositionStart = () => {
    composingRef.current = true;
    setComposing(true);
  };

  const handleCompositionEnd = (e: React.CompositionEvent<HTMLInputElement>) => {
    composingRef.current = false;
    setComposing(false);
    const digits = normalizeCurrencyDigits(e.currentTarget.value, { allowNegative, maxDigits });
    setLastEmitted(digits);
    setRawDraft(digits);
    onValueChange(digits);
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setLastEmitted(normalizedValue);
    setRawDraft(normalizedValue);
    setFocused(true);
    onFocus?.(e);
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    composingRef.current = false;
    setComposing(false);
    setFocused(false);
    onBlur?.(e);
  };

  const displayedValue = focused ? rawDraft : formattedValue;
  const absDigitCount = normalizedValue.replace(/\D/g, "").length;
  const showInlinePreview = !unstyled && focused && absDigitCount >= 4;

  const inputElement = (
    <input
      {...props}
      type="text"
      inputMode={allowNegative ? "text" : "numeric"}
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      value={displayedValue}
      onChange={handleChange}
      onCompositionStart={handleCompositionStart}
      onCompositionEnd={handleCompositionEnd}
      onFocus={handleFocus}
      onBlur={handleBlur}
      className={unstyled ? className : cn(controlClasses, showInlinePreview && "pr-28", className)}
    />
  );

  if (unstyled) return inputElement;

  return (
    <div className="relative flex items-center">
      {inputElement}
      {showInlinePreview && (
        <span className="pointer-events-none absolute right-3 text-xs font-extrabold text-primary">
          {formattedValue} ₫
        </span>
      )}
    </div>
  );
}
