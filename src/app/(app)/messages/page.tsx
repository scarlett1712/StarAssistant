"use client";

import { useCallback, useEffect, useState } from "react";
import { MessageCircle, Plus, Send, Sparkles, Users, Wallet } from "lucide-react";
import { apiRequest } from "@/shared/client/api";
import { API_ROUTES } from "@/shared/config/routes";
import { formatVND } from "@/shared/i18n/format";
import { Button, TextInput, useToast } from "@/shared/ui/components";

interface Member {
  userId: string;
  user: { id: string; name: string | null; username: string | null; image: string | null };
}

interface Conversation {
  id: string;
  type: "DIRECT" | "GROUP";
  title: string | null;
  members: Member[];
  lastMessage?: { content: string; createdAt: string; sender?: { name: string | null } | null } | null;
}

interface ChatMsg {
  id: string;
  senderId: string | null;
  senderType: "USER" | "AI";
  content: string;
  createdAt: string;
  sender?: { id: string; name: string | null } | null;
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

export default function MessagesPage() {
  const toast = useToast();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  const [showSplit, setShowSplit] = useState(false);
  const [expenseData, setExpenseData] = useState<GroupExpenseData>({ expenses: [], settlements: [] });
  const [expTitle, setExpTitle] = useState("");
  const [expAmount, setExpAmount] = useState("");

  const [friends, setFriends] = useState<{ id: string; name: string | null; email: string }[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [groupTitle, setGroupTitle] = useState("");
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);

  const loadConvs = useCallback(async () => {
    const list = await apiRequest<Conversation[]>(API_ROUTES.conversations);
    setConversations(list);
    if (!selectedId && list[0]) setSelectedId(list[0].id);
  }, [selectedId]);

  const loadMessages = useCallback(async (id: string) => {
    const list = await apiRequest<ChatMsg[]>(`${API_ROUTES.conversations}/${id}/messages`);
    setMessages(list);
  }, []);

  const loadExpenses = useCallback(async (id: string) => {
    const data = await apiRequest<GroupExpenseData>(`${API_ROUTES.conversations}/${id}/expenses`);
    setExpenseData(data);
  }, []);

  useEffect(() => {
    loadConvs().catch(() => undefined);
    apiRequest<{ friends: { id: string; name: string | null; email: string }[] }>(API_ROUTES.friends.root)
      .then((d) => setFriends(d.friends || []))
      .catch(() => undefined);
  }, [loadConvs]);

  useEffect(() => {
    if (!selectedId) return;
    loadMessages(selectedId).catch(() => undefined);
    loadExpenses(selectedId).catch(() => undefined);

    // Lightweight 4s polling fallback alongside Supabase Realtime broadcast on the server.
    const timer = setInterval(() => {
      loadMessages(selectedId).catch(() => undefined);
    }, 4000);
    return () => clearInterval(timer);
  }, [selectedId, loadMessages, loadExpenses]);

  const activeConv = conversations.find((c) => c.id === selectedId) ?? null;
  const memberName = (uid: string) =>
    activeConv?.members.find((m) => m.userId === uid)?.user.name || "Thành viên";

  const handleSend = async (askAi = false) => {
    if (!selectedId || !text.trim() || sending) return;
    setSending(true);
    try {
      const res = await apiRequest<{ message: ChatMsg; aiMessage?: ChatMsg | null }>(
        `${API_ROUTES.conversations}/${selectedId}/messages`,
        { method: "POST", body: { content: text.trim(), askAi } },
      );
      setMessages((prev) => [...prev, res.message, ...(res.aiMessage ? [res.aiMessage] : [])]);
      setText("");
      loadConvs();
    } catch {
      toast.error("Không gửi được tin nhắn");
    } finally {
      setSending(false);
    }
  };

  const handleCreateGroup = async () => {
    if (!groupTitle.trim() || selectedFriendIds.length === 0) return;
    const conv = await apiRequest<Conversation>(API_ROUTES.conversations, {
      method: "POST",
      body: { type: "GROUP", title: groupTitle.trim(), memberIds: selectedFriendIds },
    });
    setCreatingGroup(false);
    setGroupTitle("");
    setSelectedFriendIds([]);
    await loadConvs();
    setSelectedId(conv.id);
    toast.success("Đã tạo nhóm chat!");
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
          Tin nhắn & Nhóm
        </h1>
        <Button size="sm" onClick={() => setCreatingGroup((v) => !v)} icon={<Plus className="h-4 w-4" />}>
          Tạo nhóm mới
        </Button>
      </div>

      {creatingGroup && (
        <div className="bg-white rounded-3xl p-5 border border-purple-100 space-y-3">
          <TextInput value={groupTitle} onChange={(e) => setGroupTitle(e.target.value)} placeholder="Tên nhóm (VD: Đà Lạt cuối tuần)" />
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
          <Button size="sm" onClick={handleCreateGroup}>
            Tạo nhóm
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 bg-white rounded-3xl p-4 border border-purple-50 space-y-2 max-h-[600px] overflow-y-auto">
          {conversations.length === 0 ? (
            <p className="text-sm text-gray-400 p-4 text-center">Chưa có cuộc trò chuyện nào.</p>
          ) : (
            conversations.map((c) => {
              const label =
                c.type === "GROUP"
                  ? c.title || "Nhóm chat"
                  : c.members.map((m) => m.user.name || "Bạn").join(", ");
              return (
                <button
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full text-left rounded-2xl px-4 py-3 transition ${
                    selectedId === c.id ? "bg-purple-50 border border-primary/30" : "hover:bg-gray-50"
                  }`}
                >
                  <div className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                    {c.type === "GROUP" ? <Users className="h-3.5 w-3.5 text-primary" /> : null}
                    <span className="truncate">{label}</span>
                  </div>
                  {c.lastMessage && (
                    <div className="text-xs text-gray-500 truncate mt-0.5">{c.lastMessage.content}</div>
                  )}
                </button>
              );
            })
          )}
        </div>

        <div className="lg:col-span-8 bg-white rounded-3xl p-4 border border-purple-50 flex flex-col min-h-[520px]">
          {activeConv ? (
            <>
              <div className="flex items-center justify-between border-b border-purple-50 pb-3 mb-3">
                <div className="font-black text-purple-950">
                  {activeConv.type === "GROUP" ? activeConv.title || "Nhóm chat" : activeConv.members.map((m) => m.user.name || "Bạn").join(" • ")}
                </div>
                <Button size="sm" variant="secondary" onClick={() => setShowSplit((v) => !v)} icon={<Wallet className="h-3.5 w-3.5" />}>
                  Chia tiền ({expenseData.expenses.length})
                </Button>
              </div>

              {showSplit && (
                <div className="mb-3 rounded-2xl bg-purple-50/50 p-3 space-y-2">
                  <div className="flex gap-2">
                    <TextInput value={expTitle} onChange={(e) => setExpTitle(e.target.value)} placeholder="Khoản chi (VD: Lẩu)" />
                    <TextInput type="number" value={expAmount} onChange={(e) => setExpAmount(e.target.value)} placeholder="Số tiền" className="w-36" />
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

              <div className="flex-1 overflow-y-auto space-y-2.5 max-h-[360px] pr-1">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-2xl px-3.5 py-2.5 text-sm ${
                      m.senderType === "AI"
                        ? "bg-purple-50 border border-purple-200 text-purple-950"
                        : "bg-gray-50 text-gray-800"
                    }`}
                  >
                    <div className="text-[11px] font-black text-primary mb-0.5">
                      {m.senderType === "AI" ? "Star AI ⭐" : m.sender?.name || "Thành viên"}
                    </div>
                    <div className="whitespace-pre-line">{m.content}</div>
                  </div>
                ))}
              </div>

              <div className="flex gap-2 mt-3 pt-3 border-t border-purple-50">
                <TextInput
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Nhắn tin... (gõ @Star để hỏi AI)"
                  onKeyDown={(e) => e.key === "Enter" && handleSend(false)}
                />
                <Button variant="secondary" size="sm" loading={sending} onClick={() => handleSend(true)} icon={<Sparkles className="h-4 w-4" />}>
                  Star
                </Button>
                <Button size="sm" loading={sending} onClick={() => handleSend(false)} icon={<Send className="h-4 w-4" />} />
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
