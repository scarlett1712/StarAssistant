import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { buildSecurityHeaders } from "./src/shared/config/securityHeaders";

const withNextIntl = createNextIntlPlugin({
  requestConfig: "./src/shared/i18n/request.ts",
  experimental: {
    // Generate messages/vi.d.json.ts so TypeScript also checks ICU arguments such as {title} and {count}.
    createMessagesDeclaration: "./messages/vi.json",
  },
});

const isDevelopment = process.env.NODE_ENV !== "production";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: buildSecurityHeaders({
          isDevelopment,
          // Set CSP_ENFORCE=true once the browser console shows no violations on any page. Until then violations are
          // only reported, so a missing source cannot break the app.
          reportOnly: process.env.CSP_ENFORCE !== "true",
        }),
      },
    ];
  },
};

export default withNextIntl(nextConfig);
