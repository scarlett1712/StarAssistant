"use client";

import { Calendar } from "lucide-react";
import { useTranslations } from "next-intl";
import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "./cn";
import { controlClasses } from "./Field";
import { applyDateMaskEdit, isoToDisplayDate, parseDisplayDateToIso } from "./dateInputMath";

export interface DateInputProps {
  id?: string;
  /** Controlled date string in yyyy-MM-dd format (or ""). */
  value: string;
  /** Called with yyyy-MM-dd when a valid date is typed or picked from the calendar. */
  onChange: (isoDate: string) => void;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  calendarLabel?: string;
}

/**
 * Keyboard-editable dd/mm/yyyy date field with an integrated native calendar picker button.
 * Lets users type dates directly on the keyboard without forcing them into the browser's date picker popup.
 */
export function DateInput({
  id,
  value,
  onChange,
  required,
  disabled,
  placeholder = "dd/mm/yyyy",
  className,
  calendarLabel,
}: DateInputProps) {
  const tc = useTranslations("common");
  const resolvedCalendarLabel = calendarLabel ?? tc("period.day");
  const textRef = useRef<HTMLInputElement | null>(null);
  const pickerRef = useRef<HTMLInputElement | null>(null);
  const pendingCaretRef = useRef<number | null>(null);
  const composingRef = useRef(false);

  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => isoToDisplayDate(value));

  const displayed = focused ? draft : isoToDisplayDate(value);

  useLayoutEffect(() => {
    const caret = pendingCaretRef.current;
    if (caret === null) return;
    pendingCaretRef.current = null;
    const el = textRef.current;
    if (el && document.activeElement === el) {
      try {
        el.setSelectionRange(caret, caret);
      } catch {
        // Ignore selection errors
      }
    }
  });

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const el = e.target;
    const isComposing = composingRef.current || Boolean((e.nativeEvent as InputEvent | undefined)?.isComposing);
    if (isComposing) {
      setDraft(el.value);
      return;
    }
    const rawCaret = el.selectionStart ?? el.value.length;
    const inputType = (e.nativeEvent as InputEvent | undefined)?.inputType;
    const next = applyDateMaskEdit(displayed, el.value, rawCaret, inputType);
    pendingCaretRef.current = next.caret;
    setDraft(next.display);
    if (next.iso) {
      onChange(next.iso);
    } else if (!required && next.display === "") {
      onChange("");
    }
  };

  const handleCompositionStart = () => {
    composingRef.current = true;
  };

  const handleCompositionEnd = (e: React.CompositionEvent<HTMLInputElement>) => {
    composingRef.current = false;
    const el = e.currentTarget;
    const rawCaret = el.selectionStart ?? el.value.length;
    const next = applyDateMaskEdit("", el.value, rawCaret, "insertCompositionText");
    pendingCaretRef.current = next.caret;
    setDraft(next.display);
    if (next.iso) onChange(next.iso);
  };

  const handleFocus = () => {
    setDraft(isoToDisplayDate(value));
    setFocused(true);
  };

  const handleBlur = () => {
    setFocused(false);
    const parsed = parseDisplayDateToIso(draft);
    if (parsed) {
      if (parsed !== value) onChange(parsed);
      setDraft(isoToDisplayDate(parsed));
    } else if (!required && draft.trim() === "") {
      if (value !== "") onChange("");
      setDraft("");
    } else {
      // Revert incomplete/invalid manual input back to the last valid date.
      setDraft(isoToDisplayDate(value));
    }
  };

  const openPicker = () => {
    if (disabled) return;
    const picker = pickerRef.current;
    if (!picker) return;
    if (typeof picker.showPicker === "function") {
      try {
        picker.showPicker();
        return;
      } catch {
        // Fall back to click
      }
    }
    picker.focus();
    picker.click();
  };

  return (
    <div className="relative flex items-center">
      <input
        ref={textRef}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        required={required}
        disabled={disabled}
        placeholder={placeholder}
        value={displayed}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onChange={handleTextChange}
        onCompositionStart={handleCompositionStart}
        onCompositionEnd={handleCompositionEnd}
        autoCorrect="off"
        spellCheck={false}
        className={cn(controlClasses, "pr-11", className)}
      />
      <input
        ref={pickerRef}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        disabled={disabled}
        value={value}
        onChange={(e) => {
          if (e.target.value) {
            onChange(e.target.value);
            setDraft(isoToDisplayDate(e.target.value));
          }
        }}
        className="pointer-events-none absolute right-2 bottom-0 h-0 w-0 opacity-0"
      />
      <button
        type="button"
        disabled={disabled}
        onClick={openPicker}
        aria-label={resolvedCalendarLabel}
        title={resolvedCalendarLabel}
        className="absolute right-2.5 flex h-8 w-8 items-center justify-center rounded-lg text-primary transition-colors hover:bg-primary-soft disabled:opacity-50 cursor-pointer"
      >
        <Calendar className="h-4 w-4" />
      </button>
    </div>
  );
}
