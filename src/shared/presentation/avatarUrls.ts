import { createHash } from "node:crypto";
import { userAvatarUrl } from "@/shared/config/routes";

/** Changes whenever the picture does, so a browser can keep each version for good. */
export const avatarVersion = (dataUrl: string) => createHash("sha256").update(dataUrl).digest("hex").slice(0, 16);

/** The address of a stored avatar. Anything that is not an embedded picture is returned unchanged. */
export function toAvatarUrl(userId: string, image: string | null | undefined) {
  return image?.startsWith("data:image/") ? userAvatarUrl(userId, avatarVersion(image)) : image;
}

/** The mobile app signs in with a bearer token and expects avatars embedded in the response, as they always were. */
export const wantsEmbeddedAvatars = (req: Request) => /^Bearer\s/i.test(req.headers.get("authorization") ?? "");

/**
 * Replace every embedded avatar in a response with its address. An avatar is about 22 KB of base64 and the same person
 * appears many times in a list, so embedding made up nearly all of the size. Users are recognized by `id` and `image`.
 */
export function withAvatarUrls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withAvatarUrls);
  // Dates and other class instances have their own JSON form.
  if (value === null || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) return value;

  const result = Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, withAvatarUrls(entry)]));
  if (typeof result.id === "string" && typeof result.image === "string") {
    result.image = toAvatarUrl(result.id, result.image);
  }
  return result;
}
