import { describe, expect, it } from "vitest";
import { applyDateMaskEdit, isoToDisplayDate, parseDisplayDateToIso } from "./dateInputMath";

describe("dateInputMath", () => {
  it("converts between yyyy-MM-dd and dd/mm/yyyy", () => {
    expect(isoToDisplayDate("2027-01-02")).toBe("02/01/2027");
    expect(isoToDisplayDate("")).toBe("");
    expect(parseDisplayDateToIso("02/01/2027")).toBe("2027-01-02");
    expect(parseDisplayDateToIso("2/1/2027")).toBe("2027-01-02");
    expect(parseDisplayDateToIso("31/02/2027")).toBeNull();
    expect(parseDisplayDateToIso("29/02/2028")).toBe("2028-02-29");
  });

  it("auto-inserts slashes and preserves caret while typing digits", () => {
    const s1 = applyDateMaskEdit("02", "020", 3, "insertText");
    expect(s1).toEqual({ display: "02/0", caret: 4, iso: null });

    const s2 = applyDateMaskEdit("02/01/202", "02/01/2027", 10, "insertText");
    expect(s2).toEqual({ display: "02/01/2027", caret: 10, iso: "2027-01-02" });
  });

  it("auto-pads single-digit day or month when user types slash", () => {
    expect(applyDateMaskEdit("2", "2/", 2, "insertText")).toEqual({
      display: "02/",
      caret: 3,
      iso: null,
    });
    expect(applyDateMaskEdit("02/1", "02/1/", 5, "insertText")).toEqual({
      display: "02/01/",
      caret: 6,
      iso: null,
    });
  });

  it("deletes preceding digit smoothly when pressing Backspace over slash", () => {
    // "02/01" -> Backspace right after "/" produces "0201" with caret at 2
    const bs = applyDateMaskEdit("02/01", "0201", 2, "deleteContentBackward");
    expect(bs).toEqual({ display: "00/1", caret: 1, iso: null });
  });
});
