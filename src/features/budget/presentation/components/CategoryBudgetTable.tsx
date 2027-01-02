"use client";

import { useRef, useState } from "react";
import { Pencil, Plus, TrendingDown, TrendingUp, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { CurrencyInput, IconButton, cn } from "@/shared/ui/components";
import { formatVND } from "@/shared/i18n/format";
import { colors } from "@/shared/theme/tokens";
import type { CategoryBudgetRow } from "../../domain/categoryBudget";
import type { Category } from "../types";
import { TagPill } from "./TagPill";

type Kind = Category["type"];

/** Presentation differences between income and expense tables, including colors, icons and labels. */
const KIND_STYLE = {
  INCOME: {
    Icon: TrendingUp,
    title: "text-emerald-900",
    icon: "text-emerald-500",
    addButton: "text-emerald-600 bg-emerald-50 hover:bg-emerald-100",
    actual: "text-emerald-600",
    titleKey: "categoryTable.incomeTitle",
    columnKey: "categoryTable.columnIncome",
    emptyKey: "categoryTable.incomeEmpty",
    totalKey: "categoryTable.incomeTotal",
  },
  EXPENSE: {
    Icon: TrendingDown,
    title: "text-red-900",
    icon: "text-red-500",
    addButton: "text-red-600 bg-red-50 hover:bg-red-100",
    actual: "text-red-500",
    titleKey: "categoryTable.expenseTitle",
    columnKey: "categoryTable.columnExpense",
    emptyKey: "categoryTable.expenseEmpty",
    totalKey: "categoryTable.expenseTotal",
  },
} as const;

interface CategoryBudgetTableProps {
  kind: Kind;
  rows: readonly CategoryBudgetRow<Category>[];
  totals: { planned: number; actual: number };
  /** Change the key with the month so the uncontrolled target input starts with that month's value. */
  periodKey: string;
  selectedCategoryId?: string | null;
  onToggleFilterCategory?: (category: Category) => void;
  onClearFilter?: () => void;
  onAddCategory: () => void;
  onEditCategory: (category: Category) => void;
  onGoalBlur: (categoryId: string, value: string, previous: number) => void;
}

interface PlannedGoalInputProps {
  categoryId: string;
  planned: number;
  placeholder: string;
  onGoalBlur: (categoryId: string, value: string, previous: number) => void;
}

function PlannedGoalInput({ categoryId, planned, placeholder, onGoalBlur }: PlannedGoalInputProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState("");
  const skipBlurSaveRef = useRef(false);
  const serverDigits = planned ? String(Math.round(planned)) : "";

  return (
    <CurrencyInput
      unstyled
      value={focused ? draft : serverDigits}
      onValueChange={setDraft}
      placeholder={placeholder}
      onFocus={() => {
        skipBlurSaveRef.current = false;
        setDraft(serverDigits);
        setFocused(true);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          skipBlurSaveRef.current = true;
          setDraft(serverDigits);
          e.currentTarget.blur();
        }
      }}
      onBlur={() => {
        setFocused(false);
        if (skipBlurSaveRef.current) {
          skipBlurSaveRef.current = false;
          return;
        }
        onGoalBlur(categoryId, draft, planned || 0);
      }}
      className="w-full rounded-lg bg-gray-50 border border-transparent px-2.5 py-1 text-right font-bold text-purple-950 focus:border-primary focus:bg-white outline-none"
    />
  );
}

