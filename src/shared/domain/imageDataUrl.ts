export const IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type ImageMimeType = (typeof IMAGE_MIME_TYPES)[number];

/** First bytes of each allowed format. A data URL's declared type is only a claim, the bytes are the proof. */
function detectImageType(bytes: Uint8Array): ImageMimeType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  // WebP is a RIFF container: "RIFF" <size> "WEBP".
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

/**
 * Decode a base64 data URL such as "data:image/jpeg;base64,...." into bytes.
 * Returns null unless it is strictly valid base64 whose bytes really are a JPEG, PNG or WebP that matches the
 * declared type, so arbitrary text cannot be stored or served as an image.
 */
export function parseImageDataUrl(value: string): { contentType: ImageMimeType; bytes: Buffer } | null {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) return null;
  const [, declared, payload] = match;
  if (payload.length % 4 !== 0) return null;

  const bytes = Buffer.from(payload, "base64");
  if (bytes.length === 0) return null;
  const detected = detectImageType(bytes);
  if (detected !== declared) return null;
  return { contentType: detected, bytes };
}
