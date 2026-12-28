import { describe, expect, it } from "vitest";
import { applySentMessage, mergeServerMessages, type ChatMsg } from "./chatMessages";

const message = (id: string, content = id, over: Partial<ChatMsg> = {}): ChatMsg => ({
  id, conversationId: "c1", senderId: "me", senderType: "USER", content, createdAt: "2026-12-28T00:00:00Z", ...over,
});
const ids = (messages: ChatMsg[]) => messages.map(({ id }) => id);

describe("mergeServerMessages", () => {
  it("keeps a message that is still being sent", () => {
    expect(ids(mergeServerMessages([message("1"), message("temp-a", "hi")], [message("1")], "c1"))).toEqual(["1", "temp-a"]);
  });

  it("drops the temporary copy once the server has the message", () => {
    expect(ids(mergeServerMessages([message("1"), message("temp-a", "hi")], [message("1"), message("2", "hi")], "c1"))).toEqual(["1", "2"]);
  });

  it("does not confuse a new message with an older one or another person's with the same text", () => {
    const shown = [message("1", "hi"), message("temp-a", "hi")];
    expect(ids(mergeServerMessages(shown, [message("1", "hi"), message("2", "hi", { senderId: "b" })], "c1"))).toEqual(["1", "2", "temp-a"]);
  });

  it("drops one temporary copy for each arrival", () => {
    const shown = [message("temp-a", "hi"), message("temp-b", "hi")];
    expect(ids(mergeServerMessages(shown, [message("1", "hi")], "c1"))).toEqual(["1", "temp-b"]);
  });

  it("leaves out messages being sent to another conversation", () => {
    expect(ids(mergeServerMessages([message("temp-a")], [message("9", "x", { conversationId: "c2" })], "c2"))).toEqual(["9"]);
  });
});

describe("applySentMessage", () => {
  it("replaces the temporary message in place and adds the answer", () => {
    expect(ids(applySentMessage([message("temp-a"), message("3")], "temp-a", [message("2"), message("ai")]))).toEqual(["2", "3", "ai"]);
  });

  it("adds nothing twice when a refresh already brought the messages", () => {
    expect(ids(applySentMessage([message("2"), message("ai")], "temp-a", [message("2"), message("ai")]))).toEqual(["2", "ai"]);
    expect(ids(applySentMessage([message("2"), message("temp-a")], "temp-a", [message("2")]))).toEqual(["2"]);
  });
});
