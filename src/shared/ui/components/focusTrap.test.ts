import { describe, expect, it } from "vitest";
import { FOCUSABLE_SELECTOR, nextFocusIndex, shouldCloseOnBackdropClick } from "./focusTrap";

describe("nextFocusIndex", () => {
  it("wraps from the last element back to the first on Tab", () => {
    expect(nextFocusIndex(2, 3, false)).toBe(0);
  });

  it("wraps from the first element to the last on Shift+Tab", () => {
    expect(nextFocusIndex(0, 3, true)).toBe(2);
  });

  it("lets the browser move normally between elements inside the dialog", () => {
    expect(nextFocusIndex(0, 3, false)).toBeNull();
    expect(nextFocusIndex(1, 3, false)).toBeNull();
    expect(nextFocusIndex(2, 3, true)).toBeNull();
    expect(nextFocusIndex(1, 3, true)).toBeNull();
  });

  it("pulls focus into the dialog when it is outside, at the start for Tab and the end for Shift+Tab", () => {
    expect(nextFocusIndex(-1, 4, false)).toBe(0);
    expect(nextFocusIndex(-1, 4, true)).toBe(3);
  });

  it("keeps focus on the dialog itself when it has nothing focusable", () => {
    expect(nextFocusIndex(-1, 0, false)).toBe(-1);
    expect(nextFocusIndex(-1, 0, true)).toBe(-1);
  });

  it("wraps within a dialog that has a single focusable element", () => {
    expect(nextFocusIndex(0, 1, false)).toBe(0);
    expect(nextFocusIndex(0, 1, true)).toBe(0);
  });
});

describe("shouldCloseOnBackdropClick", () => {
  it("closes when the press and the release were both on the backdrop", () => {
    expect(shouldCloseOnBackdropClick(true, true)).toBe(true);
  });

  it("does not close when the press began inside the dialog, as when selecting text and releasing outside", () => {
    expect(shouldCloseOnBackdropClick(false, true)).toBe(false);
  });

  it("never closes when the dialog opted out of backdrop closing", () => {
    expect(shouldCloseOnBackdropClick(true, false)).toBe(false);
    expect(shouldCloseOnBackdropClick(false, false)).toBe(false);
  });
});

describe("FOCUSABLE_SELECTOR", () => {
  it("names the controls a keyboard user can reach and excludes disabled and hidden ones", () => {
    expect(FOCUSABLE_SELECTOR).toContain("button:not([disabled])");
    expect(FOCUSABLE_SELECTOR).toContain("a[href]");
    expect(FOCUSABLE_SELECTOR).toContain("input:not([disabled]):not([type='hidden'])");
    expect(FOCUSABLE_SELECTOR).toContain("textarea:not([disabled])");
    expect(FOCUSABLE_SELECTOR).toContain("select:not([disabled])");
    expect(FOCUSABLE_SELECTOR).toContain("[tabindex]:not([tabindex='-1'])");
  });
});
