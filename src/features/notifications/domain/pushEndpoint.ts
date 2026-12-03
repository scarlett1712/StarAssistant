/**
 * Which push endpoints the server is willing to send to.
 *
 * A browser's PushSubscription endpoint is a URL on its vendor's push service, and the server later POSTs to it. If
 * the endpoint were accepted as-is, a signed-in user could register any address (an internal service, a cloud
 * metadata address, a host that never answers) and make the server contact it: server-side request forgery, and a
 * slow host would stall delivery of everyone's reminders. So only the known push services are allowed.
 */

/** Exact host names. */
const ALLOWED_HOSTS = new Set([
  "fcm.googleapis.com", // Chrome, Edge, Opera, Brave and other Chromium browsers.
  "updates.push.services.mozilla.com", // Firefox.
  "web.push.apple.com", // Safari.
]);

/** Host suffixes, for services that issue a per-region or per-device sub-domain. */
const ALLOWED_HOST_SUFFIXES = [
  ".push.services.mozilla.com", // Firefox sub-domains.
  ".push.apple.com", // Safari / iOS, such as 17.push.apple.com.
  ".notify.windows.com", // Windows Notification Service, used by older Edge.
];

/** A subscription's public key is an uncompressed P-256 point, and its auth secret is 16 random bytes. */
export const P256DH_BYTES = 65;
export const AUTH_SECRET_BYTES = 16;
/** More than this many devices for one account is almost certainly abuse, not a person with many browsers. */
export const MAX_SUBSCRIPTIONS_PER_USER = 10;
/** Real endpoints are a few hundred characters. */
export const MAX_ENDPOINT_LENGTH = 2048;

/** True when the endpoint is an https URL on a known push service, with no credentials or custom port. */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  if (endpoint.length === 0 || endpoint.length > MAX_ENDPOINT_LENGTH) return false;

  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }

  if (url.protocol !== "https:") return false;
  // Credentials in the URL, or a non-default port, are how an allowed-looking host gets redirected somewhere else.
  if (url.username || url.password) return false;
  if (url.port && url.port !== "443") return false;

  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (ALLOWED_HOSTS.has(host)) return true;
  return ALLOWED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

/** Decode a base64url string to its byte length, or null if it is not valid base64url. */
export function base64UrlByteLength(value: string): number | null {
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(value)) return null;
  return Buffer.from(value, "base64url").length;
}

/** The subscription keys have the exact sizes the Web Push protocol defines. */
export function hasValidPushKeys(keys: { p256dh: string; auth: string }): boolean {
  return base64UrlByteLength(keys.p256dh) === P256DH_BYTES && base64UrlByteLength(keys.auth) === AUTH_SECRET_BYTES;
}
