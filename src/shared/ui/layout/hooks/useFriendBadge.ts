import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { apiRequest } from "@/shared/client/api";
import { subscribeToUserEvents, useIsLive } from "@/shared/client/userEvents";
import { API_ROUTES, ROUTES, isRouteActive } from "@/shared/config/routes";
import { USER_EVENTS } from "@/shared/config/userEvents";

/** Without a live connection, changes are found only by asking. */
const POLLING_REFRESH_MS = 30_000;
/** With one, this only catches an event that got lost. */
const LIVE_REFRESH_MS = 5 * 60_000;
/** Several messages in a row cause one refresh, and a message read right away is no longer counted. */
const EVENT_DELAY_MS = 1_500;
const BADGE_CHANGED_EVENT = "star:friend-badge-changed";

/** Tell the sidebar Friends badge to refresh immediately (e.g. after reading a chat or answering a request). */
export function notifyFriendBadgeChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(BADGE_CHANGED_EVENT));
  }
}

/**
 * The number on the Friends link. Live events refresh it, and so does entering or leaving Friends or Messages, because
 * that is where the user reads messages and answers requests. Moving between other pages does not.
 */
export function useFriendBadge(pathname: string): number {
  const [count, setCount] = useState(0);
  const myUserId = useSession().data?.user?.id;
  /** In a ref, so the session finishing loading does not cause another request. */
  const myUserIdRef = useRef(myUserId);
  useEffect(() => {
    myUserIdRef.current = myUserId;
  }, [myUserId]);
  const isLive = useIsLive();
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
    const timer = setInterval(refresh, isLive ? LIVE_REFRESH_MS : POLLING_REFRESH_MS);

    let delayed: ReturnType<typeof setTimeout> | undefined;
    const refreshSoon = () => {
      clearTimeout(delayed);
      delayed = setTimeout(refresh, EVENT_DELAY_MS);
    };
    const unsubscribe = subscribeToUserEvents({
      [USER_EVENTS.newMessage]: (payload) => {
        const { message } = (payload ?? {}) as { message?: { senderId?: unknown } };
        // Their own messages, which also arrive here, never add to the number.
        if (!message?.senderId || message.senderId !== myUserIdRef.current) refreshSoon();
      },
      [USER_EVENTS.badgeChanged]: refreshSoon,
    });
    const onLocalChange = () => refreshSoon();
    window.addEventListener(BADGE_CHANGED_EVENT, onLocalChange);
    return () => {
      active = false;
      clearInterval(timer);
      clearTimeout(delayed);
      window.removeEventListener(BADGE_CHANGED_EVENT, onLocalChange);
      unsubscribe();
    };
  }, [socialPage, isLive]);

  return count;
}
