import { conversationMessageImageUrl } from "@/shared/config/routes";

const IMAGE_PREFIX = "[[IMG:";
const IMAGE_SUFFIX = "]]";
const EMBEDDED_IMAGE_RE = /^data:image\/(?:jpeg|png|webp);base64,/;
const URL_IMAGE_RE = /^\/api\/conversations\/[^/\s]+\/messages\/[^/\s]+\/image$/;

/** Cached URL serving the binary image for one chat message. */
export const chatImageUrl = (conversationId: string, messageId: string) =>
  conversationMessageImageUrl(conversationId, messageId);

/** Encode an optional validated image data URL together with a caption into Message.content. */
export function encodeChatImage(content: string, imageDataUrl?: string | null): string {
  const trimmed = content.trim();
  if (!imageDataUrl) return trimmed;
  return trimmed ? `${IMAGE_PREFIX}${imageDataUrl}${IMAGE_SUFFIX}\n${trimmed}` : `${IMAGE_PREFIX}${imageDataUrl}${IMAGE_SUFFIX}`;
}

/** Split a Message.content string into an optional image URL (data URL or cached API URL) and text caption. */
export function splitChatImage(content: string): { imageDataUrl: string | null; text: string } {
  if (typeof content !== "string" || !content.startsWith(IMAGE_PREFIX)) {
    return { imageDataUrl: null, text: content };
  }
  const end = content.indexOf(IMAGE_SUFFIX, IMAGE_PREFIX.length);
  if (end === -1) return { imageDataUrl: null, text: content };
  const src = content.slice(IMAGE_PREFIX.length, end);
  if (!EMBEDDED_IMAGE_RE.test(src) && !URL_IMAGE_RE.test(src)) return { imageDataUrl: null, text: content };
  const rest = content.slice(end + IMAGE_SUFFIX.length).replace(/^\n/, "");
  return { imageDataUrl: src, text: rest };
}

/** Replace an embedded base64 chat image in a message with its cached URL so JSON and Realtime stay small. */
export function replaceChatImageWithUrl<T extends { id: string; conversationId: string; content: string }>(
  message: T,
): T {
  const { imageDataUrl, text } = splitChatImage(message.content);
  if (!imageDataUrl || !EMBEDDED_IMAGE_RE.test(imageDataUrl)) return message;
  const url = chatImageUrl(message.conversationId, message.id);
  const content = text ? `${IMAGE_PREFIX}${url}${IMAGE_SUFFIX}\n${text}` : `${IMAGE_PREFIX}${url}${IMAGE_SUFFIX}`;
  return { ...message, content };
}

/** Human-readable preview for conversation lists and push notifications. */
export function previewChatMessage(content: string, maxLength = 80): string {
  const { imageDataUrl, text } = splitChatImage(content);
  const label = imageDataUrl ? (text ? `📷 ${text}` : "📷 Hình ảnh") : text;
  return label.length > maxLength ? `${label.slice(0, maxLength)}…` : label;
}
