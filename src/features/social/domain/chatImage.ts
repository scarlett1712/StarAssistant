const IMAGE_PREFIX = "[[IMG:";
const IMAGE_SUFFIX = "]]";

/** Encode an optional validated image data URL together with a caption into Message.content. */
export function encodeChatImage(content: string, imageDataUrl?: string | null): string {
  const trimmed = content.trim();
  if (!imageDataUrl) return trimmed;
  return trimmed ? `${IMAGE_PREFIX}${imageDataUrl}${IMAGE_SUFFIX}\n${trimmed}` : `${IMAGE_PREFIX}${imageDataUrl}${IMAGE_SUFFIX}`;
}

/** Split a Message.content string into an optional image data URL and text caption. */
export function splitChatImage(content: string): { imageDataUrl: string | null; text: string } {
  if (!content.startsWith(IMAGE_PREFIX)) return { imageDataUrl: null, text: content };
  const end = content.indexOf(IMAGE_SUFFIX, IMAGE_PREFIX.length);
  if (end === -1) return { imageDataUrl: null, text: content };
  const url = content.slice(IMAGE_PREFIX.length, end);
  if (!/^data:image\/(?:jpeg|png|webp);base64,/.test(url)) return { imageDataUrl: null, text: content };
  const rest = content.slice(end + IMAGE_SUFFIX.length).replace(/^\n/, "");
  return { imageDataUrl: url, text: rest };
}

/** Human-readable preview for conversation lists and push notifications. */
export function previewChatMessage(content: string, maxLength = 80): string {
  const { imageDataUrl, text } = splitChatImage(content);
  const label = imageDataUrl ? (text ? `📷 ${text}` : "📷 Hình ảnh") : text;
  return label.length > maxLength ? `${label.slice(0, maxLength)}…` : label;
}
