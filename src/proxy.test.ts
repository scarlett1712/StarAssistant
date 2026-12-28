import { describe, expect, it } from "vitest";
import { ROUTES, isRouteActive } from "@/shared/config/routes";
import { config } from "./proxy";

/** Pages a signed-out visitor may open. Every other page in ROUTES must be covered by the proxy matcher. */
const PUBLIC_ROUTES: string[] = [ROUTES.home, ROUTES.login, ROUTES.register, ROUTES.forgotPassword];

const SUBPATH_SUFFIX = "/:path*";
const allRoutes = Object.values(ROUTES).flatMap((route) => (typeof route === "string" ? [route] : Object.values(route)));
const protectedRoutes = allRoutes.filter((route) => !PUBLIC_ROUTES.includes(route));
const matchedBases = config.matcher.map((pattern) => pattern.replace(SUBPATH_SUFFIX, ""));
const isMatched = (route: string) => matchedBases.some((base) => isRouteActive(route, base));

describe("proxy matcher", () => {
  it.each(protectedRoutes)("bảo vệ trang %s", (route) => {
    expect(isMatched(route)).toBe(true);
  });

  it.each(PUBLIC_ROUTES)("không chặn trang công khai %s", (route) => {
    expect(isMatched(route)).toBe(false);
  });

  it("mọi mẫu đều bao gồm cả trang con", () => {
    expect(config.matcher.filter((pattern) => !pattern.endsWith(SUBPATH_SUFFIX))).toEqual([]);
  });
});
