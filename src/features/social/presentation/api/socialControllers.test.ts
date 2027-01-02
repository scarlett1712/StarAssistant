import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/shared/presentation/requireUser", () => ({ requireUserId: vi.fn(async () => ({ userId: "me", response: null })) }));
vi.mock("@/shared/infrastructure/webpush", () => ({ sendPushToUser: vi.fn(async () => ({})) }));
vi.mock("@/shared/infrastructure/supabaseRealtime", () => ({
  broadcastSupabaseEvents: vi.fn(async () => undefined),
  isRealtimeConfigured: vi.fn(() => true),
}));
vi.mock("@/shared/infrastructure/sharedRateLimiter", () => ({ checkSharedRateLimit: vi.fn(async () => ({ success: true })) }));
vi.mock("@/shared/infrastructure/llmGateway", () => ({ postChatCompletion: vi.fn() }));
vi.mock("@/features/friends/application/friendUseCases", () => ({ getAcceptedFriendIds: vi.fn(async () => ["b", "c"]), countIncomingRequests: vi.fn(async () => 0) }));
vi.mock("../../infrastructure/conversationRepository", () => ({
  conversationRepository: {
    findUserConversations: vi.fn(async () => []),
    countUnreadConversations: vi.fn(async () => 0),
    findDirectConversation: vi.fn(async () => null),
    createConversation: vi.fn(async (data: object) => ({ id: "conv", ...data })),
    findConversationMeta: vi.fn(async () => ({ id: "c1", type: "GROUP", members: [{ userId: "me" }, { userId: "b" }, { userId: "c" }] })),
    findConversationMember: vi.fn(async () => ({ id: "membership", lastReadSeq: 1 })),
    listConversationMembers: vi.fn(async () => [{ userId: "me" }, { userId: "b" }, { userId: "c" }]),
    listConversationMessages: vi.fn(async () => [{ id: "m1", seq: 1 }]),
    listRecentConversationMessages: vi.fn(async () => []),
    markRead: vi.fn(async () => undefined),
    saveMessage: vi.fn(async (data: object) => ({
      status: "saved",
      isNew: true,
      memberIds: ["me", "b", "c"],
      message: { id: "msg", seq: 2, senderType: "USER", ...data, sender: { id: "me", name: "Mai", username: null, image: "data:image/jpeg;base64,/9j/" } },
    })),
    createAssistantMessage: vi.fn(async (conversationId: string, content: string) => ({
      id: "ai", seq: 3, conversationId, senderId: null, senderType: "AI", content, sender: null,
    })),
  },
}));
vi.mock("../../infrastructure/groupExpenseRepository", () => ({
  groupExpenseRepository: {
    listGroupExpenses: vi.fn(async () => []),
    createGroupExpense: vi.fn(async (data: object) => ({ id: "expense", ...data })),
    findGroupExpenseShare: vi.fn(async () => null),
    updateGroupExpenseShare: vi.fn(async (id: string, settled: boolean) => ({ id, settled })),
  },
}));
vi.mock("../../infrastructure/sharedCalendarRepository", () => ({
  sharedCalendarRepository: {
    getCalendarShareRules: vi.fn(async () => [["out"], ["in"]]),
    getCalendarShareRule: vi.fn(async () => null),
    upsertCalendarShareRule: vi.fn(async () => ({ id: "rule" })),
    findSharedCalendarEvents: vi.fn(async () => []),
    findBusyTasks: vi.fn(async () => []),
    findEventInvites: vi.fn(async () => []),
    countPendingEventInvites: vi.fn(async () => 0),
    findOwnedEvent: vi.fn(async () => ({ id: "event", title: "Họp" })),
    createEventInvites: vi.fn(async () => []),
    findEventInvite: vi.fn(async () => null),
    updateEventInviteStatus: vi.fn(async (id: string, status: string) => ({ id, status })),
  },
}));
vi.mock("../../infrastructure/sharedDiaryRepository", () => ({
  sharedDiaryRepository: {
    findOwnPhotos: vi.fn(async () => []),
    findFeedPhotos: vi.fn(async () => []),
    findFriendVisiblePhotos: vi.fn(async () => []),
    findOwnedPhoto: vi.fn(async () => null),
    updatePhotoShare: vi.fn(async () => ({ id: "photo" })),
  },
}));
vi.mock("../../infrastructure/userSummaryRepository", () => ({
  userSummaryRepository: { findUserSummary: vi.fn(async (id: string) => ({ id })) },
}));

