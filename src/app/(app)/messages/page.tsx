"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { ChevronLeft, ChevronRight, ImagePlus, MessageCircle, Plus, Send, Sparkles, Users, Wallet, X } from "lucide-react";
import { previewChatMessage, splitChatImage } from "@/features/social/domain/chatImage";
import { isChatMessage, isSaved, type ChatMsg } from "@/features/social/presentation/chatMessages";
import { useConversationMessages } from "@/features/social/presentation/hooks/useConversationMessages";
import { apiErrorMessage, apiRequest } from "@/shared/client/api";
import { getCachedData, setCachedData } from "@/shared/client/cacheSync";
import { subscribeToUserEvents } from "@/shared/client/userEvents";
import { API_ROUTES, ASSETS, ROUTES } from "@/shared/config/routes";
import { USER_EVENTS } from "@/shared/config/userEvents";
import { formatVND } from "@/shared/i18n/format";
import { Button, TextInput, useToast } from "@/shared/ui/components";

/** Scrolling this close to the top loads older messages. */
const LOAD_OLDER_WITHIN_PX = 60;
const TYPING_THROTTLE_MS = 2_500;
const TYPING_TIMEOUT_MS = 4_000;
const MAX_CHAT_IMAGE_SIDE = 960;

async function compressImageFile(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("image_load_failed"));
    el.src = dataUrl;
  });
  const scale = Math.min(1, MAX_CHAT_IMAGE_SIDE / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return dataUrl;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.72);
}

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
  /** Number of the newest message. */
  lastSeq?: number;
  unreadCount?: number;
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
  const [text, setText] = useState("");
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [typingUserIds, setTypingUserIds] = useState<string[]>([]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const lastTypingSentRef = useRef(0);
  const typingTimersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());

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
  const listRef = useRef<HTMLDivElement | null>(null);
  const scrollTopRef = useRef(0);
  /** Height of the message list before older messages were added above. */
  const heightBeforeOlderRef = useRef<number | null>(null);
  /** Conversation ID that has already been jumped to the bottom on open. */
  const snappedConvIdRef = useRef<string | null>(null);
  const { messages, receive, send, resend, hasOlder, loadOlder, loadingOlder, assistantThinking, isLive } =
    useConversationMessages(selectedId, myUserId);

  const loadConvs = useCallback(async () => {
    const show = (list: Conversation[]) => {
      setConversations(list);
      setSelectedId((current) => current ?? list[0]?.id ?? null);
    };
    const cached = getCachedData<Conversation[]>("messages:convs");
    if (cached) show(cached);
    const sorted = sortByLatest(await apiRequest<Conversation[]>(API_ROUTES.conversations));
    show(sorted);
    setCachedData("messages:convs", sorted);
  }, []);

  const loadExpenses = useCallback(async (id: string) => {
    const cacheKey = `messages:expenses:${id}`;
    const cached = getCachedData<GroupExpenseData>(cacheKey);
    if (cached) setExpenseData(cached);
    const data = await apiRequest<GroupExpenseData>(`${API_ROUTES.conversations}/${id}/expenses`);
    if (openIdRef.current === id) setExpenseData(data);
    setCachedData(cacheKey, data);
  }, []);

  // Load again when the connection comes back, because events sent meanwhile were lost.
  useEffect(() => {
    loadConvs().catch(() => undefined);
  }, [loadConvs, isLive]);

  useEffect(() => {
    apiRequest<{ friends: { id: string; name: string | null; email: string }[] }>(API_ROUTES.friends.root)
      .then((d) => setFriends(d.friends || []))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    openIdRef.current = selectedId;
    if (selectedId) loadExpenses(selectedId).catch(() => undefined);
  }, [selectedId, loadExpenses]);

  const knownIds = conversations.map((c) => c.id).join();
  useEffect(() => {
    const showInList = (message: ChatMsg & { seq: number }) => {
      const id = message.conversationId;
      if (!knownIds.split(",").includes(id)) {
        void loadConvs().catch(() => undefined);
        return;
      }
      setConversations((prev) =>
        sortByLatest(
          prev.map((c) => {
            if (c.id !== id || message.seq <= (c.lastSeq ?? 0)) return c;
            const isRead = message.senderId === myUserId || (openIdRef.current === id && !document.hidden);
            return { ...c, lastSeq: message.seq, lastMessage: message, unreadCount: isRead ? 0 : (c.unreadCount ?? 0) + 1 };
          }),
        ),
      );
    };
    return subscribeToUserEvents({
      [USER_EVENTS.newMessage]: (payload) => {
        const { message } = (payload ?? {}) as { message?: unknown };
        if (!isChatMessage(message)) return;
        if (message.senderId) {
          const timer = typingTimersRef.current.get(message.senderId);
          if (timer) clearTimeout(timer);
          typingTimersRef.current.delete(message.senderId);
          setTypingUserIds((prev) => prev.filter((id) => id !== message.senderId));
        }
        receive(message);
        showInList(message);
      },
      [USER_EVENTS.typing]: (payload) => {
        const { conversationId, userId } = (payload ?? {}) as { conversationId?: unknown; userId?: unknown };
        if (typeof conversationId !== "string" || typeof userId !== "string") return;
        if (conversationId !== openIdRef.current || userId === myUserId) return;
        const prevTimer = typingTimersRef.current.get(userId);
        if (prevTimer) clearTimeout(prevTimer);
        setTypingUserIds((prev) => (prev.includes(userId) ? prev : [...prev, userId]));
        typingTimersRef.current.set(
          userId,
          setTimeout(() => {
            typingTimersRef.current.delete(userId);
            setTypingUserIds((prev) => prev.filter((id) => id !== userId));
          }, TYPING_TIMEOUT_MS),
        );
      },
      [USER_EVENTS.expenseUpdated]: (payload) => {
        const id = openIdRef.current;
        if (id && (payload as { conversationId?: unknown } | null)?.conversationId === id) loadExpenses(id).catch(() => undefined);
      },
    });
  }, [knownIds, myUserId, receive, loadConvs, loadExpenses]);

  // Jump straight to the bottom when opening a conversation; only smooth-scroll for new messages after that.
  const lastId = messages.at(-1)?.id;
  const hasTyping = typingUserIds.length > 0;
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!selectedId || !list) return;
    if (heightBeforeOlderRef.current !== null) return;
    if (snappedConvIdRef.current !== selectedId) {
      if (messages.length === 0) return;
      list.scrollTop = list.scrollHeight;
      scrollTopRef.current = list.scrollTop;
      snappedConvIdRef.current = selectedId;
      return;
    }
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [selectedId, messages.length, lastId, assistantThinking, hasTyping]);

  // Clear typing timers when switching conversations.
  useEffect(() => {
    const timers = typingTimersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, [selectedId]);

  // Keep the same messages in view when older ones are added above them.
  const firstId = messages[0]?.id;
  useLayoutEffect(() => {
    const list = listRef.current;
    if (list && heightBeforeOlderRef.current !== null) list.scrollTop += list.scrollHeight - heightBeforeOlderRef.current;
    heightBeforeOlderRef.current = null;
  }, [firstId]);

  const showOlder = () => {
    if (!hasOlder || loadingOlder) return;
    heightBeforeOlderRef.current = listRef.current?.scrollHeight ?? null;
    loadOlder().catch(() => {
      heightBeforeOlderRef.current = null;
      toast.error("Không tải được tin nhắn cũ");
    });
  };

  const openConversation = (id: string) => {
    setSelectedId(id);
    setTypingUserIds([]);
    typingTimersRef.current.forEach((timer) => clearTimeout(timer));
    typingTimersRef.current.clear();
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c)));
  };

  const activeConv = conversations.find((c) => c.id === selectedId) ?? null;
  const memberName = (uid: string) =>
    activeConv?.members.find((m) => m.userId === uid)?.user.name || "Thành viên";

  const convLabel = (c: Conversation) => {
    if (c.type === "GROUP") return c.title || "Nhóm chat";
    const peer = c.members.find((m) => m.userId !== myUserId) ?? c.members[0];
    return peer?.user.name || peer?.user.username || "Bạn bè";
  };

  const reportSendError = (error: unknown) => {
    toast.error(apiErrorMessage(error, "Không gửi được tin nhắn. Bấm Gửi lại để thử lần nữa."));
  };

  const notifyTyping = () => {
    if (!selectedId) return;
    const now = Date.now();
    if (now - lastTypingSentRef.current < TYPING_THROTTLE_MS) return;
    lastTypingSentRef.current = now;
    apiRequest(`${API_ROUTES.conversations}/${selectedId}/typing`, { method: "POST" }).catch(() => undefined);
  };

  const handlePickImage = async (file: File | undefined) => {
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setPendingImage(compressed);
    } catch {
      toast.error("Không đọc được ảnh này");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSend = (askAi = false) => {
    const content = text.trim();
    const imageDataUrl = pendingImage;
    if (!selectedId || (!content && !imageDataUrl)) return;
    // Clear the input at once and never lock the buttons. A message that fails stays on screen with a retry button.
    setText("");
    setPendingImage(null);
    if (composerRef.current) composerRef.current.style.height = "auto";
    const createdAt = new Date().toISOString();
    const preview = imageDataUrl ? (content ? `📷 ${content}` : "📷 Hình ảnh") : content;
    setConversations((prev) =>
      sortByLatest(
        prev.map((c) => (c.id === selectedId ? { ...c, updatedAt: createdAt, lastMessage: { content: preview, createdAt } } : c)),
      ),
    );
    send(content, askAi, imageDataUrl).catch(reportSendError);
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
                    onClick={() => openConversation(c.id)}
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
                          <div className="text-xs text-gray-500 truncate mt-0.5">{previewChatMessage(c.lastMessage.content)}</div>
                        )}
                      </div>
                    )}
                    {!sidebarCollapsed && c.id !== selectedId && (c.unreadCount ?? 0) > 0 && (
                      <span className="min-w-5 rounded-full bg-primary px-1.5 py-0.5 text-2xs font-black text-white text-center shrink-0">
                        {c.unreadCount}
                      </span>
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
              <div
                ref={listRef}
                onScroll={(e) => {
                  const { scrollTop } = e.currentTarget;
                  // Only when scrolling up. An opened conversation starts at the top and scrolls down by itself.
                  if (scrollTop < scrollTopRef.current && scrollTop < LOAD_OLDER_WITHIN_PX) showOlder();
                  scrollTopRef.current = scrollTop;
                }}
                className="flex-1 overflow-y-auto space-y-2.5 max-h-[380px] pr-1 flex flex-col"
              >
                {hasOlder && (
                  <button
                    onClick={showOlder}
                    disabled={loadingOlder}
                    className="self-center rounded-full px-3 py-1 text-xs font-bold text-primary hover:bg-purple-50"
                  >
                    {loadingOlder ? "Đang tải..." : "Xem tin cũ hơn"}
                  </button>
                )}
                {(() => {
                  const lastOutgoingIndex = messages.findLastIndex(
                    (msg) => msg.senderType !== "AI" && Boolean(myUserId && msg.senderId === myUserId),
                  );
                  return messages.map((m, idx) => {
                    const isAi = m.senderType === "AI";
                    const isMine = !isAi && Boolean(myUserId && m.senderId === myUserId);
                    const isLastMine = isMine && idx === lastOutgoingIndex;
                    const { imageDataUrl, text: caption } = splitChatImage(m.content);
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
                        className={`max-w-[75%] min-w-0 flex items-end gap-2 ${isMine ? "self-end flex-row-reverse" : "self-start"}`}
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
                        <div className={`min-w-0 max-w-full flex flex-col ${isMine ? "items-end" : "items-start"}`}>
                          {!isMine && (
                            <div className="text-2xs font-black text-primary mb-0.5 px-1">{displayName}</div>
                          )}
                          <div
                            className={`max-w-full rounded-2xl overflow-hidden break-words [overflow-wrap:anywhere] ${imageDataUrl && !caption ? "p-1" : "px-3.5 py-2"} text-sm whitespace-pre-wrap ${
                              isMine
                                ? `bg-primary text-white rounded-br-sm ${m.status === "sending" ? "opacity-80" : ""}`
                                : isAi
                                  ? "bg-purple-50 border border-purple-200 text-purple-950 rounded-bl-sm"
                                  : "bg-gray-100 text-gray-800 rounded-bl-sm"
                            }`}
                          >
                            {imageDataUrl && (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={imageDataUrl}
                                alt="Ảnh trong cuộc trò chuyện"
                                className={`max-h-64 rounded-xl object-cover ${caption ? "mb-2" : ""}`}
                              />
                            )}
                            {caption && <div>{caption}</div>}
                          </div>
                          {m.status === "failed" && (
                            <button
                              onClick={() => resend(m).catch(reportSendError)}
                              className="mt-0.5 px-1 text-2xs font-bold text-red-500 hover:underline"
                            >
                              Chưa gửi được · Gửi lại
                            </button>
                          )}
                          {isMine && m.status === "sending" && (
                            <div className="mt-0.5 px-1 text-2xs font-semibold text-gray-400">Loading...</div>
                          )}
                          {isLastMine && isSaved(m) && (
                            <div className="mt-0.5 px-1 text-2xs font-semibold text-gray-400">Sent</div>
                          )}
                        </div>
                      </div>
                    );
                  });
                })()}

                {typingUserIds.map((uid) => {
                  const member = activeConv.members.find((mem) => mem.userId === uid);
                  const displayName = member?.user.name || member?.user.username || "Thành viên";
                  const avatarUrl = member?.user.image || null;
                  const initial = displayName.slice(0, 1).toUpperCase();
                  return (
                    <div key={`typing-${uid}`} className="self-start flex items-end gap-2">
                      <span className="h-7 w-7 rounded-full bg-primary/10 text-primary text-2xs font-black flex items-center justify-center shrink-0 overflow-hidden mb-0.5">
                        {avatarUrl ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={avatarUrl} alt={displayName} className="h-full w-full object-cover" />
                        ) : (
                          initial
                        )}
                      </span>
                      <div className="flex flex-col items-start">
                        <div className="text-2xs font-black text-primary mb-0.5 px-1">{displayName}</div>
                        <div className="rounded-2xl rounded-bl-sm bg-purple-50 border border-purple-200 px-3.5 py-2.5 inline-flex items-center gap-1">
                          <span className="h-1.5 w-1.5 rounded-full bg-primary animate-bounce" style={{ animationDelay: "0ms" }} />
                          <span className="h-1.5 w-1.5 rounded-full bg-primary animate-bounce" style={{ animationDelay: "150ms" }} />
                          <span className="h-1.5 w-1.5 rounded-full bg-primary animate-bounce" style={{ animationDelay: "300ms" }} />
                        </div>
                      </div>
                    </div>
                  );
                })}

                {assistantThinking && (
                  <div className="self-start rounded-2xl rounded-bl-sm bg-purple-50 border border-purple-200 px-3.5 py-2.5 inline-flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary animate-bounce" style={{ animationDelay: "0ms" }} />
                    <span className="h-1.5 w-1.5 rounded-full bg-primary animate-bounce" style={{ animationDelay: "150ms" }} />
                    <span className="h-1.5 w-1.5 rounded-full bg-primary animate-bounce" style={{ animationDelay: "300ms" }} />
                  </div>
                )}
                <div ref={bottomRef} />
              </div>

              {pendingImage && (
                <div className="mt-2 pt-2 border-t border-purple-50 flex items-center gap-2">
                  <div className="relative inline-block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={pendingImage} alt="Xem trước ảnh" className="h-16 w-16 rounded-xl object-cover border border-purple-100" />
                    <button
                      type="button"
                      onClick={() => setPendingImage(null)}
                      aria-label="Xóa ảnh"
                      className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-gray-900/80 text-white flex items-center justify-center"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  <span className="text-xs text-gray-500 font-semibold">Ảnh đính kèm sẵn sàng gửi</span>
                </div>
              )}

              {/* 16px (text-base) on mobile prevents iOS Safari auto-zoom on focus */}
              <div className="flex gap-2 mt-3 pt-3 border-t border-purple-50 items-end">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => void handlePickImage(e.target.files?.[0])}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  icon={<ImagePlus className="h-4 w-4" />}
                  aria-label="Gửi ảnh"
                  className="shrink-0"
                />
                <textarea
                  ref={composerRef}
                  rows={1}
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    const el = e.currentTarget;
                    el.style.height = "auto";
                    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
                    if (e.target.value.trim()) notifyTyping();
                  }}
                  onPaste={(e) => {
                    const items = e.clipboardData?.items;
                    if (!items) return;
                    for (const item of Array.from(items)) {
                      if (item.type.startsWith("image/")) {
                        const file = item.getAsFile();
                        if (file) {
                          e.preventDefault();
                          void handlePickImage(file);
                          return;
                        }
                      }
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSend(false);
                    }
                  }}
                  placeholder="Nhắn tin... (gõ @Star để hỏi AI)"
                  className="flex-1 min-w-0 max-h-28 overflow-y-auto resize-none rounded-2xl border border-purple-100 bg-gray-50 px-3.5 py-2 text-base sm:text-sm leading-5 text-gray-900 placeholder:text-gray-400 focus:border-primary focus:bg-white focus:outline-none break-words [overflow-wrap:anywhere]"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleSend(true)}
                  icon={<Sparkles className="h-4 w-4" />}
                  className="shrink-0"
                >
                  Star
                </Button>
                <Button
                  size="sm"
                  onClick={() => handleSend(false)}
                  icon={<Send className="h-4 w-4" />}
                  className="shrink-0"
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
