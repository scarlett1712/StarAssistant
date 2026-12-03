import { useEffect, useState } from "react";
import { format } from "date-fns";
import { fetchWithCache } from "@/shared/client/cacheSync";
import { useDataSync } from "@/shared/client/hooks";
import { API_ROUTES, withQuery } from "@/shared/config/routes";
import type { ProfileResponse } from "@/shared/client/apiTypes";
import { mealLoadWindow } from "@/features/nutrition/domain/mealCalendar";
import type { Meal } from "./components/mealTypes";

/**
 * The meals for the month around `selectedDate` (plus the last 7 days for the chart) and the user's profile, kept in
 * step with the server and with other tabs. Cached data shows at once, then is replaced by the fresh response.
 */
export function useMeals(selectedDate: Date) {
  const [meals, setMeals] = useState<Meal[]>([]);
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);

  /** Load meals for the visible window. The unscoped list returns only the most recent meals, so it is not enough here. */
  async function loadMeals(forDate: Date = selectedDate) {
    const { from, to } = mealLoadWindow(forDate, new Date());
    try {
      fetchWithCache<Meal[]>(withQuery(API_ROUTES.meals.root, { from: from.toISOString(), to: to.toISOString() }), undefined, {
        onInstant: (cached) => {
          if (cached) {
            setMeals(cached);
            setLoading(false);
          }
        },
        onFresh: (data) => {
          setMeals(data);
          setLoading(false);
        },
      }).catch((e) => {
        console.error(e);
        setLoading(false);
      });
    } catch (e) {
      console.error(e);
      setLoading(false);
    }
  }

  async function loadProfile() {
    try {
      fetchWithCache<ProfileResponse>(API_ROUTES.profile, undefined, {
        onInstant: (cached) => { if (cached) setProfile(cached); },
        onFresh: (data) => setProfile(data),
      }).catch(console.error);
    } catch (e) {
      console.error(e);
    }
  }

  useEffect(() => {
    loadProfile();
  }, []);

  // Reload when the user moves to another month, not only on the first render.
  const visibleMonth = format(selectedDate, "yyyy-MM");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- show cached meals at once, then the fresh response
    loadMeals(selectedDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadMeals reads selectedDate, which visibleMonth tracks.
  }, [visibleMonth]);

  useDataSync(() => loadMeals(), { domains: ["meals"] });

  return { meals, profile, loading, loadMeals };
}
