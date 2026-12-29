import { describe, expect, it } from "vitest";
import { chatImageUrl, encodeChatImage, previewChatMessage, replaceChatImageWithUrl, splitChatImage } from "./chatImage";

const SAMPLE_IMG = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";

describe("chatImage", () => {
  it("encodes and splits image with caption", () => {
    const encoded = encodeChatImage("Ảnh bữa trưa", SAMPLE_IMG);
    expect(splitChatImage(encoded)).toEqual({ imageDataUrl: SAMPLE_IMG, text: "Ảnh bữa trưa" });
  });

  it("encodes and splits image without caption", () => {
    const encoded = encodeChatImage("", SAMPLE_IMG);
    expect(splitChatImage(encoded)).toEqual({ imageDataUrl: SAMPLE_IMG, text: "" });
  });

  it("leaves plain text untouched", () => {
    expect(splitChatImage("Xin chào")).toEqual({ imageDataUrl: null, text: "Xin chào" });
  });

  it("replaces embedded base64 with cached message image URL", () => {
    const msg = { id: "m1", conversationId: "c1", content: encodeChatImage("Chào", SAMPLE_IMG) };
    const replaced = replaceChatImageWithUrl(msg);
    const url = chatImageUrl("c1", "m1");
    expect(url).toBe("/api/conversations/c1/messages/m1/image");
    expect(splitChatImage(replaced.content)).toEqual({ imageDataUrl: url, text: "Chào" });
  });

  it("formats previews cleanly without leaking base64 or URL", () => {
    expect(previewChatMessage(encodeChatImage("", SAMPLE_IMG))).toBe("📷 Hình ảnh");
    expect(previewChatMessage(encodeChatImage("Đẹp quá", SAMPLE_IMG))).toBe("📷 Đẹp quá");
    expect(previewChatMessage("Hello world")).toBe("Hello world");
  });
});
