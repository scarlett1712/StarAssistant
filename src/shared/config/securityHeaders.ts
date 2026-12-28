/**
 * HTTP security headers sent with every response.
 *
 * Kept free of imports so next.config.ts can load it, and as a plain function so the policy can be unit tested.
 */

export interface SecurityHeader {
  key: string;
  value: string;
}

export interface SecurityHeaderOptions {
  /** `next dev` needs eval for hot reloading. Production must not allow it. */
  isDevelopment: boolean;
  /**
   * Send the policy as Content-Security-Policy-Report-Only: the browser logs violations to the console but blocks
   * nothing. Used to check a new policy against the real app before it is enforced.
   */
  reportOnly: boolean;
  /** Address of the Supabase project, when live chat updates are configured. */
  supabaseUrl?: string;
}

/** Third-party origins the browser itself contacts. Server-side requests (Gemini, news, Wikipedia) are not listed. */
const CONNECT_SOURCES = ["https://api.open-meteo.com"];

/** Live chat updates come from Supabase over a WebSocket, which is the only thing the browser asks of it. */
function realtimeSource(supabaseUrl: string | undefined): string[] {
  if (!supabaseUrl || !URL.canParse(supabaseUrl)) return [];
  const { protocol, host } = new URL(supabaseUrl);
  return [`${protocol === "http:" ? "ws" : "wss"}://${host}`];
}

/**
 * Build the Content-Security-Policy value.
 *
 * - script-src keeps 'unsafe-inline' because Next.js injects inline bootstrap scripts, and a per-request nonce would
 *   make every page dynamic. Even so the policy still blocks scripts from other origins, and eval in production.
 * - img-src allows data: and blob: for avatars and the camera preview, which are stored as data URLs.
 * - frame-ancestors 'none' stops other sites embedding the app in a frame (clickjacking).
 */
export function buildContentSecurityPolicy({
  isDevelopment,
  supabaseUrl,
}: Pick<SecurityHeaderOptions, "isDevelopment" | "supabaseUrl">): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", ...(isDevelopment ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:"],
    "font-src": ["'self'", "data:"],
    "connect-src": ["'self'", ...CONNECT_SOURCES, ...realtimeSource(supabaseUrl), ...(isDevelopment ? ["ws:", "wss:"] : [])],
    "media-src": ["'self'", "blob:"],
    "worker-src": ["'self'"],
    "manifest-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };

  const policy = Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(" ")}`)
    .join("; ");
  // Browsers only honour upgrade-insecure-requests when it is enforced, and it breaks plain-http local development.
  return isDevelopment ? policy : `${policy}; upgrade-insecure-requests`;
}

export function buildSecurityHeaders(options: SecurityHeaderOptions): SecurityHeader[] {
  return [
    {
      key: options.reportOnly ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy",
      value: buildContentSecurityPolicy(options),
    },
    // Older browsers ignore frame-ancestors, so keep the legacy header too.
    { key: "X-Frame-Options", value: "DENY" },
    // Stop the browser guessing a file's type, so an uploaded text file is never run as a script.
    { key: "X-Content-Type-Options", value: "nosniff" },
    // Do not leak full URLs, which can contain ids, to other sites.
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // Only this site may use the camera (diary photos) and location (weather). Microphone is never needed.
    { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=(), payment=(), usb=()" },
    // Browsers remember to use https for two years. Vercel sends this too, so this only covers other hosting.
    ...(options.isDevelopment ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
  ];
}