import { countIncomingRequests } from "@/features/friends/application/friendUseCases";
import { postChatCompletion } from "@/shared/infrastructure/llmGateway";
import { checkSharedRateLimit } from "@/shared/infrastructure/sharedRateLimiter";
import { broadcastSupabaseEvents } from "@/shared/infrastructure/supabaseRealtime";
import { userTopic } from "@/shared/infrastructure/userEvents";
import { sendPushToUser } from "@/shared/infrastructure/webpush";
import { conversationRepository } from "../../infrastructure/conversationRepository";
import { groupExpenseRepository } from "../../infrastructure/groupExpenseRepository";
import { sharedCalendarRepository } from "../../infrastructure/sharedCalendarRepository";
import { sharedDiaryRepository } from "../../infrastructure/sharedDiaryRepository";
import { getConversations, getMessages, postConversation, postMessage, postRead } from "./conversationController";
import { GET as getProfile } from "./friendProfileController";
import * as expenses from "./groupExpenseController";
import { getFriendsCalendar, getInvites, patchInvite, postInvites, putShareRule } from "./sharedCalendarController";
import { GET as getTopic } from "./realtimeController";
import { GET as getBadge } from "./socialBadgeController";
import { getFeed, patchPhotoShare } from "./sharedDiaryController";

type Handler = (req: NextRequest) => Promise<Response>;

async function send(handler: Handler, path: string, body?: unknown) {
  const init = body === undefined ? undefined : { method: "POST", body: JSON.stringify(body) };
  const response = await handler(new NextRequest(`http://app.test/api/${path}`, init));
  return { status: response.status, data: await response.json() };
}

const at = (hour: number) => new Date(Date.UTC(2026, 11, 5, hour));
const calendarEvent = (visibility: string) => ({
  id: visibility, title: "Khám bệnh", description: "Riêng", startAt: at(1), endAt: at(2), allDay: false, color: "red", visibility,
});
const photoOf = (userId: string) => ({
  id: `photo-${userId}`, userId, dateKey: "2026-12-05", takenAt: at(1), caption: null, hideMealCalories: true, hideTransactionAmount: true,
  meal: { id: "meal", mealName: "Phở", calories: 400, note: null },
  transaction: { id: "tx", type: "EXPENSE", amount: 50_000, note: null },
});

beforeEach(() => vi.clearAllMocks());

describe("social badge", () => {
  it("cộng lời mời kết bạn, lời mời lịch và cuộc trò chuyện chưa đọc", async () => {
    vi.mocked(countIncomingRequests).mockResolvedValueOnce(2);
    vi.mocked(sharedCalendarRepository.countPendingEventInvites).mockResolvedValueOnce(3);
    vi.mocked(conversationRepository.countUnreadConversations).mockResolvedValueOnce(1);
    expect((await send(getBadge, "friends/badge")).data).toEqual({ count: 6 });
  });
});

