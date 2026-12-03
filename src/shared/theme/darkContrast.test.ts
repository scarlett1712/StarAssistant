import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Contrast rules for the dark theme, checked against the real values in tokens.css and globals.css.
 *
 * These exist because a dark theme cannot be reviewed by reading the code: the first version gave secondary buttons the
 * same colour as the card behind them (a difference of 1 in each channel, contrast 1.01:1), so they could not be seen,
 * and nothing in the build or the tests noticed. Now it would.
 */

const tokensCss = readFileSync(path.join(__dirname, "tokens.css"), "utf8");
const globalsCss = readFileSync(path.join(__dirname, "../../app/globals.css"), "utf8");

type Rgb = [number, number, number];

const hex = (value: string): Rgb => [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)) as Rgb;

/** A palette variable's value from the dark block in tokens.css, for example "dark-card". */
function dark(name: string): string {
  const match = new RegExp(`--${name}:\\s*([^;]+);`).exec(tokensCss);
  if (!match) throw new Error(`--${name} is missing from tokens.css`);
  return match[1].trim();
}

const darkColor = (name: string): Rgb => hex(dark(name));

/** Blend `top` at `alpha` (0 to 1) over `bottom`. */
const blend = (top: Rgb, alpha: number, bottom: Rgb): Rgb => top.map((c, i) => Math.round(c * alpha + bottom[i] * (1 - alpha))) as Rgb;

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast ratio, from 1 (identical) to 21. */
function contrast(a: Rgb, b: Rgb): number {
  const [light, dim] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dim + 0.05);
}

const percent = (name: string) => parseInt(dark(name), 10) / 100;

const page = darkColor("dark-page");
const card = darkColor("dark-card");
/** What a translucent card looks like once it is laid over the page. */
const cardOnPage = blend(card, percent("dark-card-opacity"), page);
const raised = darkColor("dark-raised");
const raisedHover = darkColor("dark-raised-hover");
const outline = darkColor("dark-outline");
const accentSoft = blend(darkColor("dark-accent"), percent("dark-accent-soft-opacity"), card);

describe("dark theme: surfaces can be told apart", () => {
  it("a secondary button is clearly brighter than the card it sits on", () => {
    // The original bug measured 1.01. An edge that is more than a hair visible needs well above 1.3.
    expect(contrast(raised, card)).toBeGreaterThanOrEqual(1.3);
    expect(contrast(raised, cardOnPage)).toBeGreaterThanOrEqual(1.3);
  });

  it("a button changes visibly when the pointer is over it", () => {
    expect(contrast(raisedHover, raised)).toBeGreaterThanOrEqual(1.25);
  });

  it("a card is distinguishable from the page", () => {
    expect(contrast(cardOnPage, page)).toBeGreaterThanOrEqual(1.1);
  });

  it("a soft purple surface is distinguishable from the card", () => {
    // The original 20% tint measured 1.25.
    expect(contrast(accentSoft, card)).toBeGreaterThanOrEqual(1.35);
  });

  it("raised surfaces are never the same colour as the card, in any channel direction", () => {
    expect(raised).not.toEqual(card);
    expect(raised.some((channel, i) => channel - card[i] >= 10)).toBe(true);
  });
});

describe("dark theme: the outline makes a secondary button's edge visible", () => {
  it("meets 3:1 against the card, as WCAG 1.4.11 requires for a control boundary", () => {
    expect(contrast(outline, card)).toBeGreaterThanOrEqual(3);
  });

  it("is also visible against the raised button it surrounds", () => {
    expect(contrast(outline, raised)).toBeGreaterThanOrEqual(1.5);
  });

  it("is applied to secondary buttons in the dark theme", () => {
    expect(globalsCss).toMatch(/html\.dark \.btn-secondary\s*\{[^}]*outline:[^}]*--dark-outline/);
  });
});

describe("dark theme: text stays readable", () => {
  const text = darkColor("dark-text");
  const body = darkColor("dark-text-body");
  const muted = darkColor("dark-text-muted");
  const accent = darkColor("dark-accent-text");

  it.each([
    ["primary text", text],
    ["body text", body],
    ["muted text", muted],
  ])("%s reaches 4.5:1 on a card and on a raised surface", (_name, color) => {
    expect(contrast(color, cardOnPage)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(color, raised)).toBeGreaterThanOrEqual(4.5);
  });

  it("the purple accent text reaches 4.5:1 on the card and on the soft purple surface", () => {
    expect(contrast(accent, card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(accent, accentSoft)).toBeGreaterThanOrEqual(4.5);
  });

  it("text on the hover colour is still readable", () => {
    expect(contrast(text, raisedHover)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(body, raisedHover)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("dark theme: hover backgrounds are not left light", () => {
  /** Every Tailwind hover background class that appears in the UI and has a light value in the light theme. */
  const lightHoverClasses = [
    "hover:bg-gray-50",
    "hover:bg-purple-50",
    "hover:bg-purple-100",
    "hover:bg-primary-soft",
    "hover:bg-surface-muted",
    "hover:bg-red-50",
    "hover:bg-red-100",
  ];

  it.each(lightHoverClasses)("%s has a dark override", (cls) => {
    // In the stylesheet the colon of a variant is escaped with one backslash: .hover\:bg-gray-50:hover
    const selector = `html.dark .${cls.replace(":", "\\:")}:hover`;
    expect(globalsCss.replace(/\r/g, "").includes(selector)).toBe(true);
  });
});

describe("dark theme: no colour is written twice", () => {
  it("globals.css takes its dark colours from the palette instead of repeating hex values", () => {
    const darkBlocks = globalsCss
      .replace(/\r/g, "")
      .split("\n")
      .filter((line) => /^\s*(background(-color)?|color)\s*:/.test(line));
    const hardcoded = darkBlocks.filter((line) => /#(0f172a|1e293b|334155|475569|f1f5f9|cbd5e1|94a3b8|a3b1c6)/i.test(line));
    expect(hardcoded).toEqual([]);
  });
});
