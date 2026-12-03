"use client";

import { useEffect, useEffectEvent, type RefObject } from "react";

/**
 * Close a menu or popover, called as onOutside, when the user leaves it:
 * - clicks or taps outside ref (listening on document so it works across stacking contexts, including containers with
 *   backdrop-filter);
 * - presses Escape, so a keyboard user can dismiss it, which a mouse-only handler cannot offer;
 * - moves keyboard focus to something outside ref (Tab past the last item), so the menu does not stay open behind them.
 *
 * Escape and focus-out are keyboard concerns: without them a menu that opened from a button could only be closed with
 * a pointer (WCAG 2.1.1 Keyboard).
 */
export function useClickOutside(ref: RefObject<HTMLElement | null>, onOutside: () => void, enabled = true) {
  const handleOutside = useEffectEvent(onOutside);
  useEffect(() => {
    if (!enabled) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) handleOutside();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Leave Escape to an open dialog: it closes that first, and this menu then closes on the next press.
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      handleOutside();
      // Return focus to the control that opened the menu, so a keyboard user does not lose their place.
      const trigger = ref.current?.querySelector<HTMLElement>("[aria-expanded]");
      trigger?.focus();
    };
    const handleFocusIn = (event: FocusEvent) => {
      const target = event.target as Node | null;
      if (ref.current && target && !ref.current.contains(target)) handleOutside();
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("focusin", handleFocusIn);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("focusin", handleFocusIn);
    };
  }, [enabled, ref]);
}