describe("conversations", () => {
  it("trả tin cuối và trạng thái chưa đọc", async () => {
    vi.mocked(conversationRepository.findUserConversations).mockResolvedValueOnce([
      { id: "1", type: "GROUP", updatedAt: at(1), lastSeq: 7, members: [{ userId: "me", lastReadSeq: 5 }], lastMessage: { id: "m", createdAt: at(2) } },
    ] as never);
    const { data } = await send(getConversations, "conversations");
    expect(data[0]).toMatchObject({ id: "1", unreadCount: 2, hasUnread: true, lastMessage: { id: "m" } });
  });

  it("thay ảnh đại diện nhúng bằng địa chỉ ảnh", async () => {
    vi.mocked(conversationRepository.findUserConversations).mockResolvedValueOnce([
      { id: "1", type: "GROUP", updatedAt: at(1), lastSeq: 0, members: [{ userId: "b", lastReadSeq: 0, user: { id: "b", image: "data:image/jpeg;base64,/9j/" } }], lastMessage: null },
    ] as never);
    const { data } = await send(getConversations, "conversations");
    expect(data[0].members[0].user.image).toMatch(/^\/api\/users\/b\/avatar\?v=/);
  });

  it("dùng lại cuộc trò chuyện riêng đã có", async () => {
    vi.mocked(conversationRepository.findDirectConversation).mockResolvedValueOnce({ id: "old" } as never);
    expect((await send(postConversation, "conversations", { type: "DIRECT", memberIds: ["b"] })).data).toEqual({ id: "old" });
    expect(conversationRepository.createConversation).not.toHaveBeenCalled();
  });

  it("chỉ thêm bạn bè, và nhóm cần ít nhất hai người khác", async () => {
    expect((await send(postConversation, "conversations", { type: "DIRECT", memberIds: ["stranger"] })).status).toBe(400);
    expect((await send(postConversation, "conversations", { type: "GROUP", memberIds: ["b", "b", "me"] })).status).toBe(400);
    const { data } = await send(postConversation, "conversations", { type: "GROUP", memberIds: ["b", "c", "stranger"] });
    expect(data).toMatchObject({ title: "Nhóm bạn mới", createdBy: "me", peerIds: ["b", "c"] });
  });

  it("người ngoài nhận 404 dù nội dung gửi lên sai", async () => {
    vi.mocked(conversationRepository.findConversationMember).mockResolvedValue(null);
    expect((await send(getMessages, "conversations/c1/messages")).status).toBe(404);
    expect((await send(postMessage, "conversations/c1/messages", {})).status).toBe(404);
    vi.mocked(conversationRepository.findConversationMember).mockResolvedValue({ id: "membership", lastReadSeq: 1 } as never);
    vi.mocked(conversationRepository.findConversationMeta).mockResolvedValueOnce({ id: "c1", type: "GROUP", members: [{ userId: "b" }] } as never);
    expect((await send(postMessage, "conversations/c1/messages", { content: "hi" })).status).toBe(404);
    vi.mocked(conversationRepository.findConversationMember).mockResolvedValue(null);
    expect((await send(expenses.POST, "conversations/c1/expenses", {})).status).toBe(404);
    vi.mocked(conversationRepository.findConversationMember).mockResolvedValue({ id: "membership", lastReadSeq: 1 } as never);
    expect((await send(postMessage, "conversations/c1/messages", {})).status).toBe(400);
  });

  it("đọc tin nhắn thì đánh dấu đã đọc tới tin mới nhất, và không ghi khi không có gì mới", async () => {
    vi.mocked(conversationRepository.listConversationMessages).mockResolvedValueOnce([{ seq: 4 }, { seq: 5 }] as never);
    expect((await send(getMessages, "conversations/c1/messages")).data).toHaveLength(2);
    expect(conversationRepository.markRead).toHaveBeenCalledExactlyOnceWith("c1", "me", 5);
    await send(getMessages, "conversations/c1/messages");
    vi.mocked(conversationRepository.listConversationMessages).mockResolvedValueOnce([]);
    await send(getMessages, "conversations/c1/messages?after=1");
    expect(conversationRepository.markRead).toHaveBeenCalledTimes(1);
  });

  it("chỉ tải phần được yêu cầu, và từ chối tham số sai", async () => {
    await send(getMessages, "conversations/c1/messages?after=12");
    expect(conversationRepository.listConversationMessages).toHaveBeenLastCalledWith("c1", { after: 12, take: 150 });
    await send(getMessages, "conversations/c1/messages?before=9&limit=50");
    expect(conversationRepository.listConversationMessages).toHaveBeenLastCalledWith("c1", { before: 9, take: 50 });
    expect((await send(getMessages, "conversations/c1/messages?after=x")).status).toBe(400);
    expect((await send(getMessages, "conversations/c1/messages?limit=9999")).status).toBe(400);
  });

  it("ghi nhận đã đọc tin đến qua kênh trực tiếp", async () => {
    expect((await send(postRead, "conversations/c1/read", { seq: 8 })).status).toBe(200);
    expect(conversationRepository.markRead).toHaveBeenCalledWith("c1", "me", 8);
    expect((await send(postRead, "conversations/c1/read", {})).status).toBe(400);
  });

  const path = "conversations/c1/messages";

  it("trả lời người gửi mà không chờ Supabase", async () => {
    vi.mocked(broadcastSupabaseEvents).mockReturnValueOnce(new Promise(() => undefined));
    expect((await send(postMessage, path, { content: "hi" })).data.message.content).toBe("hi");
  });

  it("đẩy nội dung tin tới kênh riêng của từng thành viên, không kèm ảnh đại diện", async () => {
    await send(postMessage, path, { content: "hi" });
    const events = vi.mocked(broadcastSupabaseEvents).mock.calls[0][0];
    expect(events.map(({ topic }) => topic)).toEqual([...["me", "b", "c"].map((id) => userTopic(id).topic), "conversation:c1"]);
    expect(events[1].payload).toMatchObject({ message: { content: "hi", seq: 2, sender: { id: "me", name: "Mai" } } });
    expect(JSON.stringify(events[1])).not.toContain("base64");
  });

  it("gửi lại cùng một tin thì không báo và không hỏi AI lần nữa", async () => {
    vi.mocked(conversationRepository.saveMessage).mockResolvedValueOnce({
      status: "saved", isNew: false, memberIds: ["me", "b"], message: { id: "msg", content: "@star hi" },
    } as never);
    expect((await send(postMessage, path, { content: "@star hi", clientId: "x" })).data.message.id).toBe("msg");
    expect(broadcastSupabaseEvents).not.toHaveBeenCalled();
    expect(sendPushToUser).not.toHaveBeenCalled();
    expect(conversationRepository.createAssistantMessage).not.toHaveBeenCalled();
  });

  it("hai yêu cầu trùng chạy cùng lúc thì yêu cầu thua nhận lại tin đã lưu", async () => {
    vi.mocked(conversationRepository.saveMessage).mockRejectedValueOnce(new Error("unique"));
    expect((await send(postMessage, path, { content: "hi", clientId: "x" })).status).toBe(200);
    expect(conversationRepository.saveMessage).toHaveBeenCalledTimes(2);
  });

  it("báo 429 khi gửi quá nhanh", async () => {
    vi.mocked(conversationRepository.saveMessage).mockResolvedValueOnce({ status: "limited" });
    expect((await send(postMessage, path, { content: "hi" })).status).toBe(429);
    expect(broadcastSupabaseEvents).not.toHaveBeenCalled();
  });

  it("gửi tin báo cho thành viên khác và không gọi AI khi không được nhắc", async () => {
    const { data } = await send(postMessage, path, { content: "x".repeat(90) });
    expect(data).toMatchObject({ message: { senderId: "me" }, aiMessage: null });
    await vi.waitFor(() => expect(vi.mocked(sendPushToUser).mock.calls.map(([id]) => id)).toEqual(["b", "c"]));
    expect(vi.mocked(sendPushToUser).mock.calls[0][1]).toMatchObject({ title: "Tin nhắn từ Mai", body: `${"x".repeat(80)}…` });
    expect(postChatCompletion).not.toHaveBeenCalled();
  });

  it("AI trả lời khi được nhắc, và báo bận khi lỗi", async () => {
    vi.mocked(conversationRepository.listRecentConversationMessages).mockResolvedValueOnce([
      { senderType: "USER", sender: { name: "Mai" }, content: "mới" }, { senderType: "AI", sender: null, content: "cũ" },
    ] as never);
    vi.mocked(groupExpenseRepository.listGroupExpenses).mockResolvedValueOnce([{ title: "Ăn", amount: 1000, paidBy: { name: null } }] as never);
    vi.mocked(postChatCompletion).mockResolvedValueOnce(Response.json({ choices: [{ message: { content: " Chào " } }] }));
    const ask = () => send(postMessage, path, { content: "@Star ơi" });
    expect((await ask()).data.aiMessage).toMatchObject({ senderType: "AI", senderId: null, content: "Chào" });
    const { payload } = vi.mocked(postChatCompletion).mock.calls[0][0];
    const prompt = (payload.messages as { content: string }[])[1].content;
    expect(prompt).toContain("Star AI: cũ\nMai: mới");
    expect(prompt).toContain("- Ăn: 1.000đ (trả bởi Thành viên)");

    vi.mocked(postChatCompletion).mockRejectedValueOnce(new Error("down"));
    expect((await ask()).data.aiMessage.content).toContain("đang bận");
    vi.mocked(postChatCompletion).mockResolvedValueOnce(new Response("", { status: 500 }));
    expect((await ask()).data.aiMessage.content).toContain("đang bận");
  });

  it("không bắt người gửi chờ AI, và câu trả lời đến như một tin nhắn", async () => {
    let answer = (_: Response) => undefined as void;
    vi.mocked(postChatCompletion).mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    expect((await send(postMessage, path, { content: "@Star ơi", clientId: "x" })).data.aiMessage).toBeNull();
    expect(broadcastSupabaseEvents).toHaveBeenCalledTimes(1);
    answer(Response.json({ choices: [{ message: { content: "Chào" } }] }));
    await vi.waitFor(() => expect(broadcastSupabaseEvents).toHaveBeenCalledTimes(2));
    expect(vi.mocked(broadcastSupabaseEvents).mock.calls[1][0][0].payload).toMatchObject({ message: { id: "ai", content: "Chào" } });
  });

  it("không gọi AI khi đã hỏi quá nhiều", async () => {
    vi.mocked(checkSharedRateLimit).mockResolvedValueOnce({ success: false } as never);
    expect((await send(postMessage, path, { content: "@star" })).data.aiMessage.content).toContain("nghỉ một chút");
    expect(postChatCompletion).not.toHaveBeenCalled();
  });

  it("mỗi người chỉ nhận tên kênh của chính mình", async () => {
    expect((await send(getTopic, "realtime")).data.topic).toBe(userTopic("me").topic);
  });
});

