import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The semantic colours (--surface, --fg-muted, --edge ...) in tokens.css switch value with the theme. Components in
 * src/shared/ui use them instead of per-class dark overrides, so these tests check the two things that can go wrong:
 * a token that has no dark value, and a dark value that cannot be read against its background.
 */

const css = readFileSync(path.join(__dirname, "tokens.css"), "utf8").replace(/\r/g, "");

type Rgb = [number, number, number];

/** The declarations of every block whose selector is exactly `selector`, merged, as name → raw value. */
function block(selector: string): Record<string, string> {
  const result: Record<string, string> = {};
  let from = 0;
  for (;;) {
    const start = css.indexOf(`\n${selector} {`, from);
    if (start < 0) break;
    const end = css.indexOf("\n}", start);
    for (const [, n, v] of css.slice(start, end).matchAll(/^\s*--([a-z0-9-]+):\s*([^;]+);/gm)) result[n] = v.trim();
    from = end;
  }
  if (Object.keys(result).length === 0) throw new Error(`${selector} block is missing from tokens.css`);
  return result;
}

const light = block(":root");
const darkOverrides = block("html.dark");
const darkTheme = { ...light, ...darkOverrides };

const hex = (v: string): Rgb => {
  const h = v.length === 4 ? [...v.slice(1)].map((c) => c + c).join("") : v.slice(1);
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
};
const blend = (top: Rgb, alpha: number, bottom: Rgb): Rgb => top.map((c, i) => Math.round(c * alpha + bottom[i] * (1 - alpha))) as Rgb;

/** Resolve the few value forms used in tokens.css: #hex, var(--x), rgba(r,g,b,a) over the card, color-mix(in srgb, A p%, B). */
function resolve(value: string, vars: Record<string, string>, under: Rgb): Rgb {
  // A percentage can itself be a variable, as in color-mix(... var(--dark-accent-soft-opacity), ...).
  const v = value.trim().replace(/var\(--([a-z0-9-]+)\)(?=\s*,)/g, (m, n: string) => (/^\d+%$/.test(vars[n] ?? "") ? vars[n] : m));
  if (v.startsWith("#")) return hex(v);
  const ref = /^var\(--([a-z0-9-]+)\)$/.exec(v);
  if (ref) return resolve(vars[ref[1]], vars, under);
  const rgba = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(v);
  if (rgba) return blend([+rgba[1], +rgba[2], +rgba[3]], +rgba[4], under);
  const mix = /^color-mix\(in srgb,\s*(.+?)\s+(\d+)%,\s*(.+)\)$/.exec(v);
  if (mix) {
    const bottom = resolve(mix[3], vars, under);
    return blend(resolve(mix[1], vars, bottom), +mix[2] / 100, bottom);
  }
  throw new Error(`Cannot resolve colour value: ${value}`);
}

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((x) => x / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const semantic = Object.keys(light).filter((n) => !n.startsWith("dark-"));

describe("semantic tokens", () => {
  it("defines the set components rely on", () => {
    expect(semantic).toEqual(
      expect.arrayContaining(["surface", "surface-sunken", "surface-raised", "surface-accent", "edge", "fg", "fg-muted", "fg-accent"]),
    );
  });

  it("has a dark value for every token that differs from the light value in practice", () => {
    // Every token is redefined for the dark theme: a forgotten one would stay light-theme grey on a dark card.
    expect(semantic.filter((n) => !(n in darkOverrides))).toEqual([]);
  });

  it("is registered as a Tailwind colour for every token", () => {
    for (const name of semantic) {
      expect(css, name).toContain(`--color-${name}: var(--${name});`);
    }
  });
});

describe("semantic tokens: readable in the dark theme", () => {
  const card = resolve("var(--surface)", darkTheme, hex("#0f172a"));
  const surfaces = ["surface", "surface-raised", "surface-sunken", "surface-accent"] as const;

  it.each(["fg-strong", "fg", "fg-secondary", "fg-muted", "fg-subtle", "fg-accent"])("%s reaches 4.5:1 on every surface", (token) => {
    const text = resolve(`var(--${token})`, darkTheme, card);
    for (const s of surfaces) {
      expect(contrast(text, resolve(`var(--${s})`, darkTheme, card)), `${token} on ${s}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("body text stays readable on the hover shade of a raised surface", () => {
    // Only secondary buttons use this shade, and they use fg. Muted text is not meant to sit on it.
    const hover = resolve("var(--surface-raised-hover)", darkTheme, card);
    for (const token of ["fg-strong", "fg", "fg-secondary"]) {
      expect(contrast(resolve(`var(--${token})`, darkTheme, card), hover), token).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("raised surfaces stand out from the card, so a secondary button is visible", () => {
    expect(contrast(resolve("var(--surface-raised)", darkTheme, card), card)).toBeGreaterThanOrEqual(1.3);
    expect(contrast(resolve("var(--surface-raised-hover)", darkTheme, card), resolve("var(--surface-raised)", darkTheme, card))).toBeGreaterThanOrEqual(1.25);
  });

  it("the accent surface stands out from the card", () => {
    expect(contrast(resolve("var(--surface-accent)", darkTheme, card), card)).toBeGreaterThanOrEqual(1.35);
  });
});

describe("semantic tokens: readable in the light theme", () => {
  const white = hex("#ffffff");

  it.each(["fg-strong", "fg", "fg-secondary", "fg-muted"])("%s reaches 4.5:1 on a card", (token) => {
    expect(contrast(resolve(`var(--${token})`, light, white), white)).toBeGreaterThanOrEqual(4.5);
  });

  it("the light values match the colours they replaced", () => {
    expect(light.surface).toBe("#ffffff");
    expect(light["surface-raised"]).toBe("#f3f4f6");
    expect(light["fg-muted"]).toBe("#6b7280");
  });
});
