"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { ChevronLeft, ChevronRight, MessageCircle, Plus, Send, Sparkles, Users, Wallet } from "lucide-react";
import { CONVERSATION_EVENTS, conversationChannel } from "@/features/social/domain/conversationChannel";
import { applySentMessage, mergeServerMessages, temporaryMessageId, type ChatMsg } from "@/features/social/presentation/chatMessages";
import { apiRequest } from "@/shared/client/api";
import { getCachedData, setCachedData } from "@/shared/client/cacheSync";
import { subscribeToRealtime } from "@/shared/client/realtime";
import { API_ROUTES, ASSETS, ROUTES } from "@/shared/config/routes";
import { formatVND } from "@/shared/i18n/format";
import { Button, TextInput, useToast } from "@/shared/ui/components";

/** Without a live connection, new messages are found only by asking. */
const POLLING_REFRESH_MS = 4_000;
/** With one, this only catches an event that got lost. */
const LIVE_REFRESH_MS = 30_000;

interface Member {
  userId: string;
  user: { id: string; name: string | null; username: string | null; image: string | null };
}

interface Conversation {
  id: string;
  type: "DIRECT" | "GROUP";
  title: string | null;
  updatedAt: string;
  members: Member[];
  lastMessage?: { content: string; createdAt: string; sender?: { name: string | null } | null } | null;
}

interface GroupExpenseData {
  expenses: {
    id: string;
    title: string;
    amount: number;
    paidBy: { id: string; name: string | null };
    shares: { id: string; userId: string; shareAmount: number; settled: boolean; user: { name: string | null } }[];
  }[];
  settlements: { fromUserId: string; toUserId: string; amount: number }[];
}

function sortByLatest(list: Conversation[]): Conversation[] {
  return [...list].sort((a, b) => {
    const tA = new Date(a.lastMessage?.createdAt ?? a.updatedAt).getTime();
    const tB = new Date(b.lastMessage?.createdAt ?? b.updatedAt).getTime();
    return tB - tA;
  });
}

