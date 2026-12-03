import crypto from "crypto";

/**
 * Mobile tokens expire after 7 days. They cannot be revoked one by one (only by changing the password, which bumps
 * tokenVersion), so a stolen token stays usable until it expires. A shorter life limits that window.
 */
const MOBILE_TOKEN_TTL_SEC = 7 * 24 * 60 * 60;
const HEADER = { alg: "HS256", typ: "JWT" } as const;
/** Who issued the token and who it is for. A token minted for something else with the same secret is not accepted. */
const ISSUER = "little-star";
const AUDIENCE = "little-star-mobile";

/** Mobile token claims. tokenVersion matches User.tokenVersion at signing and increments on password change. */
export interface MobileTokenClaims {
  userId: string;
  tokenVersion: number;
}

/**
 * Signing secret. MOBILE_TOKEN_SECRET keeps mobile tokens separate from NextAuth's own cookies, so the two cannot be
 * confused with each other and rotating one does not break the other. Without it the NextAuth secret is used, so
 * existing deployments and the tokens already issued keep working until the new variable is set.
 */
function getSecret(): string {
  const secret = process.env.MOBILE_TOKEN_SECRET || process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET;
  if (!secret) throw new Error("MOBILE_TOKEN_SECRET (hoặc NEXTAUTH_SECRET) chưa được cấu hình.");
  return secret;
}

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const decode = (part: string): unknown => JSON.parse(Buffer.from(part, "base64url").toString("utf-8"));
const sign = (data: string) => crypto.createHmac("sha256", getSecret()).update(data).digest("base64url");

/** Sign a mobile token with HS256 and a 7-day expiration. */
export function signMobileToken(userId: string, tokenVersion = 0): string {
  const now = Math.floor(Date.now() / 1000);
  const header = encode(HEADER);
  const payload = encode({
    iss: ISSUER,
    aud: AUDIENCE,
    sub: userId,
    tv: tokenVersion,
    iat: now,
    exp: now + MOBILE_TOKEN_TTL_SEC,
  });
  return `${header}.${payload}.${sign(`${header}.${payload}`)}`;
}

/** Check the mobile token signature, algorithm and expiration. Return the claims or null for an invalid token. */
export function verifyMobileToken(token: string): MobileTokenClaims | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [header, payload, signature] = parts;

    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(sign(`${header}.${payload}`));
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;

    const { alg } = decode(header) as { alg?: unknown };
    if (alg !== HEADER.alg) return null;

    const data = decode(payload) as { sub?: unknown; tv?: unknown; exp?: unknown; iss?: unknown; aud?: unknown };
    if (typeof data.exp !== "number" || data.exp < Math.floor(Date.now() / 1000)) return null;
    if (typeof data.sub !== "string") return null;
    // Tokens issued before iss/aud existed carry neither, and stay valid until they expire (at most 30 days of the old
    // life). A token that names a different issuer or audience was made for something else and is refused.
    if (data.iss !== undefined && data.iss !== ISSUER) return null;
    if (data.aud !== undefined && data.aud !== AUDIENCE) return null;
    // Treat tokens issued before the tv claim existed as version zero.
    return { userId: data.sub, tokenVersion: typeof data.tv === "number" ? data.tv : 0 };
  } catch {
    return null;
  }
}
