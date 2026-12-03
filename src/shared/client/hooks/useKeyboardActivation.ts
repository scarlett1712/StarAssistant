"use client";

import type { KeyboardEvent } from "react";

/**
 * Props that make a non-button element, such as a card drawn with absolute positioning, behave like a button for a
 * keyboard or screen reader user: it can be focused, it is announced as a button, and Enter or Space activates it.
 *
 * Prefer a real <button> wherever the layout allows, because it needs none of this. Use this where the element cannot
 * be a button, for example a block that contains other blocks or that is positioned inside a calendar grid.
 *
 *   <div {...keyboardActivation(open)} onClick={open} aria-label="…">
 */
export function keyboardActivation(onActivate: () => void) {
  return {
    role: "button" as const,
    tabIndex: 0,
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      // Only react to a key pressed on this element itself. A key pressed in a button or field inside it is that
      // control's own, and Space there must not also trigger this one.
      if (event.target !== event.currentTarget) return;
      if (event.key === "Enter" || event.key === " ") {
        // Space would otherwise scroll the page, and Enter has no other meaning here.
        event.preventDefault();
        onActivate();
      }
    },
  };
}

/** True for a key press that should activate a button-like element: Enter or Space. Exposed for testing. */
export function isActivationKey(key: string): boolean {
  return key === "Enter" || key === " ";
}