/** Monthly planned and actual amounts by income or expense category. */
export function CategoryBudgetTable({
  kind,
  rows,
  totals,
  periodKey,
  selectedCategoryId,
  onToggleFilterCategory,
  onClearFilter,
  onAddCategory,
  onEditCategory,
  onGoalBlur,
}: CategoryBudgetTableProps) {
  const t = useTranslations("budget");
  const style = KIND_STYLE[kind];
  // Income above target is favorable, while expenses above target are unfavorable. Prefix increases with a plus sign.
  const isGood = (diff: number) => (kind === "INCOME" ? diff >= 0 : diff <= 0);
  const signed = (diff: number) => `${(kind === "INCOME" ? diff >= 0 : diff > 0) ? "+" : ""}${formatVND(diff)}`;
  const totalDiff = totals.actual - totals.planned;

  return (
    <div className="bg-white rounded-4xl p-6 shadow-sm border border-purple-50">
      <div className="flex items-center justify-between mb-4">
        <h3 className={cn("text-base font-black flex items-center gap-2", style.title)}>
          <style.Icon className={cn("h-4.5 w-4.5", style.icon)} />
          {t(style.titleKey)}
        </h3>
        <div className="flex items-center gap-2">
          {selectedCategoryId && onClearFilter && (
            <button
              type="button"
              onClick={onClearFilter}
              className="flex items-center gap-1 text-caption font-bold text-primary bg-purple-50 hover:bg-purple-100 px-2.5 py-1 rounded-full transition-colors"
            >
              <X className="h-3 w-3" /> {t("categoryTable.clearFilter")}
            </button>
          )}
          <button
            onClick={onAddCategory}
            className={cn("flex items-center gap-1 text-caption font-black px-3 py-1.5 rounded-full transition-all", style.addButton)}
          >
            <Plus className="h-3 w-3" /> {t("categoryTable.newCategory")}
          </button>
        </div>
      </div>

      <div className="overflow-x-auto max-h-[480px] overflow-y-auto scrollbar-thin">
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 bg-white z-10">
            <tr className="border-b border-purple-50 text-2xs font-black text-gray-400 uppercase tracking-wider bg-white">
              <th className="py-2.5">{t(style.columnKey)}</th>
              <th className="py-2.5 text-right w-32">{t("categoryTable.columnPlanned")}</th>
              <th className="py-2.5 text-right">{t("categoryTable.columnActual")}</th>
              <th className="py-2.5 text-right">{t("categoryTable.columnDiff")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-purple-50/50 text-xs font-semibold text-gray-700">
            {rows.map((cat) => {
              const isFiltered = selectedCategoryId === cat.id;
              return (
              <tr
                key={cat.id}
                onDoubleClick={() => onToggleFilterCategory?.(cat)}
                title={t("categoryTable.doubleClickFilterHint")}
                className={cn(
                  "transition-colors cursor-pointer select-none",
                  isFiltered ? "bg-purple-50/70 ring-1 ring-inset ring-primary/30" : "hover:bg-purple-50/20",
                )}
              >
                <td className="py-2.5 font-bold text-gray-900 flex items-center gap-2 group/cell">
                  <TagPill name={cat.name} color={cat.color || colors.primary} />
                  <IconButton
                    label={t("categoryTable.editCategory")}
                    className="sm:opacity-0 sm:group-hover/cell:opacity-100 focus-visible:opacity-100"
                    onClick={() => onEditCategory(cat)}
                  >
                    <Pencil className="h-3 w-3" />
                  </IconButton>
                </td>
                <td className="py-2.5 text-right">
                  <PlannedGoalInput
                    key={`${cat.id}-${periodKey}`}
                    categoryId={cat.id}
                    planned={cat.planned || 0}
                    placeholder={t("amountPlaceholder")}
                    onGoalBlur={onGoalBlur}
                  />
                </td>
                <td className={cn("py-2.5 text-right font-bold", style.actual)}>{formatVND(cat.actual)}</td>
                <td className={cn("py-2.5 text-right font-black", isGood(cat.diff) ? "text-emerald-600" : "text-red-500")}>
                  {signed(cat.diff)}
                </td>
              </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={4} className="py-8 text-center text-gray-400 font-medium">
                  {t(style.emptyKey)}
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="sticky bottom-0 bg-white z-10">
              <tr className="border-t border-purple-100 font-black text-xs text-purple-950 bg-white">
                <td className="py-3">{t(style.totalKey)}</td>
                <td className="py-3 text-right pr-2">{formatVND(totals.planned)}</td>
                <td className={cn("py-3 text-right", style.actual)}>{formatVND(totals.actual)}</td>
                <td className={cn("py-3 text-right", isGood(totalDiff) ? "text-emerald-600" : "text-red-500")}>{signed(totalDiff)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}
