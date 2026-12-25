"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Calendar, Check, MessageCircle, Search, Trash2, UserPlus, Users, X } from "lucide-react";
import { apiRequest } from "@/shared/client/api";
import { API_ROUTES, ROUTES, withQuery } from "@/shared/config/routes";
import { Button, TextInput, useToast } from "@/shared/ui/components";

interface FriendItem {
  friendshipId: string;
  id: string;
  name: string | null;
  username: string | null;
  email: string;
  image: string | null;
}

interface SearchUser {
  id: string;
  name: string | null;
  username: string | null;
  email: string;
  relationStatus: string;
  direction: string | null;
}

interface ShareRule {
  viewerId: string;
  level: "NONE" | "BUSY_ONLY" | "FULL";
}

export default function FriendsPage() {
  const router = useRouter();
  const toast = useToast();

  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [incoming, setIncoming] = useState<FriendItem[]>([]);
  const [outgoing, setOutgoing] = useState<FriendItem[]>([]);
  const [rules, setRules] = useState<Record<string, "NONE" | "BUSY_ONLY" | "FULL">>({});

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchUser[]>([]);
  const [searching, setSearching] = useState(false);

  const load = useCallback(async () => {
    const [fData, calData] = await Promise.all([
      apiRequest<{ friends: FriendItem[]; incoming: FriendItem[]; outgoing: FriendItem[] }>(API_ROUTES.friends.root),
      apiRequest<{ outgoingRules: ShareRule[] }>(API_ROUTES.calendarFriends).catch(() => ({ outgoingRules: [] })),
    ]);
    setFriends(fData.friends || []);
    setIncoming(fData.incoming || []);
    setOutgoing(fData.outgoing || []);
    const map: Record<string, "NONE" | "BUSY_ONLY" | "FULL"> = {};
    for (const r of calData.outgoingRules || []) map[r.viewerId] = r.level;
    setRules(map);
  }, []);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  const handleSearch = async () => {
    if (query.trim().length < 2) return;
    setSearching(true);
    try {
      const list = await apiRequest<SearchUser[]>(withQuery(API_ROUTES.friends.search, { q: query.trim() }));
      setResults(list);
    } catch {
      toast.error("Không thể tìm kiếm lúc này");
    } finally {
      setSearching(false);
    }
  };

  const handleSend = async (targetUserId: string) => {
    await apiRequest(API_ROUTES.friends.root, { method: "POST", body: { targetUserId } });
    toast.success("Đã gửi lời mời kết bạn!");
    handleSearch();
    load();
  };

  const handleRespond = async (friendshipId: string, action: "accept" | "decline") => {
    await apiRequest(API_ROUTES.friends.root, { method: "PATCH", body: { friendshipId, action } });
    toast.success(action === "accept" ? "Đã chấp nhận kết bạn!" : "Đã từ chối lời mời");
    load();
  };

  const handleRemove = async (friendshipId: string) => {
    await apiRequest(withQuery(API_ROUTES.friends.root, { id: friendshipId }), { method: "DELETE" });
    toast.success("Đã xóa kết nối");
    load();
  };

  const handleShareLevel = async (viewerId: string, level: "NONE" | "BUSY_ONLY" | "FULL") => {
    setRules((prev) => ({ ...prev, [viewerId]: level }));
    await apiRequest(API_ROUTES.calendarShare, { method: "PUT", body: { viewerId, level } });
    toast.success("Đã cập nhật quyền xem lịch!");
  };

  const startDirectChat = async (friendUserId: string) => {
    const conv = await apiRequest<{ id: string }>(API_ROUTES.conversations, {
      method: "POST",
      body: { type: "DIRECT", memberIds: [friendUserId] },
    });
    router.push(`${ROUTES.messages}?id=${conv.id}`);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black text-purple-950 flex items-center gap-2">
          <Users className="h-6 w-6 text-primary" />
          Bạn bè & Chia sẻ
        </h1>
        <p className="text-sm text-gray-500">Tìm bạn qua tên/email, chia sẻ Locket & quyền xem lịch cá nhân</p>
      </div>

      {/* Search */}
      <div className="bg-white rounded-4xl p-6 shadow-sm border border-purple-50 space-y-4">
        <div className="flex gap-2">
          <TextInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nhập tên, username hoặc email chính xác..."
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
          />
          <Button onClick={handleSearch} loading={searching} icon={<Search className="h-4 w-4" />}>
            Tìm
          </Button>
        </div>

        {results.length > 0 && (
          <div className="space-y-2">
            {results.map((u) => (
              <div key={u.id} className="flex items-center justify-between gap-3 rounded-2xl bg-purple-50/50 px-4 py-3">
                <div>
                  <div className="text-sm font-bold text-gray-900">{u.name || u.username || "Người dùng"}</div>
                  <div className="text-xs text-gray-500">{u.email}</div>
                </div>
                {u.relationStatus === "NONE" ? (
                  <Button size="sm" onClick={() => handleSend(u.id)} icon={<UserPlus className="h-3.5 w-3.5" />}>
                    Kết bạn
                  </Button>
                ) : (
                  <span className="text-xs font-bold text-primary">
                    {u.relationStatus === "ACCEPTED" ? "Đã là bạn" : "Đang chờ"}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Incoming Requests */}
      {incoming.length > 0 && (
        <div className="bg-white rounded-4xl p-6 shadow-sm border border-purple-50 space-y-3">
          <h2 className="text-base font-black text-purple-950">Lời mời kết bạn ({incoming.length})</h2>
          {incoming.map((r) => (
            <div key={r.friendshipId} className="flex items-center justify-between gap-3 rounded-2xl bg-gray-50 px-4 py-3">
              <div>
                <div className="text-sm font-bold text-gray-900">{r.name || r.email}</div>
                <div className="text-xs text-gray-500">{r.email}</div>
              </div>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => handleRespond(r.friendshipId, "accept")} icon={<Check className="h-3.5 w-3.5" />}>
                  Đồng ý
                </Button>
                <Button size="sm" variant="secondary" onClick={() => handleRespond(r.friendshipId, "decline")} icon={<X className="h-3.5 w-3.5" />}>
                  Từ chối
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Friends List */}
      <div className="bg-white rounded-4xl p-6 shadow-sm border border-purple-50 space-y-3">
        <h2 className="text-base font-black text-purple-950">Danh sách bạn bè ({friends.length})</h2>
        {friends.length === 0 ? (
          <p className="text-sm text-gray-400">Chưa có bạn bè nào. Tìm và gửi lời mời phía trên nhé!</p>
        ) : (
          <div className="space-y-3">
            {friends.map((f) => {
              const lvl = rules[f.id] ?? "NONE";
              return (
                <div key={f.id} className="rounded-2xl bg-gray-50 p-4 flex items-center justify-between flex-wrap gap-3">
                  <div>
                    <div className="text-sm font-bold text-gray-900">{f.name || f.email}</div>
                    <div className="text-xs text-gray-500">{f.email}</div>
                  </div>
                  <div className="flex items-center flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-gray-500">
                      <Calendar className="h-3.5 w-3.5" /> Lịch:
                    </span>
                    <select
                      value={lvl}
                      onChange={(e) => handleShareLevel(f.id, e.target.value as "NONE" | "BUSY_ONLY" | "FULL")}
                      className="rounded-full border border-purple-100 bg-white px-3 py-1.5 text-xs font-bold text-purple-950"
                    >
                      <option value="NONE">Ẩn lịch</option>
                      <option value="BUSY_ONLY">Chỉ thấy bận</option>
                      <option value="FULL">Đầy đủ</option>
                    </select>
                    <Button size="sm" variant="secondary" onClick={() => startDirectChat(f.id)} icon={<MessageCircle className="h-3.5 w-3.5" />}>
                      Nhắn tin
                    </Button>
                    <button onClick={() => handleRemove(f.friendshipId)} className="p-2 text-red-500 hover:bg-red-50 rounded-full">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {outgoing.length > 0 && (
        <div className="bg-white rounded-4xl p-6 shadow-sm border border-purple-50 space-y-2">
          <h2 className="text-sm font-black text-gray-500">Đã gửi lời mời ({outgoing.length})</h2>
          {outgoing.map((r) => (
            <div key={r.friendshipId} className="flex items-center justify-between text-sm text-gray-700">
              <span>{r.name || r.email}</span>
              <button onClick={() => handleRemove(r.friendshipId)} className="text-xs font-bold text-red-500">
                Hủy lời mời
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
