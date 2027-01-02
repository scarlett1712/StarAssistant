import { appMonthRange, appYearMonth } from "@/shared/domain/time";
import { buildMonthlyBriefStats, type MonthlyBriefStats } from "../domain/monthlyBriefStats";
import { monthlyBriefRepository } from "../infrastructure/monthlyBriefRepository";
import { buildFallbackNarrative, generateNarrative } from "./briefNarrative";

/**
 * The brief of a month. Past months return the stored snapshot; the current month always recalculates stats so new
 * activity appears right away while preserving any saved narrative until the user regenerates it.
 */
export async function getMonthlyBrief(userId: string, year: number, month: number, now = new Date()) {
  const current = appYearMonth(now);
  const isPastMonth = year < current.year || (year === current.year && month < current.month);
  const existing = await monthlyBriefRepository.findBrief(userId, year, month);

  if (existing && isPastMonth) {
    const stats = existing.statsJson as unknown as MonthlyBriefStats;
    return {
      year: existing.year,
      month: existing.month,
      stats,
      narrative: existing.narrative ?? buildFallbackNarrative(stats),
      updatedAt: existing.updatedAt,
    };
  }

  const stats = await loadStats(userId, year, month);
  const narrative = existing?.narrative ?? buildFallbackNarrative(stats);
  return saveBrief(userId, stats, narrative);
}

/** Recalculate the month's numbers and have the AI write a new summary, replacing the saved brief. */
export async function regenerateMonthlyBrief(userId: string, year: number, month: number) {
  const stats = await loadStats(userId, year, month);
  return saveBrief(userId, stats, await generateNarrative(stats));
}

async function loadStats(userId: string, year: number, month: number): Promise<MonthlyBriefStats> {
  const activity = await monthlyBriefRepository.loadMonthData(userId, year, month, appMonthRange(year, month));
  return buildMonthlyBriefStats(year, month, activity);
}

async function saveBrief(userId: string, stats: MonthlyBriefStats, narrative: string) {
  const saved = await monthlyBriefRepository.upsertBrief(userId, stats.year, stats.month, stats, narrative);
  return {
    year: saved.year,
    month: saved.month,
    stats,
    narrative: saved.narrative ?? narrative,
    updatedAt: saved.updatedAt,
  };
}
