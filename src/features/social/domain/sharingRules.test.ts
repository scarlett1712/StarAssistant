import { describe, expect, it } from "vitest";
import { byLatestActivity, uniqueDirectConversations, unreadCount, type ListedConversation } from "./conversationList";
import { visibleMeal, visibleTransaction, type PhotoWithHiddenFields } from "./photoPrivacy";
import { effectiveShareLevel, toSharedEvents, type ShareableEvent } from "./sharedEvent";

const day = (n: number) => new Date(Date.UTC(2026, 11, n));

describe("photoPrivacy", () => {
  const photo: PhotoWithHiddenFields = {
    hideMealCalories: true,
    hideTransactionAmount: true,
    meal: { id: "m", mealName: "Phở", calories: 400, note: null },
    transaction: { id: "t", type: "EXPENSE", amount: 50_000, note: null },
  };

  it("ẩn calo và số tiền với người khác, nhưng chủ ảnh vẫn thấy", () => {
    expect(visibleMeal(photo, false)?.calories).toBeNull();
    expect(visibleTransaction(photo, false)?.amount).toBeNull();
    expect(visibleMeal(photo, true)?.calories).toBe(400);
    expect(visibleTransaction(photo, true)?.amount).toBe(50_000);
  });

  it("cho người khác thấy khi chủ ảnh không ẩn", () => {
    const open = { ...photo, hideMealCalories: false, hideTransactionAmount: false };
    expect(visibleMeal(open, false)?.calories).toBe(400);
    expect(visibleTransaction(open, false)?.amount).toBe(50_000);
  });
});

describe("sharedEvent", () => {
  const event = (visibility: ShareableEvent["visibility"]): ShareableEvent => ({
    id: visibility, title: "Khám bệnh", description: "Riêng tư", startAt: day(1), endAt: day(1), allDay: false, color: "red", visibility,
  });

  it("ưu tiên cài đặt của sự kiện, nếu không thì theo quyền đã cấp", () => {
    expect(effectiveShareLevel("FULL", "NONE")).toBe("FULL");
    expect(effectiveShareLevel("BUSY_ONLY", "FULL")).toBe("BUSY_ONLY");
    expect(effectiveShareLevel("DEFAULT", "BUSY_ONLY")).toBe("BUSY_ONLY");
  });

  it("bỏ sự kiện không chia sẻ và không lộ nội dung sự kiện chỉ báo bận", () => {
    const shared = toSharedEvents(
      [event("DEFAULT"), event("BUSY_ONLY"), event("FULL")],
      ({ visibility }) => effectiveShareLevel(visibility, "NONE"),
      "gray",
    );
    expect(shared.map(({ id, title, description, color }) => ({ id, title, description, color }))).toEqual([
      { id: "BUSY_ONLY", title: "Bận", description: null, color: "gray" },
      { id: "FULL", title: "Khám bệnh", description: "Riêng tư", color: "red" },
    ]);
  });
});

describe("conversationList", () => {
  const conversation = (id: string, over: Partial<ListedConversation> = {}): ListedConversation => ({
    id, type: "DIRECT", updatedAt: day(1), lastSeq: 0, members: [{ userId: "me", lastReadSeq: 3 }, { userId: "bạn", lastReadSeq: 0 }], lastMessage: null, ...over,
  });

  it("chỉ giữ một cuộc trò chuyện riêng cho mỗi người, giữ mọi nhóm", () => {
    const list = [conversation("1"), conversation("2"), conversation("3", { type: "GROUP" }), conversation("4", { type: "GROUP" })];
    expect(uniqueDirectConversations(list, "me").map((c) => c.id)).toEqual(["1", "3", "4"]);
  });

  it("đếm tin chưa đọc bằng số thứ tự", () => {
    expect(unreadCount(conversation("1", { lastSeq: 5 }), "me")).toBe(2);
    expect(unreadCount(conversation("1", { lastSeq: 3 }), "me")).toBe(0);
    expect(unreadCount(conversation("1"), "me")).toBe(0);
    expect(unreadCount(conversation("1", { lastSeq: 5 }), "người ngoài")).toBe(0);
  });

  it("xếp hoạt động mới nhất lên đầu", () => {
    const list = [conversation("cũ"), conversation("mới", { lastMessage: { createdAt: day(9) } }), conversation("giữa", { updatedAt: day(5) })];
    expect(list.sort(byLatestActivity).map((c) => c.id)).toEqual(["mới", "giữa", "cũ"]);
  });
});
