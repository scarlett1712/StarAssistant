"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Info, Sparkles, TrendingUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { apiRequest } from "@/shared/client/api";
import { API_ROUTES, ROUTES, withQuery } from "@/shared/config/routes";
import { formatVND } from "@/shared/i18n/format";
import type { FinanceInsightsReport } from "@/features/budget/domain/financeInsights";

interface FinanceInsightsCardProps {
  year: number;
  month: number;
}

export function FinanceInsightsCard({ year, month }: FinanceInsightsCardProps) {
  const t = useTranslations("budget.insights");
  const [report, setReport] = useState<FinanceInsightsReport | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<FinanceInsightsReport>(withQuery(API_ROUTES.budget.insights, { year, month }))
      .then((data) => {
        if (active) setReport(data);
      })
      .catch(() => {
        if (active) setReport(null);
      });
    return () => {
      active = false;
    };
  }, [year, month]);

  if (!report) return null;

  return (
    <div className="bg-white rounded-4xl p-6 shadow-sm border border-purple-50 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h3 className="text-base font-black text-purple-950 flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-primary" />
            {t("title", { month: String(month), year: String(year) })}
          </h3>
          <p className="text-xs text-gray-500 mt-0.5">
            {t("burnRate")}{" "}
            <span className="font-bold text-gray-800">
              {formatVND(report.burnRatePerDay)}
              {t("perDay")}
            </span>
            {" • "}
            {t("projected")}{" "}
            <span className="font-bold text-gray-800">{formatVND(report.projectedMonthExpense)}</span>
          </p>
        </div>
        <Link
          href={`${ROUTES.brief}?year=${year}&month=${month}`}
          className="inline-flex items-center gap-1.5 rounded-full bg-purple-50 px-3.5 py-2 text-xs font-black text-primary hover:bg-purple-100 transition"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {t("briefBtn", { month: String(month) })}
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {report.suggestions.map((s) => {
          const Icon =
            s.severity === "danger"
              ? AlertTriangle
              : s.severity === "positive"
                ? CheckCircle2
                : Info;
          const tone =
            s.severity === "danger"
              ? "bg-red-50 border-red-100 text-red-700"
              : s.severity === "warning"
                ? "bg-amber-50 border-amber-100 text-amber-800"
                : s.severity === "positive"
                  ? "bg-emerald-50 border-emerald-100 text-emerald-700"
                  : "bg-purple-50 border-purple-100 text-purple-800";
          return (
            <div key={s.id} className={`rounded-2xl border p-3.5 flex gap-2.5 ${tone}`}>
              <Icon className="h-4 w-4 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="text-xs font-black">{s.title}</div>
                <div className="text-xs opacity-90 leading-relaxed">{s.message}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
