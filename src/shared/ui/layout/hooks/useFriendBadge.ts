import { useEffect, useState } from "react";
import { apiRequest } from "@/shared/client/api";
import { API_ROUTES, ROUTES, isRouteActive } from "@/shared/config/routes";

const REFRESH_INTERVAL_MS = 30_000;

/**
 * The number on the Friends link, refreshed every 30 seconds. Moving between other pages does not refetch it. Entering
 * or leaving Friends or Messages does, because that is where the user reads messages and answers requests.
 */
export function useFriendBadge(pathname: string): number {
  const [count, setCount] = useState(0);
  const socialPage = [ROUTES.friends, ROUTES.messages].find((route) => isRouteActive(pathname, route)) ?? null;

  useEffect(() => {
    let active = true;
    const refresh = () => {
      apiRequest<{ count: number }>(API_ROUTES.friends.badge)
        .then((badge) => {
          if (active) setCount(badge.count);
        })
        // Keep the last known number. The next refresh tries again.
        .catch(() => undefined);
    };
    refresh();
    const timer = setInterval(refresh, REFRESH_INTERVAL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [socialPage]);

  return count;
}
