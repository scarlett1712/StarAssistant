/**
 * Where the mascot may stand and where its speech bubbles go. Pure functions of the viewport, so they can be tested
 * without a browser.
 */

export const DESKTOP_STAR_SIZE = 130;
export const MOBILE_STAR_SIZE = 88;

/** Viewports narrower than this use the small mascot and keep clear of the bottom navigation bar. */
const MOBILE_BREAKPOINT_PX = 850;

/** Gap kept between the mascot and the edges of the screen. */
const EDGE_PX = 10;

export interface Viewport {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export const isMobileViewport = (width: number): boolean => width < MOBILE_BREAKPOINT_PX;

export const starSizeFor = (mobile: boolean): number => (mobile ? MOBILE_STAR_SIZE : DESKTOP_STAR_SIZE);

/** Room left at the bottom: more on phones, for the navigation bar. */
const bottomClearance = (mobile: boolean, phone: number, desktop: number) => (mobile ? phone : desktop);

/** Where the mascot starts: the bottom-right corner. */
export function initialPosition(viewport: Viewport, mobile: boolean): Point {
  const size = starSizeFor(mobile);
  return {
    x: Math.max(EDGE_PX, viewport.width - size - 16),
    y: Math.max(EDGE_PX, viewport.height - size - bottomClearance(mobile, 85, 20)),
  };
}

/** Keep the mascot fully on screen, and above the bottom navigation bar on phones. */
export function clampToViewport(point: Point, viewport: Viewport, mobile: boolean): Point {
  const size = starSizeFor(mobile);
  return {
    x: Math.min(Math.max(EDGE_PX, point.x), Math.max(EDGE_PX, viewport.width - size - EDGE_PX)),
    y: Math.min(Math.max(EDGE_PX, point.y), Math.max(EDGE_PX, viewport.height - size - bottomClearance(mobile, 85, 15))),
  };
}

/**
 * The next place to wander to. `rx` and `ry` are random numbers in [0, 1), passed in so the result can be tested.
 * It stays in the lower part of the screen (45% to 100% of the way down) and never above 80px.
 */
export function nextRoamPosition(viewport: Viewport, mobile: boolean, rx: number, ry: number): Point {
  const size = starSizeFor(mobile);
  const maxX = Math.max(16, viewport.width - size - 16);
  const maxY = Math.max(16, viewport.height - size - bottomClearance(mobile, 90, 20));
  return {
    x: Math.round(16 + rx * (maxX - 16)),
    y: Math.round(Math.max(80, maxY * (0.45 + ry * 0.55))),
  };
}

/** The mascot sleeps from 23:00 to 04:59. */
export const isNightHour = (hour: number): boolean => hour >= 23 || hour < 5;

/**
 * Width of a popup that is at most `maxWidth` wide and fits the screen, and its left offset relative to the mascot so it
 * is centred on it without leaving the screen.
 */
export function popupPlacement(position: Point, starSize: number, viewport: Viewport, maxWidth: number): { width: number; left: number } {
  const width = Math.min(maxWidth, viewport.width - 24);
  const left = Math.min(Math.max(12, position.x + starSize / 2 - width / 2), Math.max(12, viewport.width - width - 12)) - position.x;
  return { width, left };
}

/** Open the chat popup below the mascot when it is in the upper part of the screen, where there is no room above. */
export function opensBelow(position: Point, viewport: Viewport): boolean {
  return position.y < Math.min(360, viewport.height * 0.45);
}
