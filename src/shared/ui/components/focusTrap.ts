/**
 * Keyboard focus rules for dialogs, kept free of React so they can be unit tested.
 *
 * A dialog must keep keyboard focus inside itself while it is open: otherwise Tab walks off into the page behind it,
 * which a keyboard or screen reader user cannot see (WCAG 2.4.3 Focus Order, 2.1.2 No Keyboard Trap in the sense that
 * focus must also be able to leave through Escape or a close button, which the dialog provides).
 */

/** Elements a user can Tab to. Disabled controls, hidden inputs and negative tabindex are skipped. */
export const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
  "[contenteditable='true']",
].join(",");

export interface TabStop {
  /** Whether this element is visible and can take focus. */
  focusable: boolean;
}

/**
 * Where focus goes after Tab (or Shift+Tab) from `current`, among `count` focusable elements in order.
 * `current` is the index of the focused element, or -1 when focus is outside all of them (for example on the dialog
 * container itself, or somewhere in the page behind it).
 *
 * Returns the index to focus, or null when the browser should do its normal thing because focus is already moving
 * between two elements inside the dialog.
 */
export function nextFocusIndex(current: number, count: number, shiftKey: boolean): number | null {
  if (count === 0) return -1; // Nothing to focus: keep focus on the dialog itself.
  const first = 0;
  const last = count - 1;

  if (current === -1) return shiftKey ? last : first;
  if (shiftKey && current === first) return last;
  if (!shiftKey && current === last) return first;
  return null;
}

/**
 * Whether a click on the backdrop should close the dialog.
 *
 * A click is a press and a release. If the user presses inside the dialog (to select text in a field) and releases on
 * the backdrop, the browser fires the click on the backdrop and the dialog would close, losing what they typed. Only a
 * press that also started on the backdrop counts.
 */
export function shouldCloseOnBackdropClick(pressStartedOnBackdrop: boolean, closeOnBackdrop: boolean): boolean {
  return closeOnBackdrop && pressStartedOnBackdrop;
}

/** Visible, focusable descendants of the dialog, in DOM order. */
export function focusableWithin(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) =>
      !element.hasAttribute("disabled") &&
      element.getAttribute("aria-hidden") !== "true" &&
      // An element that takes no space (display: none) cannot be focused.
      (element.offsetWidth > 0 || element.offsetHeight > 0 || element.getClientRects().length > 0),
  );
}