describe("group expenses", () => {
  const path = "conversations/c1/expenses";

  it("chia đều cho mọi người, hoặc chỉ những người được chọn", async () => {
    vi.mocked(conversationRepository.findConversationMember).mockResolvedValue({ id: "membership", lastReadSeq: 1 } as never);
    expect((await send(expenses.POST, path, { title: "Ăn", amount: 100 })).data).toMatchObject({
      paidByUserId: "me",
      shares: [{ userId: "me", shareAmount: 34 }, { userId: "b", shareAmount: 33 }, { userId: "c", shareAmount: 33 }],
    });
    const chosen = await send(expenses.POST, path, { title: "Ăn", amount: 100, memberIds: ["b", "stranger"], paidByUserId: "b" });
    expect(chosen.data).toMatchObject({ paidByUserId: "b", shares: [{ userId: "b", shareAmount: 100 }] });
  });

  it("chia theo số tiền cụ thể và từ chối khi sai tổng hoặc có người lạ/trùng", async () => {
    const exact = { title: "Ăn", amount: 100, splitType: "EXACT" };
    const share = { userId: "b", shareAmount: 100 };
    expect((await send(expenses.POST, path, { ...exact, exactShares: [share] })).data.shares).toEqual([share]);
    expect((await send(expenses.POST, path, { ...exact, exactShares: [{ ...share, userId: "stranger" }] })).status).toBe(400);
    expect((await send(expenses.POST, path, { ...exact, exactShares: [{ userId: "b", shareAmount: 900 }] })).status).toBe(400);
    expect((await send(expenses.POST, path, { ...exact, exactShares: [{ userId: "b", shareAmount: 50 }, { userId: "b", shareAmount: 50 }] })).status).toBe(400);
  });

  it("liệt kê kèm cách thanh toán, và chỉ người trả hoặc người nợ được cập nhật phần đã trả", async () => {
    vi.mocked(groupExpenseRepository.listGroupExpenses).mockResolvedValueOnce([
      { paidByUserId: "me", amount: 100, shares: [{ userId: "b", shareAmount: 50, settled: false }] },
    ] as never);
    expect((await send(expenses.GET, path)).data.settlements).toEqual([{ fromUserId: "b", toUserId: "me", amount: 50 }]);

    const settle = () => send(expenses.PATCH, path, { shareId: "s", settled: true });
    expect((await settle()).status).toBe(404);
    vi.mocked(groupExpenseRepository.findGroupExpenseShare).mockResolvedValueOnce({ id: "s", userId: "b", expense: { paidByUserId: "c" } } as never);
    expect((await settle()).status).toBe(400);
    vi.mocked(groupExpenseRepository.findGroupExpenseShare).mockResolvedValueOnce({ id: "s", userId: "b", expense: { paidByUserId: "me" } } as never);
    expect((await settle()).data).toEqual({ id: "s", settled: true });
  });
});

