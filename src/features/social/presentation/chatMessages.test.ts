import { describe, expect, it } from "vitest";
import { isChatMessage, lastSeqWithoutGap, mergeMessages, newestSeq, type ChatMsg } from "./chatMessages";

const saved = (seq: number, over: Partial<ChatMsg> = {}): ChatMsg => ({
  id: `m${seq}`, conversationId: "c1", senderId: "me", senderType: "USER", content: "hi", createdAt: "2026-12-28T00:00:00Z", seq, ...over,
});
const sending = (clientId: string): ChatMsg => ({ ...saved(0), id: clientId, clientId, seq: undefined, status: "sending" });
const ids = (messages: ChatMsg[]) => messages.map(({ id }) => id);

describe("mergeMessages", () => {
  it("orders messages by number and shows each one once", () => {
    expect(ids(mergeMessages([saved(1), saved(3)], [saved(3), saved(2)]))).toEqual(["m1", "m2", "m3"]);
  });

  it("keeps a message that is still being sent at the end", () => {
    expect(ids(mergeMessages([saved(1), sending("a")], [saved(2)]))).toEqual(["m1", "m2", "a"]);
  });

  it("replaces the message being sent with its saved copy, and only that one, even when the text is the same", () => {
    expect(ids(mergeMessages([sending("a"), sending("b")], [saved(1, { clientId: "a" })]))).toEqual(["m1", "b"]);
    expect(ids(mergeMessages([sending("a")], [saved(1, { clientId: null })]))).toEqual(["m1", "a"]);
  });
});

it("finds where messages are missing", () => {
  expect(lastSeqWithoutGap([])).toBe(0);
  expect(lastSeqWithoutGap([sending("a")])).toBe(0);
  expect(lastSeqWithoutGap([saved(51), saved(52), sending("a")])).toBe(52);
  expect(lastSeqWithoutGap([saved(51), saved(52), saved(54)])).toBe(52);
  expect(newestSeq([saved(51), saved(54), sending("a")])).toBe(54);
});

it("refuses events that are not a complete message", () => {
  expect(isChatMessage(saved(1))).toBe(true);
  for (const value of [null, "x", {}, { ...saved(1), seq: undefined }, { ...saved(1), content: { a: 1 } }]) expect(isChatMessage(value)).toBe(false);
});
