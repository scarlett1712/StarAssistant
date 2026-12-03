import { useEffect, useRef, type RefObject } from "react";
import { API_ROUTES } from "@/shared/config/routes";
import { apiRequest } from "@/shared/client/api";
import { isWithinQuietHours, type UserSettingsData } from "@/shared/domain/settings";
import { fetchWeatherSummary, formatBriefingMessage, formatGuestBriefingMessage, playStarChime } from "./starPersonalities";
import { selectBriefingItems, type BriefingEvent, type BriefingTag, type BriefingTask } from "./starBriefing";

interface Options {
  /** False until the component is on the page: the briefing needs the browser. */
  isMounted: boolean;
  isAuthenticated: boolean;
  settingsLoading: boolean;
  /** Always the latest settings, so a briefing that starts late uses the current weather city and personality. */
  settingsRef: RefObject<UserSettingsData>;
  speak: (text: string, durationMs?: number) => void;
}

/** Marks the session as briefed so the full briefing is given once per browser session, not on every page. */
const BRIEFED_KEY = "star-briefed";

/**
 * The greeting when the app opens:
 * - On the login screen (isAuthenticated = false): greet and give the weather, without marking the session as briefed.
 * - Inside the app (isAuthenticated = true): wait for the settings, then greet, give the weather and list today's
 *   schedule and tasks. Given once per session.
 */
export function useStarBriefing({ isMounted, isAuthenticated, settingsLoading, settingsRef, speak }: Options) {
  // The effect must not restart when the speak function or settings change; it reads the latest through refs.
  const speakRef = useRef(speak);
  useEffect(() => {
    speakRef.current = speak;
  }, [speak]);

  useEffect(() => {
    if (!isMounted || typeof window === "undefined") return;
    if (isAuthenticated && settingsLoading) return;
    if (isAuthenticated && sessionStorage.getItem(BRIEFED_KEY)) return;

    const now = new Date();
    const todayStr = now.toDateString();
    let cancelled = false;

    async function runBriefing() {
      const currentSettings = settingsRef.current;
      if (!isAuthenticated) {
        const weather = await fetchWeatherSummary(currentSettings.weatherCity, { allowGeolocation: false });
        if (cancelled) return;
        speakRef.current(formatGuestBriefingMessage(currentSettings.starPersonality, now.getHours(), weather), 7000);
        return;
      }

      const [weather, tasks, events, tags] = await Promise.all([
        fetchWeatherSummary(currentSettings.weatherCity),
        apiRequest<BriefingTask[]>(API_ROUTES.tasks).catch(() => []),
        apiRequest<BriefingEvent[]>(API_ROUTES.calendar).catch(() => []),
        apiRequest<BriefingTag[]>(API_ROUTES.tags).catch(() => []),
      ]);
      if (cancelled) return;
      sessionStorage.setItem(BRIEFED_KEY, "1");
      const { pendingTasks, todayEvents } = selectBriefingItems(tasks, events, tags, todayStr);
      speakRef.current(formatBriefingMessage(currentSettings.starPersonality, now.getHours(), weather, pendingTasks, todayEvents), 10000);
      if (currentSettings.starSoundEnabled && !isWithinQuietHours(currentSettings)) playStarChime();
    }

    const timer = setTimeout(() => void runBriefing(), 700);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isMounted, isAuthenticated, settingsLoading, settingsRef]);
}
