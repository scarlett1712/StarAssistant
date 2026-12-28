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
  // The Docker image runs a small self-contained server. It is only switched on by the Dockerfile, so the Vercel
  // deployment, which has its own packaging, builds exactly as before.
  ...(process.env.BUILD_STANDALONE === "true" ? { output: "standalone" as const } : {}),
  async headers() {
    return [
      {
        source: "/:path*",
        headers: buildSecurityHeaders({
          isDevelopment,
          supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
          // Set CSP_ENFORCE=true once the browser console shows no violations on any page. Until then violations are
          // only reported, so a missing source cannot break the app.
          reportOnly: process.env.CSP_ENFORCE !== "true",
        }),
      },
    ];
  },
};

export default withNextIntl(nextConfig);
