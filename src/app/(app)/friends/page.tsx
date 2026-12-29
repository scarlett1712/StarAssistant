"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Calendar, Camera, Check, ChevronLeft, ChevronRight, MessageCircle, Search, Trash2, UserPlus, Users, UtensilsCrossed, Wallet, X } from "lucide-react";
import { apiRequest } from "@/shared/client/api";
import { getCachedData, setCachedData } from "@/shared/client/cacheSync";
import { API_ROUTES, diaryPhotoImageUrl, ROUTES, withQuery } from "@/shared/config/routes";
import { formatVND } from "@/shared/i18n/format";
import { Button, SegmentedControl, TextInput, useToast } from "@/shared/ui/components";

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

function toDateKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatTimeRange(startIso: string, endIso: string) {
  const fmt = (iso: string) =>
    new Date(iso).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", hour12: false });
  return `${fmt(startIso)}–${fmt(endIso)}`;
}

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

interface FeedPhoto {
  id: string;
  dateKey: string;
  takenAt: string;
  caption: string | null;
  visibility: string;
  isOwner: boolean;
  user: { id: string; name: string | null; username: string | null };
  meal: { mealName: string; calories: number | null; note: string | null } | null;
  transaction: { type: string; amount: number | null; note: string | null } | null;
}

interface SharedEvent {
  id: string;
  title: string;
  startAt: string;
  endAt: string;
  visibility: "BUSY_ONLY" | "FULL";
}

interface CalendarInvite {
  id: string;
  status: "INVITED" | "ACCEPTED" | "DECLINED";
  event: {
    id: string;
    title: string;
    startAt: string;
    endAt: string;
    user: { name: string | null };
  };
}

