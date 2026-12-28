/** The year and month query parameters. A missing or out-of-range value falls back to the current one. */
export function yearMonthFrom(url: string, now = new Date()): { year: number; month: number } {
  const { searchParams } = new URL(url);
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const year = Math.trunc(Number(searchParams.get("year") || currentYear));
  const month = Math.trunc(Number(searchParams.get("month") || currentMonth));
  return {
    year: year >= 2000 && year <= 2100 ? year : currentYear,
    month: month >= 1 && month <= 12 ? month : currentMonth,
  };
}
