import { describe, expect, it } from "vitest";
import { buildContentSecurityPolicy, buildSecurityHeaders } from "./securityHeaders";

const directive = (policy: string, name: string) =>
  policy
    .split("; ")
    .find((part) => part.startsWith(`${name} `))
    ?.slice(name.length + 1)
    .split(" ");

describe("buildContentSecurityPolicy", () => {
  const production = buildContentSecurityPolicy({ isDevelopment: false });
  const development = buildContentSecurityPolicy({ isDevelopment: true });

  it("only loads resources from the app's own origin by default", () => {
    expect(directive(production, "default-src")).toEqual(["'self'"]);
  });

  it("forbids being framed, plugins and changing the base URL", () => {
    expect(directive(production, "frame-ancestors")).toEqual(["'none'"]);
    expect(directive(production, "object-src")).toEqual(["'none'"]);
    expect(directive(production, "base-uri")).toEqual(["'self'"]);
    expect(directive(production, "form-action")).toEqual(["'self'"]);
  });

  it("does not allow eval in production but allows it for the dev server", () => {
    expect(directive(production, "script-src")).not.toContain("'unsafe-eval'");
    expect(directive(development, "script-src")).toContain("'unsafe-eval'");
  });

  it("allows no script from another origin", () => {
    const sources = directive(production, "script-src") ?? [];
    expect(sources.filter((source) => /^https?:/.test(source))).toEqual([]);
  });

  it("allows the one external service the browser calls, and nothing else, for fetch", () => {
    expect(directive(production, "connect-src")).toEqual(["'self'", "https://api.open-meteo.com"]);
    expect(directive(development, "connect-src")).toEqual(expect.arrayContaining(["'self'", "ws:", "wss:"]));
  });

  it("allows the live chat connection only when Supabase is configured", () => {
    const configured = buildContentSecurityPolicy({ isDevelopment: false, supabaseUrl: "https://project.supabase.co/" });
    expect(directive(configured, "connect-src")).toEqual(["'self'", "https://api.open-meteo.com", "wss://project.supabase.co"]);
    expect(buildContentSecurityPolicy({ isDevelopment: false, supabaseUrl: "not a url" })).toBe(production);
  });

  it("allows data and blob images for avatars and the camera preview", () => {
    expect(directive(production, "img-src")).toEqual(["'self'", "data:", "blob:"]);
  });

  it("upgrades insecure requests in production only", () => {
    expect(production).toContain("upgrade-insecure-requests");
    expect(development).not.toContain("upgrade-insecure-requests");
  });
});

describe("buildSecurityHeaders", () => {
  const byKey = (headers: ReturnType<typeof buildSecurityHeaders>) => Object.fromEntries(headers.map((h) => [h.key, h.value]));

  it("reports violations without blocking while in report-only mode", () => {
    const headers = byKey(buildSecurityHeaders({ isDevelopment: false, reportOnly: true }));
    expect(headers["Content-Security-Policy-Report-Only"]).toBeDefined();
    expect(headers["Content-Security-Policy"]).toBeUndefined();
  });

  it("enforces the policy once report-only is switched off", () => {
    const headers = byKey(buildSecurityHeaders({ isDevelopment: false, reportOnly: false }));
    expect(headers["Content-Security-Policy"]).toBeDefined();
    expect(headers["Content-Security-Policy-Report-Only"]).toBeUndefined();
  });

  it("sends the standard protective headers", () => {
    const headers = byKey(buildSecurityHeaders({ isDevelopment: false, reportOnly: false }));
    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["Strict-Transport-Security"]).toContain("max-age=");
  });

  it("keeps the camera and location available to the app, and blocks the microphone", () => {
    const policy = byKey(buildSecurityHeaders({ isDevelopment: false, reportOnly: false }))["Permissions-Policy"];
    expect(policy).toContain("camera=(self)");
    expect(policy).toContain("geolocation=(self)");
    expect(policy).toContain("microphone=()");
  });

  it("does not send HSTS in development, where the site is served over http", () => {
    const headers = byKey(buildSecurityHeaders({ isDevelopment: true, reportOnly: false }));
    expect(headers["Strict-Transport-Security"]).toBeUndefined();
  });
});
