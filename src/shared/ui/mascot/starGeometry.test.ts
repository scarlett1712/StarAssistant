import { describe, expect, it } from "vitest";
import {
  DESKTOP_STAR_SIZE,
  MOBILE_STAR_SIZE,
  clampToViewport,
  initialPosition,
  isMobileViewport,
  isNightHour,
  nextRoamPosition,
  opensBelow,
  popupPlacement,
  starSizeFor,
} from "./starGeometry";

const desktop = { width: 1440, height: 900 };
const phone = { width: 390, height: 800 };

describe("viewport size", () => {
  it("treats widths under 850px as a phone", () => {
    expect(isMobileViewport(849)).toBe(true);
    expect(isMobileViewport(850)).toBe(false);
  });

  it("uses the small mascot on a phone", () => {
    expect(starSizeFor(true)).toBe(MOBILE_STAR_SIZE);
    expect(starSizeFor(false)).toBe(DESKTOP_STAR_SIZE);
  });
});

describe("initialPosition", () => {
  it("starts in the bottom-right corner", () => {
    expect(initialPosition(desktop, false)).toEqual({ x: 1440 - 130 - 16, y: 900 - 130 - 20 });
  });

  it("leaves room for the navigation bar on a phone", () => {
    expect(initialPosition(phone, true)).toEqual({ x: 390 - 88 - 16, y: 800 - 88 - 85 });
  });

  it("never starts off screen in a tiny window", () => {
    expect(initialPosition({ width: 50, height: 50 }, true)).toEqual({ x: 10, y: 10 });
  });
});

describe("clampToViewport", () => {
  it("leaves a point that is on screen alone", () => {
    expect(clampToViewport({ x: 300, y: 300 }, desktop, false)).toEqual({ x: 300, y: 300 });
  });

  it("keeps the mascot at least 10px from the top and left", () => {
    expect(clampToViewport({ x: -50, y: -50 }, desktop, false)).toEqual({ x: 10, y: 10 });
  });

  it("keeps the whole mascot on screen at the right and bottom", () => {
    expect(clampToViewport({ x: 5000, y: 5000 }, desktop, false)).toEqual({ x: 1440 - 130 - 10, y: 900 - 130 - 15 });
  });

  it("stays above the navigation bar on a phone", () => {
    expect(clampToViewport({ x: 5000, y: 5000 }, phone, true)).toEqual({ x: 390 - 88 - 10, y: 800 - 88 - 85 });
  });
});

describe("nextRoamPosition", () => {
  it("stays on screen for any random inputs", () => {
    for (const rx of [0, 0.5, 0.999]) {
      for (const ry of [0, 0.5, 0.999]) {
        const p = nextRoamPosition(desktop, false, rx, ry);
        expect(p.x).toBeGreaterThanOrEqual(16);
        expect(p.x).toBeLessThanOrEqual(1440 - 130 - 16);
        expect(p.y).toBeGreaterThanOrEqual(80);
        expect(p.y).toBeLessThanOrEqual(900 - 130 - 20);
      }
    }
  });

  it("wanders in the lower half of the screen", () => {
    const high = nextRoamPosition(desktop, false, 0.5, 0);
    expect(high.y).toBe(Math.round((900 - 130 - 20) * 0.45));
  });

  it("is deterministic for the same inputs", () => {
    expect(nextRoamPosition(phone, true, 0.3, 0.7)).toEqual(nextRoamPosition(phone, true, 0.3, 0.7));
  });

  it("copes with a window too small to move in", () => {
    const p = nextRoamPosition({ width: 100, height: 100 }, false, 0.9, 0.9);
    expect(p).toEqual({ x: 16, y: 80 });
  });
});

describe("isNightHour", () => {
  it.each([[23, true], [0, true], [4, true], [5, false], [12, false], [22, false]])("hour %i → %s", (hour, night) => {
    expect(isNightHour(hour)).toBe(night);
  });
});

describe("popupPlacement", () => {
  it("centres the popup on the mascot", () => {
    const { width, left } = popupPlacement({ x: 600, y: 400 }, 130, desktop, 260);
    expect(width).toBe(260);
    expect(left).toBe(65 - 130); // (600 + 65 - 130) - 600
  });

  it("slides the popup back on screen near the right edge", () => {
    const position = { x: 1300, y: 400 };
    const { width, left } = popupPlacement(position, 130, desktop, 260);
    expect(position.x + left + width).toBeLessThanOrEqual(1440 - 12);
  });

  it("slides the popup back on screen near the left edge", () => {
    const position = { x: 10, y: 400 };
    const { left } = popupPlacement(position, 130, desktop, 260);
    expect(position.x + left).toBeGreaterThanOrEqual(12);
  });

  it("is never wider than the screen minus a margin", () => {
    expect(popupPlacement({ x: 10, y: 10 }, 88, { width: 200, height: 400 }, 320).width).toBe(176);
  });
});

describe("opensBelow", () => {
  it("opens below when the mascot is near the top", () => {
    expect(opensBelow({ x: 0, y: 100 }, desktop)).toBe(true);
  });

  it("opens above when the mascot is lower down", () => {
    expect(opensBelow({ x: 0, y: 600 }, desktop)).toBe(false);
  });

  it("uses 45% of a short screen as the limit", () => {
    expect(opensBelow({ x: 0, y: 250 }, { width: 400, height: 500 })).toBe(false);
    expect(opensBelow({ x: 0, y: 200 }, { width: 400, height: 500 })).toBe(true);
  });
});
