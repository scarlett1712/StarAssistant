import { describe, expect, it } from "vitest";
import { defaultColors as domainDefaults } from "@/shared/domain/defaultColors";
import { colors } from "./tokens";
import { defaultColors } from "./palettes";

describe("default colours", () => {
  it("equal the brand colours in the theme, so the database and the screen agree", () => {
    expect(domainDefaults.tag).toBe(colors.primary);
    expect(domainDefaults.event).toBe(colors.primaryHover);
    expect(domainDefaults.note).toBe(colors.note);
  });

  it("are the same values whether imported from the theme or from the domain", () => {
    expect(defaultColors).toEqual(domainDefaults);
  });
});
