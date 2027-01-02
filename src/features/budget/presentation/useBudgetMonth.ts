import { useSession } from "next-auth/react";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { Account, Category, Goal, Transaction } from "@/features/budget/presentation/types";
import { fetchWithCache, getCachedData } from "@/shared/client/cacheSync";
import { apiErrorMessage, apiRequest, isAbortError } from "@/shared/client/api";
import { useToast } from "@/shared/ui/components";
import { useTranslations } from "next-intl";
import { API_ROUTES, withQuery } from "@/shared/config/routes";
import { useDataSync, useLatestRequest } from "@/shared/client/hooks";

interface BudgetOverviewPayload {
  accounts?: Account[];
  categories?: Category[];
  goals?: Goal[];
  transactions?: Transaction[];
}

interface PeriodDataState {
  periodKey: string;
  accounts: Account[];
  categories: Category[];
  goals: Goal[];
  transactions: Transaction[];
}

const EMPTY_PERIOD_DATA: PeriodDataState = {
  periodKey: "",
  accounts: [],
  categories: [],
  goals: [],
  transactions: [],
};

export function useBudgetMonth() {
  const tBudget = useTranslations("budget");
  const { data: session, status: sessionStatus } = useSession();
  const userId = session?.user?.id;
  // Date state
  const [currentYear, setCurrentYear] = useState<number>(() => new Date().getFullYear());
  const [currentMonth, setCurrentMonth] = useState<number>(() => new Date().getMonth() + 1); // 1-indexed
  const currentPeriodKey = `${currentYear}-${currentMonth}`;

  // Data state tagged with its periodKey so one month's goals/transactions can never render under another month.
  const [periodData, setPeriodData] = useState<PeriodDataState>(EMPTY_PERIOD_DATA);
  const [fetching, setFetching] = useState<boolean>(true);
  const activeFetchPeriodRef = useRef<string>("");

  // Report states
  const [reportRange, setReportRange] = useState<"week" | "month" | "year">("month");
  const [yearTransactions, setYearTransactions] = useState<Transaction[]>([]);
  const nextYearSignal = useLatestRequest();

  const toast = useToast();
  const nextMonthSignal = useLatestRequest();

  /** Load the selected month's data. Cancel superseded requests so a previous month's results cannot replace the current ones. */
  const fetchData = (targetYear = currentYear, targetMonth = currentMonth) => {
    if (!userId) return;
    const targetPeriodKey = `${targetYear}-${targetMonth}`;
    activeFetchPeriodRef.current = targetPeriodKey;
    const signal = nextMonthSignal();
    const url = withQuery(API_ROUTES.budget.root, { year: targetYear, month: targetMonth });
    fetchWithCache<BudgetOverviewPayload>(
      url,
      { signal },
      {
        onData: (data) => {
          if (signal.aborted || activeFetchPeriodRef.current !== targetPeriodKey) return;
          setPeriodData({
            periodKey: targetPeriodKey,
            accounts: data.accounts || [],
            categories: data.categories || [],
            goals: data.goals || [],
            transactions: data.transactions || [],
          });
          setFetching(false);
        },
      },
    ).catch((e) => {
      if (isAbortError(e) || activeFetchPeriodRef.current !== targetPeriodKey) return;
      toast.error(apiErrorMessage(e, tBudget("toast.loadFailed")));
      setFetching(false);
    });
  };

  // The effect below must run when the month or user changes, not whenever fetchData is recreated on each render.
  const loadMonth = useEffectEvent(() => {
    if (!userId) return;
    const url = withQuery(API_ROUTES.budget.root, { year: currentYear, month: currentMonth });
    const hasCached = getCachedData<BudgetOverviewPayload>(`GET:${url}`) !== null;
    if (!hasCached) setFetching(true);
    fetchData(currentYear, currentMonth);
  });
  useEffect(() => {
    loadMonth();
  }, [userId, currentYear, currentMonth]);

  useDataSync(() => fetchData(), { domains: ["budget"] });

  const setGoals = useCallback(
    (updater: Goal[] | ((prev: Goal[], activePeriodKey: string) => Goal[])) => {
      setPeriodData((prev) => ({
        ...prev,
        goals: typeof updater === "function" ? updater(prev.goals, prev.periodKey) : updater,
      }));
    },
    [],
  );

  // Load annual transactions while viewing the annual report.
  const [yearRefresh, setYearRefresh] = useState(0);
  useDataSync(() => setYearRefresh((n) => n + 1), { domains: ["budget"] });

  useEffect(() => {
    if (reportRange !== "year" || !userId) return;
    const signal = nextYearSignal();
    apiRequest<Transaction[]>(withQuery(API_ROUTES.budget.transactions, { year: currentYear }), { signal })
      .then(setYearTransactions)
      .catch((e) => {
        if (!isAbortError(e)) toast.error(apiErrorMessage(e, tBudget("toast.loadFailed")));
      });
  }, [reportRange, currentYear, userId, yearRefresh, nextYearSignal, toast, tBudget]);

  // If the month just changed and its data has not been applied to state yet, read from memory cache for instant display
  // or show loading so the previous month's goals/transactions are never rendered under the new month.
  const isCurrentPeriodLoaded = periodData.periodKey === currentPeriodKey;
  const instantCached =
    !isCurrentPeriodLoaded && userId
      ? getCachedData<BudgetOverviewPayload>(
          `GET:${withQuery(API_ROUTES.budget.root, { year: currentYear, month: currentMonth })}`,
        )
      : null;

  const accounts = isCurrentPeriodLoaded ? periodData.accounts : instantCached?.accounts ?? [];
  const categories = isCurrentPeriodLoaded ? periodData.categories : instantCached?.categories ?? periodData.categories;
  const goals = isCurrentPeriodLoaded ? periodData.goals : instantCached?.goals ?? [];
  const transactions = isCurrentPeriodLoaded ? periodData.transactions : instantCached?.transactions ?? [];
  const loading =
    sessionStatus === "loading" || (!isCurrentPeriodLoaded && instantCached === null && (fetching || !!userId));

  return {
    currentYear,
    setCurrentYear,
    currentMonth,
    setCurrentMonth,
    accounts,
    categories,
    goals,
    setGoals,
    transactions,
    loading,
    reportRange,
    setReportRange,
    yearTransactions,
    fetchData,
  };
}
