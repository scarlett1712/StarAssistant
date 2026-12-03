"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { API_ROUTES } from "@/shared/config/routes";
import { apiRequest } from "@/shared/client/api";
import { DEFAULT_USER_SETTINGS, type FontSizeScale, type UserSettingsData } from "@/shared/domain/settings";

const STORAGE_KEY = "star-user-settings";

const FONT_PX: Record<FontSizeScale, string> = {
  sm: "14px",
  md: "16px",
  lg: "18px",
};

function applyDomPreferences(settings: UserSettingsData) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("dark", settings.theme === "dark");
  root.style.fontSize = FONT_PX[settings.fontSize] ?? FONT_PX.md;
}

function readCachedSettings(): UserSettingsData {
  if (typeof window === "undefined") return DEFAULT_USER_SETTINGS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_USER_SETTINGS;
    return { ...DEFAULT_USER_SETTINGS, ...(JSON.parse(raw) as Partial<UserSettingsData>) };
  } catch {
    return DEFAULT_USER_SETTINGS;
  }
}

function writeCachedSettings(settings: UserSettingsData) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {}
}

interface SettingsContextValue {
  settings: UserSettingsData;
  loading: boolean;
  updateSettings: (patch: Partial<UserSettingsData>) => Promise<UserSettingsData>;
}

const SettingsContext = createContext<SettingsContextValue>({
  settings: DEFAULT_USER_SETTINGS,
  loading: false,
  updateSettings: async (patch) => ({ ...DEFAULT_USER_SETTINGS, ...patch }),
});

export function UserSettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<UserSettingsData>(() => readCachedSettings());
  const [loading, setLoading] = useState(true);
  // Always holds the latest settings so concurrent updates build on each other instead of on a stale closure.
  const settingsRef = useRef(settings);
  // Increments per update. Only the newest request may apply the server response.
  const latestRequest = useRef(0);

  const commit = useCallback((next: UserSettingsData) => {
    settingsRef.current = next;
    setSettings(next);
    applyDomPreferences(next);
    writeCachedSettings(next);
  }, []);

  useEffect(() => {
    applyDomPreferences(settings);
  }, [settings]);

  useEffect(() => {
    let cancelled = false;
    apiRequest<UserSettingsData>(API_ROUTES.settings)
      .then((remote) => {
        if (cancelled) return;
        commit({ ...DEFAULT_USER_SETTINGS, ...remote });
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [commit]);

  const updateSettings = useCallback(
    async (patch: Partial<UserSettingsData>) => {
      const requestId = ++latestRequest.current;
      const previous = settingsRef.current;
      const optimistic = { ...previous, ...patch };
      commit(optimistic);

      try {
        const saved = await apiRequest<UserSettingsData>(API_ROUTES.settings, {
          method: "PATCH",
          body: patch,
        });
        const merged = { ...DEFAULT_USER_SETTINGS, ...saved };
        // A newer update is in flight and already shows its own optimistic value. Its response will carry the full state.
        if (requestId === latestRequest.current) commit(merged);
        return merged;
      } catch (error) {
        // Roll back only the keys this update changed, and only if no later update has changed them again.
        const current = settingsRef.current;
        const reverted: UserSettingsData = { ...current };
        for (const key of Object.keys(patch) as (keyof UserSettingsData)[]) {
          if (current[key] === optimistic[key]) {
            (reverted as unknown as Record<string, unknown>)[key] = previous[key];
          }
        }
        commit(reverted);
        throw error;
      }
    },
    [commit],
  );

  return (
    <SettingsContext.Provider value={{ settings, loading, updateSettings }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useUserSettings() {
  return useContext(SettingsContext);
}