export default function MessagesPage() {
  const { data: session } = useSession();
  const myUserId = session?.user?.id ?? null;
  const toast = useToast();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [text, setText] = useState("");
  const [aiThinking, setAiThinking] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [showSplit, setShowSplit] = useState(false);
  const [expenseData, setExpenseData] = useState<GroupExpenseData>({ expenses: [], settlements: [] });
  const [expTitle, setExpTitle] = useState("");
  const [expAmount, setExpAmount] = useState("");

  const [friends, setFriends] = useState<{ id: string; name: string | null; email: string }[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [creatingGroupSubmit, setCreatingGroupSubmit] = useState(false);
  const [groupTitle, setGroupTitle] = useState("");
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  /** The conversation on screen, so an answer that arrives after switching is not shown in the wrong one. */
  const openIdRef = useRef<string | null>(null);
  /** The conversation whose events arrive live, if any. */
  const [liveId, setLiveId] = useState<string | null>(null);

  const loadConvs = useCallback(async () => {
    const cached = getCachedData<Conversation[]>("messages:convs");
    if (cached) {
      setConversations(cached);
      if (!selectedId && cached[0]) setSelectedId(cached[0].id);
    }
    const list = await apiRequest<Conversation[]>(API_ROUTES.conversations);
    const sorted = sortByLatest(list);
    setConversations(sorted);
    setCachedData("messages:convs", sorted);
    if (!selectedId && sorted[0]) setSelectedId(sorted[0].id);
  }, [selectedId]);

  const loadMessages = useCallback(async (id: string) => {
    const cacheKey = `messages:thread:${id}`;
    const cached = getCachedData<ChatMsg[]>(cacheKey);
    if (cached) {
      setMessages((prev) => mergeServerMessages(prev, cached, id));
    }
    const list = await apiRequest<ChatMsg[]>(`${API_ROUTES.conversations}/${id}/messages`);
    setCachedData(cacheKey, list);
    if (openIdRef.current === id) setMessages((prev) => mergeServerMessages(prev, list, id));
  }, []);

  const loadExpenses = useCallback(async (id: string) => {
    const cacheKey = `messages:expenses:${id}`;
    const cached = getCachedData<GroupExpenseData>(cacheKey);
    if (cached) setExpenseData(cached);
    const data = await apiRequest<GroupExpenseData>(`${API_ROUTES.conversations}/${id}/expenses`);
    if (openIdRef.current === id) setExpenseData(data);
    setCachedData(cacheKey, data);
  }, []);

  useEffect(() => {
    loadConvs().catch(() => undefined);
    apiRequest<{ friends: { id: string; name: string | null; email: string }[] }>(API_ROUTES.friends.root)
      .then((d) => setFriends(d.friends || []))
      .catch(() => undefined);
  }, [loadConvs]);

  useEffect(() => {
    openIdRef.current = selectedId;
    if (!selectedId) return;
    const refreshMessages = () => void loadMessages(selectedId).catch(() => undefined);
    const refreshExpenses = () => void loadExpenses(selectedId).catch(() => undefined);
    refreshMessages();
    refreshExpenses();

    return subscribeToRealtime({
      topic: conversationChannel(selectedId),
      handlers: {
        [CONVERSATION_EVENTS.newMessage]: refreshMessages,
        [CONVERSATION_EVENTS.expenseUpdated]: refreshExpenses,
      },
      onConnectionChange: (connected) => {
        setLiveId(connected ? selectedId : null);
        // Pick up what was sent before the connection opened or while it was lost.
        if (connected) refreshMessages();
      },
    });
  }, [selectedId, loadMessages, loadExpenses]);

  const isLive = selectedId !== null && liveId === selectedId;
  useEffect(() => {
    if (!selectedId) return;
    const timer = setInterval(
      () => void loadMessages(selectedId).catch(() => undefined),
      isLive ? LIVE_REFRESH_MS : POLLING_REFRESH_MS,
    );
    return () => clearInterval(timer);
  }, [selectedId, isLive, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, aiThinking]);

  const activeConv = conversations.find((c) => c.id === selectedId) ?? null;
  const memberName = (uid: string) =>
    activeConv?.members.find((m) => m.userId === uid)?.user.name || "Thành viên";

  const convLabel = (c: Conversation) => {
    if (c.type === "GROUP") return c.title || "Nhóm chat";
    const peer = c.members.find((m) => m.userId !== myUserId) ?? c.members[0];
    return peer?.user.name || peer?.user.username || "Bạn bè";
  };

  const handleSend = async (askAi = false) => {
    const content = text.trim();
    if (!selectedId || !content) return;

    const convId = selectedId;
    const tempId = temporaryMessageId();
    const optimistic: ChatMsg = {
      id: tempId,
      conversationId: convId,
      senderId: myUserId,
      senderType: "USER",
      content,
      createdAt: new Date().toISOString(),
      sender: { id: myUserId ?? "", name: session?.user?.name ?? "Bạn" },
    };

    // Instant optimistic update — clear input immediately, never lock buttons!
    setText("");
    setMessages((prev) => [...prev, optimistic]);
    setConversations((prev) =>
      sortByLatest(
        prev.map((c) =>
          c.id === convId
            ? { ...c, updatedAt: optimistic.createdAt, lastMessage: { content, createdAt: optimistic.createdAt } }
            : c,
        ),
      ),
    );

    const expectsAi = askAi || /@star\b/i.test(content);
    if (expectsAi) setAiThinking(true);

    try {
      const res = await apiRequest<{ message: ChatMsg; aiMessage?: ChatMsg | null }>(
        `${API_ROUTES.conversations}/${convId}/messages`,
        { method: "POST", body: { content, askAi } },
      );
      if (openIdRef.current === convId) {
        setMessages((prev) => applySentMessage(prev, tempId, res.aiMessage ? [res.message, res.aiMessage] : [res.message]));
      }
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      toast.error("Không gửi được tin nhắn");
    } finally {
      if (expectsAi) setAiThinking(false);
    }
  };

  const handleCreateGroup = async () => {
    if (creatingGroupSubmit) return;
    if (!groupTitle.trim()) {
      toast.error("Nhập tên nhóm nhé!");
      return;
    }
    if (selectedFriendIds.length < 2) {
      toast.error("Nhóm cần ít nhất 3 người (bạn + tối thiểu 2 bạn bè)");
      return;
    }
    setCreatingGroupSubmit(true);
    try {
      const conv = await apiRequest<Conversation>(API_ROUTES.conversations, {
        method: "POST",
        body: { type: "GROUP", title: groupTitle.trim(), memberIds: selectedFriendIds },
      });
      setCreatingGroup(false);
      setGroupTitle("");
      setSelectedFriendIds([]);
      setConversations((prev) => {
        const next = sortByLatest([conv, ...prev.filter((c) => c.id !== conv.id)]);
        setCachedData("messages:convs", next);
        return next;
      });
      setSelectedId(conv.id);
      toast.success("Đã tạo nhóm chat!");
    } catch {
      toast.error("Không thể tạo nhóm lúc này");
    } finally {
      setCreatingGroupSubmit(false);
    }
  };

  const handleAddExpense = async () => {
    if (!selectedId || !expTitle.trim() || Number(expAmount) <= 0) return;
    await apiRequest(`${API_ROUTES.conversations}/${selectedId}/expenses`, {
      method: "POST",
      body: { title: expTitle.trim(), amount: Number(expAmount), splitType: "EQUAL" },
    });
    setExpTitle("");
    setExpAmount("");
    loadExpenses(selectedId);
    toast.success("Đã thêm khoản chia tiền!");
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-2xl font-black text-purple-950 flex items-center gap-2">
          <MessageCircle className="h-6 w-6 text-primary" />
          Nhắn tin
        </h1>
        <Button size="sm" onClick={() => setCreatingGroup((v) => !v)} icon={<Plus className="h-4 w-4" />}>
          Tạo nhóm mới
        </Button>
      </div>

      {creatingGroup && (
        <div className="bg-white rounded-3xl p-5 border border-purple-100 space-y-3">
          <TextInput
            value={groupTitle}
            onChange={(e) => setGroupTitle(e.target.value)}
            placeholder="Tên nhóm (VD: Đà Lạt cuối tuần)"
            className="text-base sm:text-sm"
          />
          <div className="flex flex-wrap gap-2">
            {friends.map((f) => {
              const active = selectedFriendIds.includes(f.id);
              return (
                <button
                  key={f.id}
                  onClick={() =>
                    setSelectedFriendIds((prev) =>
                      prev.includes(f.id) ? prev.filter((x) => x !== f.id) : [...prev, f.id],
                    )
                  }
                  className={`rounded-full px-3 py-1.5 text-xs font-bold border ${
                    active ? "bg-primary text-white border-primary" : "bg-gray-50 text-gray-700 border-gray-200"
                  }`}
                >
                  {f.name || f.email}
                </button>
              );
            })}
          </div>
          <Button
            size="sm"
            loading={creatingGroupSubmit}
            disabled={creatingGroupSubmit || selectedFriendIds.length < 2 || !groupTitle.trim()}
            onClick={handleCreateGroup}
          >
            Tạo nhóm ({selectedFriendIds.length + 1} người)
          </Button>
        </div>
      )}

      <div className="flex flex-col lg:flex-row gap-4">
        {/* Collapsible conversation sidebar */}
        <div
          className={`bg-white rounded-3xl p-3 border border-purple-50 transition-all duration-200 shrink-0 ${
            sidebarCollapsed ? "lg:w-16" : "lg:w-80"
          }`}
        >
          <div className="flex items-center justify-between mb-2 px-1">
            {!sidebarCollapsed && <span className="text-xs font-black text-gray-500">Tất cả chat</span>}
            <button
              onClick={() => setSidebarCollapsed((v) => !v)}
              className="hidden lg:inline-flex items-center justify-center h-7 w-7 rounded-full hover:bg-purple-50 text-primary"
              aria-label="Thu gọn / Mở rộng danh sách chat"
            >
              {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </button>
          </div>

          <div className="space-y-1.5 max-h-[540px] overflow-y-auto">
            {conversations.length === 0 ? (
              !sidebarCollapsed && <p className="text-sm text-gray-400 p-4 text-center">Chưa có cuộc trò chuyện nào.</p>
            ) : (
              conversations.map((c) => {
                const label = convLabel(c);
                const initials = label.slice(0, 1).toUpperCase();
                return (
                  <button
                    key={c.id}
                    onClick={() => setSelectedId(c.id)}
                    title={label}
                    className={`w-full text-left rounded-2xl transition flex items-center gap-2.5 ${
                      sidebarCollapsed ? "justify-center p-2" : "px-3.5 py-2.5"
                    } ${
                      selectedId === c.id ? "bg-purple-50 border border-primary/30" : "hover:bg-gray-50 border border-transparent"
                    }`}
                  >
                    {(() => {
                      const peer =
                        c.type === "GROUP"
                          ? null
                          : c.members.find((m) => m.userId !== myUserId) ?? c.members[0];
                      return (
                        <span className="h-8 w-8 rounded-full bg-primary/10 text-primary text-xs font-black flex items-center justify-center shrink-0 overflow-hidden">
                          {c.type === "GROUP" ? (
                            <Users className="h-3.5 w-3.5" />
                          ) : peer?.user.image ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img src={peer.user.image} alt={label} className="h-full w-full object-cover" />
                          ) : (
                            initials
                          )}
                        </span>
                      );
                    })()}
                    {!sidebarCollapsed && (
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-gray-900 truncate">{label}</div>
                        {c.lastMessage && (
                          <div className="text-xs text-gray-500 truncate mt-0.5">{c.lastMessage.content}</div>
                        )}
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Chat area */}
        <div className="flex-1 min-w-0 bg-white rounded-3xl p-4 border border-purple-50 flex flex-col min-h-[520px]">
          {activeConv ? (
            <>
              <div className="flex items-center justify-between border-b border-purple-50 pb-3 mb-3 gap-2">
                {activeConv.type === "DIRECT" ? (
                  <a
                    href={`${ROUTES.friends}/${activeConv.members.find((m) => m.userId !== myUserId)?.userId ?? ""}`}
                    className="font-black text-purple-950 truncate hover:text-primary transition"
                  >
                    {convLabel(activeConv)}
                  </a>
                ) : (
                  <div className="font-black text-purple-950 truncate">{convLabel(activeConv)}</div>
                )}
                <Button size="sm" variant="secondary" onClick={() => setShowSplit((v) => !v)} icon={<Wallet className="h-3.5 w-3.5" />}>
                  Chia tiền ({expenseData.expenses.length})
                </Button>
              </div>

              {showSplit && (
                <div className="mb-3 rounded-2xl bg-purple-50/50 p-3 space-y-2">
                  <div className="flex gap-2">
                    <TextInput
                      value={expTitle}
                      onChange={(e) => setExpTitle(e.target.value)}
                      placeholder="Khoản chi (VD: Lẩu)"
                      className="text-base sm:text-sm"
                    />
                    <TextInput
                      type="number"
                      value={expAmount}
                      onChange={(e) => setExpAmount(e.target.value)}
                      placeholder="Số tiền"
                      className="w-32 text-base sm:text-sm"
                    />
                    <Button size="sm" onClick={handleAddExpense}>
                      Thêm
                    </Button>
                  </div>
                  {expenseData.settlements.length > 0 && (
                    <div className="text-xs text-purple-900 space-y-1">
                      <div className="font-black">Gợi ý chuyển khoản gọn nhất:</div>
                      {expenseData.settlements.map((s, idx) => (
                        <div key={idx}>
                          • <b>{memberName(s.fromUserId)}</b> → <b>{memberName(s.toUserId)}</b>: {formatVND(s.amount)}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Messenger-style alignment: other on LEFT, mine on RIGHT */}
              <div className="flex-1 overflow-y-auto space-y-2.5 max-h-[380px] pr-1 flex flex-col">
                {messages.map((m) => {
                  const isAi = m.senderType === "AI";
                  const isMine = !isAi && Boolean(myUserId && m.senderId === myUserId);
                  const avatarUrl = isAi
                    ? ASSETS.mascotIcon
                    : m.sender?.image ||
                      activeConv.members.find((mem) => mem.userId === m.senderId)?.user.image ||
                      null;
                  const displayName = isAi ? "Star AI ⭐" : m.sender?.name || "Thành viên";
                  const initial = displayName.slice(0, 1).toUpperCase();
                  return (
                    <div
                      key={m.id}
                      className={`max-w-[82%] flex items-end gap-2 ${isMine ? "self-end flex-row-reverse" : "self-start"}`}
                    >
                      {!isMine && (
                        <span className="h-7 w-7 rounded-full bg-primary/10 text-primary text-2xs font-black flex items-center justify-center shrink-0 overflow-hidden mb-0.5">
                          {avatarUrl ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img src={avatarUrl} alt={displayName} className="h-full w-full object-cover" />
                          ) : (
                            initial
                          )}
                        </span>
                      )}
                      <div className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}>
                        {!isMine && (
                          <div className="text-2xs font-black text-primary mb-0.5 px-1">{displayName}</div>
                        )}
                        <div
                          className={`rounded-2xl px-3.5 py-2 text-sm whitespace-pre-line ${
                            isMine
                              ? "bg-primary text-white rounded-br-sm"
                              : isAi
                                ? "bg-purple-50 border border-purple-200 text-purple-950 rounded-bl-sm"
                                : "bg-gray-100 text-gray-800 rounded-bl-sm"
                          }`}
                        >
                          {m.content}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {aiThinking && (
                  <div className="self-start rounded-2xl rounded-bl-sm bg-purple-50 border border-purple-200 px-3.5 py-2.5 inline-flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary animate-bounce" style={{ animationDelay: "0ms" }} />
                    <span className="h-1.5 w-1.5 rounded-full bg-primary animate-bounce" style={{ animationDelay: "150ms" }} />
                    <span className="h-1.5 w-1.5 rounded-full bg-primary animate-bounce" style={{ animationDelay: "300ms" }} />
                  </div>
                )}
                <div ref={bottomRef} />
              </div>

              {/* 16px (text-base) on mobile prevents iOS Safari auto-zoom on focus */}
              <div className="flex gap-2 mt-3 pt-3 border-t border-purple-50">
                <TextInput
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Nhắn tin... (gõ @Star để hỏi AI)"
                  onKeyDown={(e) => e.key === "Enter" && handleSend(false)}
                  className="text-base sm:text-sm"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleSend(true)}
                  icon={<Sparkles className="h-4 w-4" />}
                >
                  Star
                </Button>
                <Button
                  size="sm"
                  onClick={() => handleSend(false)}
                  icon={<Send className="h-4 w-4" />}
                />
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-sm text-gray-400">
              Chọn một cuộc trò chuyện để bắt đầu
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
