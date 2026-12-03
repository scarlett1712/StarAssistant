import { describe, expect, it } from "vitest";
import { nextRadioIndex } from "./radioNavigation";

describe("nextRadioIndex", () => {
  it("moves to the next option with the right and down arrows", () => {
    expect(nextRadioIndex("ArrowRight", 0, 3)).toBe(1);
    expect(nextRadioIndex("ArrowDown", 1, 3)).toBe(2);
  });

  it("moves to the previous option with the left and up arrows", () => {
    expect(nextRadioIndex("ArrowLeft", 2, 3)).toBe(1);
    expect(nextRadioIndex("ArrowUp", 1, 3)).toBe(0);
  });

  it("wraps around at both ends", () => {
    expect(nextRadioIndex("ArrowRight", 2, 3)).toBe(0);
    expect(nextRadioIndex("ArrowDown", 2, 3)).toBe(0);
    expect(nextRadioIndex("ArrowLeft", 0, 3)).toBe(2);
    expect(nextRadioIndex("ArrowUp", 0, 3)).toBe(2);
  });

  it("jumps to the first and last option with Home and End", () => {
    expect(nextRadioIndex("Home", 2, 4)).toBe(0);
    expect(nextRadioIndex("End", 0, 4)).toBe(3);
  });

  it("leaves other keys alone so Tab, letters and Enter keep their normal meaning", () => {
    for (const key of ["Tab", "Enter", " ", "a", "Escape", "PageDown"]) {
      expect(nextRadioIndex(key, 1, 3)).toBeNull();
    }
  });

  it("stays on the only option when there is one", () => {
    expect(nextRadioIndex("ArrowRight", 0, 1)).toBe(0);
    expect(nextRadioIndex("ArrowLeft", 0, 1)).toBe(0);
  });

  it("does nothing for an empty group", () => {
    expect(nextRadioIndex("ArrowRight", 0, 0)).toBeNull();
  });
});