describe("shared calendar", () => {
  it("không có friendId thì trả quy tắc chia sẻ", async () => {
    expect((await send(getFriendsCalendar, "calendar/friends")).data).toEqual({
      outgoingRules: ["out"], incomingRules: ["in"], friendIds: ["b", "c"],
    });
  });

  it("người lạ không thấy gì, bạn bè thấy đúng mức được cấp", async () => {
    expect((await send(getFriendsCalendar, "calendar/friends?friendId=stranger")).data).toEqual({ level: "NONE", events: [] });
    vi.mocked(sharedCalendarRepository.getCalendarShareRule).mockResolvedValueOnce({ level: "BUSY_ONLY" } as never);
    vi.mocked(sharedCalendarRepository.findSharedCalendarEvents).mockResolvedValueOnce([calendarEvent("DEFAULT"), calendarEvent("FULL")] as never);
    const { data } = await send(getFriendsCalendar, "calendar/friends?friendId=b&start=2026-12-01T00:00:00Z&end=2026-12-31T00:00:00Z");
    expect(data.level).toBe("BUSY_ONLY");
    expect(data.events.map((e: { title: string }) => e.title).sort()).toEqual(["Bận", "Khám bệnh"]);
    expect(sharedCalendarRepository.findSharedCalendarEvents).toHaveBeenCalledWith("b", new Date("2026-12-01T00:00:00Z"), new Date("2026-12-31T00:00:00Z"));
  });

  it("chỉ đặt quyền xem cho bạn bè", async () => {
    expect((await send(putShareRule, "calendar/share", { viewerId: "stranger", level: "FULL" })).status).toBe(400);
    expect((await send(putShareRule, "calendar/share", { viewerId: "b", level: "FULL" })).data).toEqual({ id: "rule" });
  });

  it("chỉ chủ sự kiện mời được, và chỉ mời bạn bè", async () => {
    const invite = (userIds: string[]) => send(postInvites, "calendar/invites", { eventId: "event", userIds });
    expect((await invite(["b", "stranger"])).status).toBe(200);
    expect(sharedCalendarRepository.createEventInvites).toHaveBeenCalledWith("event", ["b"]);
    expect(sendPushToUser).toHaveBeenCalledTimes(1);
    expect((await invite(["stranger"])).status).toBe(400);
    vi.mocked(sharedCalendarRepository.findOwnedEvent).mockResolvedValueOnce(null);
    expect((await invite(["b"])).status).toBe(404);
  });

  it("chỉ người được mời trả lời được lời mời", async () => {
    expect((await send(getInvites, "calendar/invites")).data).toEqual([]);
    const accept = () => send(patchInvite, "calendar/invites", { inviteId: "i", status: "ACCEPTED" });
    expect((await accept()).status).toBe(404);
    vi.mocked(sharedCalendarRepository.findEventInvite).mockResolvedValueOnce({ id: "i" } as never);
    expect((await accept()).data).toEqual({ id: "i", status: "ACCEPTED" });
  });
});

