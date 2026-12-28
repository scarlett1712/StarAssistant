"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Calendar, Camera, ChevronLeft, ChevronRight, MessageCircle, UtensilsCrossed, Wallet } from "lucide-react";
import { apiRequest } from "@/shared/client/api";
import { API_ROUTES, diaryPhotoImageUrl, ROUTES, withQuery } from "@/shared/config/routes";
import { formatVND } from "@/shared/i18n/format";
import { Button, Spinner } from "@/shared/ui/components";

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

interface FriendProfileResponse {
  user: { id: string; name: string | null; username: string | null; image: string | null };
  isSelf: boolean;
  calendarLevel: "NONE" | "BUSY_ONLY" | "FULL";
  photos: {
    id: string;
    dateKey: string;
    caption: string | null;
    meal: { mealName: string; calories: number | null } | null;
    transaction: { type: string; amount: number | null } | null;
  }[];
  events: {
    id: string;
    title: string;
    startAt: string;
    endAt: string;
    visibility: "BUSY_ONLY" | "FULL";
  }[];
}

function toDateKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function FriendProfilePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const friendId = params?.id ?? "";

  const [monthDate, setMonthDate] = useState(() => new Date());
  const [data, setData] = useState<FriendProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!friendId) return;
    setLoading(true);
    const start = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1).toISOString();
    const end = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0, 23, 59, 59, 999).toISOString();
    try {
      const res = await apiRequest<FriendProfileResponse>(
        withQuery(`${API_ROUTES.friends.root}/${encodeURIComponent(friendId)}`, { start, end }),
      );
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [friendId, monthDate]);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load]);

  const monthDays = useMemo(() => {
    const count = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0).getDate();
    return Array.from({ length: count }, (_, i) => new Date(monthDate.getFullYear(), monthDate.getMonth(), i + 1));
  }, [monthDate]);

  const leadingEmpty = useMemo(() => {
    const day = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1).getDay();
    return day === 0 ? 6 : day - 1;
  }, [monthDate]);

  const openChat = async () => {
    const conv = await apiRequest<{ id: string }>(API_ROUTES.conversations, {
      method: "POST",
      body: { type: "DIRECT", memberIds: [friendId] },
    });
    router.push(`${ROUTES.messages}?id=${conv.id}`);
  };

  if (loading || !data) {
    return (
      <div className="h-64 flex items-center justify-center">
        <Spinner className="h-10 w-10 text-primary" />
      </div>
    );
  }

  const displayName = data.user.name || data.user.username || "Bạn bè";
  const initial = displayName.slice(0, 1).toUpperCase();

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-4xl p-6 shadow-sm border border-purple-50 flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-4">
          <Link href={ROUTES.friends} className="p-2 rounded-full hover:bg-purple-50 text-primary">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <span className="h-14 w-14 rounded-full bg-primary/10 text-primary text-xl font-black flex items-center justify-center overflow-hidden shrink-0">
            {data.user.image ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={data.user.image} alt={displayName} className="h-full w-full object-cover" />
            ) : (
              initial
            )}
          </span>
          <div>
            <h1 className="text-xl font-black text-purple-950">{displayName}</h1>
            <p className="text-xs text-gray-500">
              {data.photos.length} Locket chia sẻ •{" "}
              {data.calendarLevel === "FULL"
                ? "Lịch đầy đủ"
                : data.calendarLevel === "BUSY_ONLY"
                  ? "Lịch chế độ chỉ bận"
                  : "Chưa chia sẻ lịch"}
            </p>
          </div>
        </div>
        {!data.isSelf && (
          <Button size="sm" onClick={openChat} icon={<MessageCircle className="h-4 w-4" />}>
            Nhắn tin
          </Button>
        )}
      </div>

      {/* Locket Gallery */}
      <div className="bg-white rounded-4xl p-6 shadow-sm border border-purple-50 space-y-4">
        <h2 className="text-base font-black text-purple-950 flex items-center gap-2">
          <Camera className="h-4 w-4 text-primary" /> Locket đã chia sẻ ({data.photos.length})
        </h2>
        {data.photos.length === 0 ? (
          <p className="text-sm text-gray-400">Chưa có ảnh Locket nào được chia sẻ.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.photos.map((p) => (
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
                <div className="px-3 py-2 text-xs text-gray-500 font-semibold">{p.dateKey}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Month Calendar Grid */}
      <div className="bg-white rounded-4xl p-6 shadow-sm border border-purple-50 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-black text-purple-950 flex items-center gap-2">
            <Calendar className="h-4 w-4 text-primary" /> Lịch tháng {monthDate.getMonth() + 1}/{monthDate.getFullYear()}
          </h2>
          <div className="flex gap-1">
            <button
              onClick={() => setMonthDate(new Date(monthDate.getFullYear(), monthDate.getMonth() - 1, 1))}
              className="p-1.5 rounded-full hover:bg-purple-50"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              onClick={() => setMonthDate(new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 1))}
              className="p-1.5 rounded-full hover:bg-purple-50"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {data.calendarLevel === "NONE" ? (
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
                const dayEvents = data.events.filter((ev) => toDateKey(new Date(ev.startAt)) === k);
                return (
                  <div key={k} className="min-h-[68px] rounded-xl border border-purple-50 bg-purple-50/20 p-1.5 space-y-1">
                    <div className="text-2xs font-black text-gray-600">{d.getDate()}</div>
                    {dayEvents.slice(0, 3).map((ev) => (
                      <div
                        key={ev.id}
                        className={`rounded-md px-1.5 py-0.5 text-2xs font-bold truncate ${
                          ev.visibility === "BUSY_ONLY"
                            ? "bg-gray-200 text-gray-500"
                            : "bg-primary/15 text-primary"
                        }`}
                        title={ev.visibility === "BUSY_ONLY" ? "Bận" : ev.title}
                      >
                        {ev.visibility === "BUSY_ONLY" ? "Bận" : ev.title}
                      </div>
                    ))}
                    {dayEvents.length > 3 && (
                      <div className="text-2xs font-bold text-gray-400">+{dayEvents.length - 3}</div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
