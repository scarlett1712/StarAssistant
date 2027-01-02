"use client";

import { useCallback, useEffect, useState } from "react";
import { Calendar, Camera, ChevronLeft, ChevronRight, Sparkles, UtensilsCrossed, Wallet } from "lucide-react";
import { apiRequest, isAbortError } from "@/shared/client/api";
import { getCachedData, setCachedData } from "@/shared/client/cacheSync";
import { useLatestRequest } from "@/shared/client/hooks";
import { API_ROUTES, withQuery } from "@/shared/config/routes";
import { formatVND } from "@/shared/i18n/format";
import { Button, Spinner } from "@/shared/ui/components";
import type { MonthlyBriefStats } from "@/features/brief/domain/monthlyBriefStats";

interface BriefResponse {
  year: number;
  month: number;
  stats: MonthlyBriefStats;
  narrative: string;
}

export default function MonthlyBriefPage() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [data, setData] = useState<BriefResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [regenerating, setRegenerating] = useState(false);
  const nextLoadSignal = useLatestRequest();

  const load = useCallback(async () => {
    const targetYear = year;
    const targetMonth = month;
    const signal = nextLoadSignal();
    const cacheKey = `brief:${targetYear}-${targetMonth}`;
    const cached = getCachedData<BriefResponse>(cacheKey);
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setData(null);
      setLoading(true);
    }
    try {
      const res = await apiRequest<BriefResponse>(withQuery(API_ROUTES.monthlyBrief, { year: targetYear, month: targetMonth }), { signal });
      if (signal.aborted) return;
      setData(res);
      setCachedData(cacheKey, res);
    } catch (err) {
      if (isAbortError(err)) return;
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [year, month, nextLoadSignal]);

  useEffect(() => {
    load();
  }, [load]);

  const handleRegenerate = async () => {
    const targetYear = year;
    const targetMonth = month;
    const cacheKey = `brief:${targetYear}-${targetMonth}`;
    setRegenerating(true);
    try {
      const res = await apiRequest<BriefResponse>(withQuery(API_ROUTES.monthlyBrief, { year: targetYear, month: targetMonth }), {
        method: "POST",
      });
      setCachedData(cacheKey, res);
      if (targetYear === year && targetMonth === month) {
        setData(res);
      }
    } finally {
      setRegenerating(false);
    }
  };

  const shift = (dir: -1 | 1) => {
    let m = month + dir;
    let y = year;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setMonth(m);
    setYear(y);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-black text-purple-950 flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-primary" />
            Star Monthly Brief
          </h1>
          <p className="text-sm text-gray-500">Tổng kết Locket, sức khỏe, lịch trình và tài chính theo tháng</p>
        </div>
        <div className="flex items-center gap-2 bg-white px-4 py-2 rounded-full border border-purple-100 shadow-sm">
          <button onClick={() => shift(-1)} className="p-1 hover:bg-purple-50 rounded-full">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-sm font-black text-purple-950 min-w-[110px] text-center">
            Tháng {month}/{year}
          </span>
          <button onClick={() => shift(1)} className="p-1 hover:bg-purple-50 rounded-full">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {loading || !data ? (
        <div className="h-64 flex items-center justify-center">
          <Spinner className="h-10 w-10 text-primary" />
        </div>
      ) : (
        <>
          <div className="bg-white rounded-4xl p-6 shadow-sm border border-purple-100 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <h2 className="text-base font-black text-purple-950">Lời nhắn từ Bé Sao ⭐</h2>
              <Button size="sm" loading={regenerating} onClick={handleRegenerate} icon={<Sparkles className="h-4 w-4" />}>
                Viết lại bằng Star AI
              </Button>
            </div>
            <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-line">{data.narrative}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-3xl p-5 border border-purple-50 shadow-sm space-y-2">
              <div className="flex items-center gap-2 text-primary font-black text-sm">
                <Camera className="h-4 w-4" /> Locket & Nhật ký
              </div>
              <div className="text-2xl font-black text-purple-950">{data.stats.locket.photoCount} ảnh</div>
              <div className="text-xs text-gray-500">
                {data.stats.locket.journalDays} ngày viết nhật ký
                {data.stats.locket.topMood ? ` • Mood: ${data.stats.locket.topMood}` : ""}
              </div>
            </div>

            <div className="bg-white rounded-3xl p-5 border border-purple-50 shadow-sm space-y-2">
              <div className="flex items-center gap-2 text-emerald-600 font-black text-sm">
                <UtensilsCrossed className="h-4 w-4" /> Ăn uống & Nước
              </div>
              <div className="text-2xl font-black text-purple-950">
                {data.stats.health.avgCaloriesPerActiveDay} kcal
              </div>
              <div className="text-xs text-gray-500">
                {data.stats.health.mealsCount} bữa • ~{data.stats.health.avgWaterMlPerActiveDay} ml nước/ngày
              </div>
            </div>

            <div className="bg-white rounded-3xl p-5 border border-purple-50 shadow-sm space-y-2">
              <div className="flex items-center gap-2 text-indigo-600 font-black text-sm">
                <Calendar className="h-4 w-4" /> Lịch & Nhiệm vụ
              </div>
              <div className="text-2xl font-black text-purple-950">{data.stats.schedule.completionRate}%</div>
              <div className="text-xs text-gray-500">
                {data.stats.schedule.tasksCompleted}/{data.stats.schedule.tasksTotal} việc •{" "}
                {data.stats.schedule.eventsCount} sự kiện
              </div>
            </div>

            <div className="bg-white rounded-3xl p-5 border border-purple-50 shadow-sm space-y-2">
              <div className="flex items-center gap-2 text-rose-600 font-black text-sm">
                <Wallet className="h-4 w-4" /> Tài chính
              </div>
              <div className="text-2xl font-black text-purple-950">{formatVND(data.stats.finance.net)}</div>
              <div className="text-xs text-gray-500">
                Thu {formatVND(data.stats.finance.income)} • Chi {formatVND(data.stats.finance.expense)}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
