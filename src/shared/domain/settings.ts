import { ROUTES } from "@/shared/config/routes";

export type ThemeMode = "light" | "dark";
export type FontSizeScale = "sm" | "md" | "lg";
export type WeatherCity = "auto" | "hanoi" | "hcm" | "danang";
export type StarPersonality = "cute" | "cool" | "tsundere" | "energetic" | "zen";

export interface UserSettingsData {
  theme: ThemeMode;
  fontSize: FontSizeScale;
  notificationsEnabled: boolean;
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  defaultStartRoute: string;
  weatherCity: WeatherCity;
  starRoamEnabled: boolean;
  starPersonality: StarPersonality;
  starSoundEnabled: boolean;
}

/** Pages a user may choose as their landing page after signing in. Also the allowlist for the post-login redirect. */
export const START_ROUTES = [
  ROUTES.dashboard,
  ROUTES.diary,
  ROUTES.nutrition,
  ROUTES.calendar,
  ROUTES.budget,
  ROUTES.chat,
] as const;

export function isStartRoute(route: string): route is (typeof START_ROUTES)[number] {
  return (START_ROUTES as readonly string[]).includes(route);
}

export const DEFAULT_USER_SETTINGS: UserSettingsData = {
  theme: "light",
  fontSize: "md",
  notificationsEnabled: true,
  quietHoursEnabled: false,
  quietStart: "23:00",
  quietEnd: "07:00",
  defaultStartRoute: ROUTES.dashboard,
  weatherCity: "auto",
  starRoamEnabled: true,
  starPersonality: "cute",
  starSoundEnabled: true,
};

export const STAR_PERSONALITIES: readonly StarPersonality[] = [
  "cute",
  "cool",
  "tsundere",
  "energetic",
  "zen",
];

export const WEATHER_CITY_COORDS: Record<Exclude<WeatherCity, "auto">, { lat: number; lon: number }> = {
  hanoi: { lat: 21.0285, lon: 105.8542 },
  hcm: { lat: 10.8231, lon: 106.6297 },
  danang: { lat: 16.0544, lon: 108.2022 },
};

type QuietHoursSettings = Pick<UserSettingsData, "quietHoursEnabled" | "quietStart" | "quietEnd">;

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
};

/**
 * Whether a time of day, given as minutes since midnight, falls inside the quiet hours.
 * Handles spans that cross midnight, such as 23:00-07:00.
 */
export function isQuietAtMinute(settings: QuietHoursSettings, minuteOfDay: number): boolean {
  if (!settings.quietHoursEnabled) return false;
  const start = toMinutes(settings.quietStart);
  const end = toMinutes(settings.quietEnd);
  if (start === end) return false;
  if (start < end) return minuteOfDay >= start && minuteOfDay < end;
  return minuteOfDay >= start || minuteOfDay < end;
}

/**
 * Whether now is inside the user's quiet hours on the clock of the machine running this code. Right for the browser,
 * where that clock is the user's own. The server runs in UTC, so it must use isQuietAtMinute with Vietnam's clock.
 */
export function isWithinQuietHours(settings: QuietHoursSettings, now: Date = new Date()): boolean {
  return isQuietAtMinute(settings, now.getHours() * 60 + now.getMinutes());
}
