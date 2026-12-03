import type { CalorieEstimate } from "./calorieHeuristic";

export interface PortionOption {
  label: string;
  value: string;
}

export const DEFAULT_PORTIONS: PortionOption[] = [
  { label: "Khẩu phần nhỏ", value: "small" },
  { label: "Khẩu phần vừa", value: "medium" },
  { label: "Khẩu phần lớn", value: "large" },
];

/** The calories column is an Int. Anything above this is a model mistake rather than a single meal. */
export const MAX_MEAL_CALORIES = 10_000;
const MAX_EXPLANATION_LENGTH = 200;
const MAX_PORTION_LABEL_LENGTH = 65;
const PORTION_VALUES = new Set(["small", "medium", "large"]);

/**
 * Find the first balanced JSON value that starts at `open` ("{" or "["), honoring strings and escapes.
 * A lazy regex such as /\{[\s\S]*?\}/ stops at the first closing brace, which breaks when a string value contains one.
 */
function extractJson(text: string, open: "{" | "["): string | null {
  const close = open === "{" ? "}" : "]";
  const start = text.indexOf(open);
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === open) depth++;
    else if (char === close && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

/**
 * Extract calories and explanation from the first JSON object in the AI response.
 * Calories are rounded to a whole number and clamped to a plausible range. If the block is missing or invalid,
 * return zero calories to trigger the caller's fallback.
 */
export function parseCalorieEstimate(text: string): CalorieEstimate {
  try {
    const json = extractJson(text, "{");
    if (json) {
      const parsed = JSON.parse(json) as { calories?: unknown; explanation?: unknown };
      const rawCalories = Number(parsed.calories);
      const calories = Number.isFinite(rawCalories) ? Math.min(Math.max(Math.round(rawCalories), 0), MAX_MEAL_CALORIES) : 0;
      // The explanation is rendered as text, so ignore anything that is not a string and keep it short.
      const explanation = typeof parsed.explanation === "string" ? parsed.explanation.trim().slice(0, MAX_EXPLANATION_LENGTH) : "";
      return { calories, explanation };
    }
  } catch (e) {
    console.error("Failed to parse AI calorie estimation:", e);
  }
  return { calories: 0, explanation: "" };
}

/**
 * Extract three portions from the AI response, returning DEFAULT_PORTIONS for invalid output.
 * Each portion needs a short text label and a known size value, because the client sends both back to the server.
 */
export function parsePortionSuggestions(text: string): PortionOption[] {
  try {
    const json = extractJson(text, "[");
    if (json) {
      const parsed: unknown = JSON.parse(json);
      if (Array.isArray(parsed) && parsed.length === 3) {
        const portions = parsed.map((item): PortionOption | null => {
          if (typeof item !== "object" || item === null) return null;
          const { label, value } = item as { label?: unknown; value?: unknown };
          if (typeof label !== "string" || typeof value !== "string") return null;
          const trimmed = label.trim();
          if (!trimmed || trimmed.length > MAX_PORTION_LABEL_LENGTH || !PORTION_VALUES.has(value)) return null;
          return { label: trimmed, value };
        });
        if (portions.every((p): p is PortionOption => p !== null)) return portions;
      }
    }
  } catch (e) {
    console.error("Failed to parse AI portion suggestion:", e);
  }
  return DEFAULT_PORTIONS;
}
