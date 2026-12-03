import { describe, expect, it, vi } from "vitest";
import { DEFAULT_PORTIONS, parseCalorieEstimate, parsePortionSuggestions } from "./aiResponse";
import { estimateCaloriesHeuristically } from "./calorieHeuristic";

describe("estimateCaloriesHeuristically", () => {
  it("sums carb, protein, cooking style and veggies for a medium portion", () => {
    // Rice (220), beef (200), braising (70) and chayote (40) total 530.
    expect(estimateCaloriesHeuristically("Cơm bò kho su su", "1 bát vừa", "medium").calories).toBe(530);
  });

  it("uses the generic base when nothing matches", () => {
    const result = estimateCaloriesHeuristically("Pizza", "1 lát", undefined);
    expect(result.calories).toBe(350);
    expect(result.explanation).toBe("Star ước lượng dựa trên thành phần thực phẩm là khoảng 350 kcal nha! ✨");
  });

  it("applies the small multiplier from portion value or label", () => {
    expect(estimateCaloriesHeuristically("Phở", "x", "small").calories).toBe(210);
    expect(estimateCaloriesHeuristically("Phở", "Bát nhỏ", "medium").calories).toBe(210);
  });

  it("applies the large multiplier", () => {
    expect(estimateCaloriesHeuristically("Phở", "Bát lớn", null).calories).toBe(405);
  });
});

describe("parseCalorieEstimate", () => {
  it("reads the first JSON object in the text", () => {
    expect(parseCalorieEstimate('Đây nè: {"calories": "450", "explanation": "Star nói ✨"} xong')).toEqual({
      calories: 450,
      explanation: "Star nói ✨",
    });
  });

  it("returns 0 calories when there is no JSON or it is malformed", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(parseCalorieEstimate("không có gì")).toEqual({ calories: 0, explanation: "" });
    expect(parseCalorieEstimate("{calories: 1}")).toEqual({ calories: 0, explanation: "" });
    expect(parseCalorieEstimate('{"calories": "abc"}')).toEqual({ calories: 0, explanation: "" });
  });
});

describe("parsePortionSuggestions", () => {
  it("accepts an array of exactly three portions", () => {
    const portions = [
      { label: "a", value: "small" },
      { label: "b", value: "medium" },
      { label: "c", value: "large" },
    ];
    expect(parsePortionSuggestions(`\`\`\`json\n${JSON.stringify(portions)}\n\`\`\``)).toEqual(portions);
  });

  it("falls back to defaults for wrong length or malformed JSON", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(parsePortionSuggestions('[{"label":"a","value":"small"}]')).toBe(DEFAULT_PORTIONS);
    expect(parsePortionSuggestions("[oops]")).toBe(DEFAULT_PORTIONS);
    expect(parsePortionSuggestions("")).toBe(DEFAULT_PORTIONS);
  });
});

describe("parseCalorieEstimate hardening", () => {
  it("rounds decimals and clamps absurd values to the Int column range", () => {
    expect(parseCalorieEstimate('{"calories": 450.6, "explanation": "ok"}').calories).toBe(451);
    expect(parseCalorieEstimate('{"calories": 1e12, "explanation": "ok"}').calories).toBe(10000);
    expect(parseCalorieEstimate('{"calories": -50, "explanation": "ok"}').calories).toBe(0);
    expect(parseCalorieEstimate('{"calories": "Infinity", "explanation": "ok"}').calories).toBe(0);
  });

  it("keeps a closing brace that appears inside the explanation", () => {
    expect(parseCalorieEstimate('{"calories": 300, "explanation": "Star nói } nhé"} thừa').explanation).toBe("Star nói } nhé");
  });

  it("only accepts a string explanation, and keeps it short", () => {
    expect(parseCalorieEstimate('{"calories": 300, "explanation": {"a": 1}}').explanation).toBe("");
    expect(parseCalorieEstimate('{"calories": 300, "explanation": 5}').explanation).toBe("");
    const long = "x".repeat(500);
    expect(parseCalorieEstimate(`{"calories": 300, "explanation": "${long}"}`).explanation).toHaveLength(200);
  });
});

describe("parsePortionSuggestions hardening", () => {
  const ok = [
    { label: "a", value: "small" },
    { label: "b", value: "medium" },
    { label: "c", value: "large" },
  ];

  it("rejects items that are not {label, value} with a known size", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(parsePortionSuggestions(JSON.stringify([...ok.slice(0, 2), { label: 5, value: "large" }]))).toBe(DEFAULT_PORTIONS);
    expect(parsePortionSuggestions(JSON.stringify([...ok.slice(0, 2), { label: "c", value: "huge" }]))).toBe(DEFAULT_PORTIONS);
    expect(parsePortionSuggestions(JSON.stringify([...ok.slice(0, 2), null]))).toBe(DEFAULT_PORTIONS);
    expect(parsePortionSuggestions(JSON.stringify([...ok.slice(0, 2), { label: "x".repeat(200), value: "large" }]))).toBe(
      DEFAULT_PORTIONS,
    );
  });

  it("keeps a label containing a bracket", () => {
    const portions = [
      { label: "bát [nhỏ]", value: "small" },
      { label: "b", value: "medium" },
      { label: "c", value: "large" },
    ];
    expect(parsePortionSuggestions(JSON.stringify(portions))).toEqual(portions);
  });
});