export default function FriendsPage() {
  const router = useRouter();
  const toast = useToast();

  const [tab, setTab] = useState<"friends" | "feed" | "calendar">("friends");
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [incoming, setIncoming] = useState<FriendItem[]>([]);
  const [outgoing, setOutgoing] = useState<FriendItem[]>([]);
  const [rules, setRules] = useState<Record<string, "NONE" | "BUSY_ONLY" | "FULL">>({});

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchUser[]>([]);
  const [searching, setSearching] = useState(false);

  const [feed, setFeed] = useState<FeedPhoto[]>([]);
  const [feedSearch, setFeedSearch] = useState("");
  const [feedAuthorFilter, setFeedAuthorFilter] = useState<string | null>(null);

  const [invites, setInvites] = useState<CalendarInvite[]>([]);
  const [unreadConvs, setUnreadConvs] = useState(0);
  const [selectedCalFriendId, setSelectedCalFriendId] = useState<string | null>(null);
  const [calMonthDate, setCalMonthDate] = useState(() => new Date());
  const [selectedCalDayKey, setSelectedCalDayKey] = useState<string>(() => toDateKey(new Date()));
  const [calSearch, setCalSearch] = useState("");
  const [friendEvents, setFriendEvents] = useState<SharedEvent[]>([]);
  const [friendCalLevel, setFriendCalLevel] = useState<string>("NONE");

  const load = useCallback(async () => {
    const cachedF = getCachedData<{ friends: FriendItem[]; incoming: FriendItem[]; outgoing: FriendItem[] }>("friends:list");
    const cachedRules = getCachedData<Record<string, "NONE" | "BUSY_ONLY" | "FULL">>("friends:rules");
    if (cachedF) {
      setFriends(cachedF.friends || []);
      setIncoming(cachedF.incoming || []);
      setOutgoing(cachedF.outgoing || []);
    }
    if (cachedRules) setRules(cachedRules);

    const [fData, calData, convData] = await Promise.all([
      apiRequest<{ friends: FriendItem[]; incoming: FriendItem[]; outgoing: FriendItem[] }>(API_ROUTES.friends.root),
      apiRequest<{ outgoingRules: ShareRule[] }>(API_ROUTES.calendarFriends).catch(() => ({ outgoingRules: [] })),
      apiRequest<{ hasUnread?: boolean }[]>(API_ROUTES.conversations).catch(() => []),
    ]);
    setFriends(fData.friends || []);
    setIncoming(fData.incoming || []);
    setOutgoing(fData.outgoing || []);
    setUnreadConvs(Array.isArray(convData) ? convData.filter((c) => c.hasUnread).length : 0);
    const map: Record<string, "NONE" | "BUSY_ONLY" | "FULL"> = {};
    for (const r of calData.outgoingRules || []) map[r.viewerId] = r.level;
    setRules(map);
    setCachedData("friends:list", fData);
    setCachedData("friends:rules", map);
  }, []);

  const loadFeed = useCallback(async () => {
    const cached = getCachedData<FeedPhoto[]>("friends:feed");
    if (cached) setFeed(cached);
    const list = await apiRequest<FeedPhoto[]>(withQuery(API_ROUTES.diary.feed, { limit: 60 })).catch(() => []);
    setFeed(list);
    setCachedData("friends:feed", list);
  }, []);

  const loadInvites = useCallback(async () => {
    const cached = getCachedData<CalendarInvite[]>("friends:invites");
    if (cached) setInvites(cached);
    const list = await apiRequest<CalendarInvite[]>(API_ROUTES.calendarInvites).catch(() => []);
    setInvites(list);
    setCachedData("friends:invites", list);
  }, []);

  const loadFriendCalendar = useCallback(async (friendId: string, monthDt: Date) => {
    const start = new Date(monthDt.getFullYear(), monthDt.getMonth(), 1).toISOString();
    const end = new Date(monthDt.getFullYear(), monthDt.getMonth() + 1, 0, 23, 59, 59, 999).toISOString();
    const data = await apiRequest<{ level: string; events: SharedEvent[] }>(
      withQuery(API_ROUTES.calendarFriends, { friendId, start, end }),
    ).catch(() => ({ level: "NONE", events: [] }));
    setFriendCalLevel(data.level);
    setFriendEvents(data.events || []);
  }, []);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  useEffect(() => {
    if (tab === "feed") loadFeed().catch(() => undefined);
    if (tab === "calendar") {
      loadInvites().catch(() => undefined);
      const targetId = selectedCalFriendId || friends[0]?.id;
      if (targetId) {
        loadFriendCalendar(targetId, calMonthDate).catch(() => undefined);
      }
    }
  }, [tab, friends, selectedCalFriendId, calMonthDate, loadFeed, loadInvites, loadFriendCalendar]);

  const filteredFeed = useMemo(() => {
    const q = feedSearch.trim().toLowerCase();
    return feed.filter((p) => {
      if (feedAuthorFilter && p.user.id !== feedAuthorFilter) return false;
      if (!q) return true;
      const hay = `${p.caption ?? ""} ${p.meal?.mealName ?? ""} ${p.user.name ?? ""} ${p.user.username ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [feed, feedSearch, feedAuthorFilter]);

  const filteredFriendEvents = useMemo(() => {
    const q = calSearch.trim().toLowerCase();
    if (!q) return friendEvents;
    return friendEvents.filter((ev) => ev.title.toLowerCase().includes(q));
  }, [friendEvents, calSearch]);

  const monthDays = useMemo(() => {
    const count = new Date(calMonthDate.getFullYear(), calMonthDate.getMonth() + 1, 0).getDate();
    return Array.from({ length: count }, (_, i) => new Date(calMonthDate.getFullYear(), calMonthDate.getMonth(), i + 1));
  }, [calMonthDate]);

  const leadingEmpty = useMemo(() => {
    const day = new Date(calMonthDate.getFullYear(), calMonthDate.getMonth(), 1).getDay();
    return day === 0 ? 6 : day - 1;
  }, [calMonthDate]);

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

  const handleInviteResponse = async (inviteId: string, status: "ACCEPTED" | "DECLINED") => {
    await apiRequest(API_ROUTES.calendarInvites, { method: "PATCH", body: { inviteId, status } });
    toast.success(status === "ACCEPTED" ? "Đã chấp nhận lời mời!" : "Đã từ chối");
    loadInvites();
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
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-black text-purple-950 flex items-center gap-2">
            <Users className="h-6 w-6 text-primary" />
            Bạn bè
          </h1>
          <p className="text-sm text-gray-500">Tìm bạn qua tên/email, xem Locket & lịch chung của bạn bè</p>
        </div>
        <SegmentedControl
          surface="white"
          options={[
            { value: "friends", label: "Bạn bè" },
            { value: "feed", label: "Locket" },
            { value: "calendar", label: "Lịch chung" },
          ]}
          value={tab}
          onChange={setTab}
          className="w-full sm:w-80"
        />
      </div>

      {tab === "friends" && (
        <>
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

          <div className="bg-white rounded-4xl p-6 shadow-sm border border-purple-50 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-black text-purple-950">Danh sách bạn bè ({friends.length})</h2>
              <Link
                href={ROUTES.messages}
                className="relative inline-flex items-center gap-1.5 rounded-full bg-purple-50 border border-purple-100 px-3.5 py-1.5 text-xs font-black text-primary hover:bg-purple-100 transition"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Nhắn tin
                {unreadConvs > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 inline-flex items-center justify-center rounded-full bg-danger text-white text-2xs font-black min-w-[18px] h-[18px] px-1">
                    {unreadConvs > 9 ? "9+" : unreadConvs}
                  </span>
                )}
              </Link>
            </div>
            {friends.length === 0 ? (
              <p className="text-sm text-gray-400">Chưa có bạn bè nào. Tìm và gửi lời mời phía trên nhé!</p>
            ) : (
              <div className="space-y-3">
                {friends.map((f) => {
                  const lvl = rules[f.id] ?? "NONE";
                  return (
                    <div key={f.id} className="rounded-2xl bg-gray-50 p-4 flex items-center justify-between flex-wrap gap-3">
                      <Link href={`${ROUTES.friends}/${f.id}`} className="group">
                        <div className="text-sm font-bold text-gray-900 group-hover:text-primary transition">
                          {f.name || f.email}
                        </div>
                        <div className="text-xs text-gray-500">{f.email}</div>
                      </Link>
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
        </>
      )}

      {tab === "feed" && (
        <div className="bg-white rounded-4xl p-6 shadow-sm border border-purple-50 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <h2 className="text-base font-black text-purple-950 flex items-center gap-2">
              <Camera className="h-4 w-4 text-primary" /> Feed Locket chung ({filteredFeed.length})
            </h2>
            <TextInput
              value={feedSearch}
              onChange={(e) => setFeedSearch(e.target.value)}
              placeholder="Tìm chú thích, món ăn, tên..."
              className="w-full sm:w-64 text-base sm:text-sm"
            />
          </div>

          {friends.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setFeedAuthorFilter(null)}
                className={`rounded-full px-3 py-1 text-xs font-bold border ${
                  !feedAuthorFilter ? "bg-primary text-white border-primary" : "bg-gray-50 text-gray-700 border-gray-200"
                }`}
              >
                Tất cả
              </button>
              {friends.map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFeedAuthorFilter(feedAuthorFilter === f.id ? null : f.id)}
                  className={`rounded-full px-3 py-1 text-xs font-bold border ${
                    feedAuthorFilter === f.id ? "bg-primary text-white border-primary" : "bg-gray-50 text-gray-700 border-gray-200"
                  }`}
                >
                  {f.name || f.email}
                </button>
              ))}
            </div>
          )}

          {filteredFeed.length === 0 ? (
            <p className="text-sm text-gray-400">Chưa có ảnh nào khớp bộ lọc.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredFeed.map((p) => (
                <div key={p.id} className="rounded-3xl overflow-hidden border border-purple-50 bg-gray-50">
                  <div className="relative aspect-square bg-gray-900">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={diaryPhotoImageUrl(p.id)} alt={p.caption || "Locket"} className="h-full w-full object-cover" />
                    {p.meal && (
                      <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-2xs font-bold text-white">
                        <UtensilsCrossed className="h-3 w-3" />
                        {p.meal.mealName}
                        {p.meal.calories !== null ? ` • ${p.meal.calories} kcal` : ""}
                      </span>
                    )}
                    {p.transaction && (
                      <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-2xs font-bold text-white">
                        <Wallet className="h-3 w-3" />
                        {p.transaction.amount !== null ? formatVND(p.transaction.amount) : "Chi tiêu"}
                      </span>
                    )}
                    {p.caption && (
                      <div className="absolute inset-x-3 bottom-3 text-center">
                        <span className="inline-block rounded-full bg-black/60 px-3 py-1 text-xs font-semibold text-white">
                          {p.caption}
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="p-3 flex items-center justify-between text-xs">
                    <Link href={`${ROUTES.friends}/${p.user.id}`} className="font-bold text-gray-900 hover:text-primary transition">
                      {p.isOwner ? "Bạn" : p.user.name || p.user.username || "Bạn bè"}
                    </Link>
                    <span className="text-gray-400">{p.dateKey}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "calendar" && (
        <div className="space-y-4">
          {invites.length > 0 && (
            <div className="bg-white rounded-4xl p-6 shadow-sm border border-purple-50 space-y-3">
              <h2 className="text-base font-black text-purple-950">Lời mời lịch chung ({invites.length})</h2>
              {invites.map((inv) => (
                <div key={inv.id} className="rounded-2xl bg-gray-50 p-4 flex items-center justify-between flex-wrap gap-3">
                  <div>
                    <div className="text-sm font-bold text-gray-900">{inv.event.title}</div>
                    <div className="text-xs text-gray-500">
                      Mời bởi {inv.event.user.name || "Bạn bè"} • {new Date(inv.event.startAt).toLocaleString("vi-VN")}
                    </div>
                  </div>
                  {inv.status === "INVITED" ? (
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => handleInviteResponse(inv.id, "ACCEPTED")}>Tham gia</Button>
                      <Button size="sm" variant="secondary" onClick={() => handleInviteResponse(inv.id, "DECLINED")}>Từ chối</Button>
                    </div>
                  ) : (
                    <span className="text-xs font-bold text-primary">
                      {inv.status === "ACCEPTED" ? "Đã tham gia" : "Đã từ chối"}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="bg-white rounded-4xl p-6 shadow-sm border border-purple-50 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <h2 className="text-base font-black text-purple-950">
                Lịch tháng {calMonthDate.getMonth() + 1}/{calMonthDate.getFullYear()}
              </h2>
              <div className="flex items-center gap-2">
                <TextInput
                  value={calSearch}
                  onChange={(e) => setCalSearch(e.target.value)}
                  placeholder="Tìm sự kiện..."
                  className="w-40 text-base sm:text-sm"
                />
                <button
                  onClick={() => setCalMonthDate(new Date(calMonthDate.getFullYear(), calMonthDate.getMonth() - 1, 1))}
                  className="p-1.5 rounded-full hover:bg-purple-50"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setCalMonthDate(new Date(calMonthDate.getFullYear(), calMonthDate.getMonth() + 1, 1))}
                  className="p-1.5 rounded-full hover:bg-purple-50"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {friends.length === 0 ? (
              <p className="text-sm text-gray-400">Kết bạn để xem lịch chung nhé!</p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {friends.map((f) => {
                    const active = (selectedCalFriendId || friends[0]?.id) === f.id;
                    return (
                      <button
                        key={f.id}
                        onClick={() => setSelectedCalFriendId(f.id)}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-bold border ${
                          active ? "bg-primary text-white border-primary" : "bg-gray-50 text-gray-700 border-gray-200"
                        }`}
                      >
                        {f.name || f.email}
                      </button>
                    );
                  })}
                </div>

                {friendCalLevel === "NONE" ? (
                  <p className="text-sm text-gray-400">Bạn này chưa chia sẻ lịch cho bạn.</p>
                ) : (
                  <>
                    <div className="grid grid-cols-7 gap-1.5 text-center text-2xs font-black text-gray-400">
                      {WEEKDAYS.map((wd) => (
                        <div key={wd}>{wd}</div>
                      ))}
                    </div>
                    <div className="grid grid-cols-7 gap-1.5">
                      {Array.from({ length: leadingEmpty }).map((_, i) => (
                        <div key={`e-${i}`} className="min-h-[68px]" />
                      ))}
                      {monthDays.map((d) => {
                        const k = toDateKey(d);
                        const dayEvents = filteredFriendEvents.filter((ev) => toDateKey(new Date(ev.startAt)) === k);
                        const isSelected = selectedCalDayKey === k;
                        return (
                          <button
                            type="button"
                            key={k}
                            onClick={() => setSelectedCalDayKey(k)}
                            className={`min-h-[72px] rounded-xl border p-1.5 space-y-1 text-left transition ${
                              isSelected
                                ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                                : "border-purple-50 bg-purple-50/20 hover:bg-purple-50/40"
                            }`}
                          >
                            <div className="text-2xs font-black text-gray-600">{d.getDate()}</div>
                            {dayEvents.slice(0, 3).map((ev) => {
                              const label =
                                ev.visibility === "BUSY_ONLY"
                                  ? `${formatTimeRange(ev.startAt, ev.endAt)} Bận`
                                  : ev.title;
                              return (
                                <div
                                  key={ev.id}
                                  className={`rounded-md px-1.5 py-0.5 text-2xs font-bold truncate ${
                                    ev.visibility === "BUSY_ONLY"
                                      ? "bg-gray-200 text-gray-600"
                                      : "bg-primary/15 text-primary"
                                  }`}
                                  title={label}
                                >
                                  {label}
                                </div>
                              );
                            })}
                            {dayEvents.length > 3 && (
                              <div className="text-2xs font-bold text-gray-400">+{dayEvents.length - 3}</div>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {(() => {
                      const dayList = filteredFriendEvents.filter(
                        (ev) => toDateKey(new Date(ev.startAt)) === selectedCalDayKey,
                      );
                      return (
                        <div className="rounded-2xl bg-purple-50/40 border border-purple-50 p-4 space-y-2">
                          <div className="text-xs font-black text-purple-950">
                            Khung giờ ngày {selectedCalDayKey}
                          </div>
                          {dayList.length === 0 ? (
                            <div className="text-xs text-gray-400">Rảnh cả ngày</div>
                          ) : (
                            <div className="space-y-1.5">
                              {dayList.map((ev) => (
                                <div
                                  key={ev.id}
                                  className="flex items-center justify-between gap-3 rounded-xl bg-white px-3 py-2 border border-purple-50"
                                >
                                  <span
                                    className={`text-xs font-bold ${
                                      ev.visibility === "BUSY_ONLY" ? "text-gray-600" : "text-purple-950"
                                    }`}
                                  >
                                    {ev.visibility === "BUSY_ONLY" ? "Bận" : ev.title}
                                  </span>
                                  <span
                                    className={`text-2xs font-bold px-2 py-0.5 rounded-full shrink-0 ${
                                      ev.visibility === "BUSY_ONLY"
                                        ? "bg-gray-200 text-gray-600"
                                        : "bg-primary/15 text-primary"
                                    }`}
                                  >
                                    {formatTimeRange(ev.startAt, ev.endAt)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
