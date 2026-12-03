"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "./cn";
import { nextRadioIndex } from "./radioNavigation";

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
}

interface SegmentedControlProps<T extends string> {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible label for the entire group. */
  ariaLabel?: string;
  size?: "sm" | "md";
  /** Background surface behind the segments: "soft" for cards/modals, "white" for page-level tab bars. */
  surface?: "soft" | "white";
  className?: string;
}

/**
 * Single-choice button group with equally sized segments for transaction types, time ranges or similar options.
 *
 * Follows the WAI-ARIA radio group pattern: the group is one Tab stop, and the arrow keys move between and select the
 * options. Before, every segment was its own Tab stop and the arrows did nothing, so a keyboard user had to Tab through
 * every option and the "radio" role promised behaviour it did not have.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = "md",
  surface = "soft",
  className,
}: SegmentedControlProps<T>) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = nextRadioIndex(event.key, index, options.length);
    if (next === null) return;
    event.preventDefault();
    onChange(options[next].value);
    buttons.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        "grid gap-1 rounded-full p-1 font-bold",
        surface === "white" ? "bg-surface/95 shadow-sm border border-white/60" : "bg-surface-accent",
        size === "sm" ? "text-xs" : "text-sm",
        className,
      )}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            // Only the selected option is in the Tab order. The arrow keys reach the others.
            tabIndex={index === selectedIndex ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={cn(
              "rounded-full py-2 text-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-action",
              selected ? "bg-primary-action text-white shadow-sm" : "text-fg-muted hover:text-primary-strong",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