describe("shared diary and profile", () => {
  it("feed ẩn số liệu của người khác, giữ số liệu của mình", async () => {
    vi.mocked(sharedDiaryRepository.findFeedPhotos).mockResolvedValueOnce([photoOf("b"), photoOf("me")] as never);
    const { data } = await send(getFeed, "diary/feed?limit=999");
    expect(sharedDiaryRepository.findFeedPhotos).toHaveBeenCalledWith("me", ["b", "c"], 100);
    expect(data.map((p: { isOwner: boolean; transaction: { amount: number | null } }) => [p.isOwner, p.transaction.amount])).toEqual([[false, null], [true, 50_000]]);
  });

  it("người lạ không nhận được sự kiện dù dữ liệu được tải song song", async () => {
    vi.mocked(sharedCalendarRepository.findSharedCalendarEvents).mockResolvedValueOnce([calendarEvent("FULL")] as never);
    expect((await send(getFriendsCalendar, "calendar/friends?friendId=stranger")).data).toEqual({ level: "NONE", events: [] });
  });

  it("chỉ chủ ảnh đổi được quyền xem", async () => {
    const share = () => send(patchPhotoShare, "diary/photos/share", { photoId: "p", visibility: "FRIENDS" });
    expect((await share()).status).toBe(404);
    vi.mocked(sharedDiaryRepository.findOwnedPhoto).mockResolvedValueOnce({ id: "p" } as never);
    expect((await share()).status).toBe(200);
  });

  it("hồ sơ bạn bè chỉ hiện phần được chia sẻ, người lạ nhận 404", async () => {
    vi.mocked(sharedDiaryRepository.findFriendVisiblePhotos).mockResolvedValueOnce([photoOf("b")] as never);
    vi.mocked(sharedCalendarRepository.findSharedCalendarEvents).mockResolvedValueOnce([calendarEvent("DEFAULT"), calendarEvent("BUSY_ONLY")] as never);
    const { data } = await send(getProfile, "friends/b?start=2026-12-01T00:00:00Z&end=2026-12-31T00:00:00Z");
    expect(data).toMatchObject({ user: { id: "b" }, isSelf: false, calendarLevel: "NONE" });
    expect(data.photos[0]).toMatchObject({ meal: { calories: null }, transaction: { amount: null } });
    expect(data.events.map((e: { title: string }) => e.title)).toEqual(["Bận"]);
    expect((await send(getProfile, "friends/stranger")).status).toBe(404);
    expect((await send(getProfile, "friends/me")).data).toMatchObject({ isSelf: true, calendarLevel: "FULL" });
    expect(sharedDiaryRepository.findOwnPhotos).toHaveBeenCalledWith("me", 30);
  });
});
