/**
 * Application page, API and public asset paths.
 * Shared by the server, client and domain layers. ESLint enforces route constants elsewhere.
 *
 * Exceptions: src/proxy.ts needs a literal config.matcher for static analysis by Next.js,
 * and public/sw.js cannot import modules.
 */

/** Page routes. */
export const ROUTES = {
  home: "/",
  login: "/login",
  register: "/register",
  forgotPassword: "/forgot-password",
  dashboard: "/dashboard",
  diary: "/diary",
  nutrition: "/nutrition",
  calendar: "/calendar",
  budget: "/budget",
  brief: "/brief",
  friends: "/friends",
  messages: "/messages",
  chat: "/chat",
  settings: "/settings",
  setup: {
    profile: "/setup/profile",
    notifications: "/setup/notifications",
    water: "/setup/water",
  },
} as const;

/** Endpoint API (route handler trong `src/app/api`). */
export const API_ROUTES = {
  auth: {
    session: "/api/auth/session",
    register: "/api/auth/register",
    changePassword: "/api/auth/change-password",
    forgotPassword: "/api/auth/forgot-password",
    resetPassword: "/api/auth/reset-password",
  },
  budget: {
    root: "/api/budget",
    accounts: "/api/budget/accounts",
    categories: "/api/budget/categories",
    goals: "/api/budget/goals",
    transactions: "/api/budget/transactions",
    insights: "/api/budget/insights",
  },
  monthlyBrief: "/api/monthly-brief",
  friends: {
    root: "/api/friends",
    search: "/api/friends/search",
    badge: "/api/friends/badge",
  },
  calendar: "/api/calendar",
  calendarFriends: "/api/calendar/friends",
  calendarShare: "/api/calendar/share",
  calendarInvites: "/api/calendar/invites",
  conversations: "/api/conversations",
  realtime: "/api/realtime",
  tasks: "/api/tasks",
  tags: "/api/tags",
  meals: {
    root: "/api/meals",
    estimate: "/api/meals/estimate",
    suggestPortions: "/api/meals/suggest-portions",
  },
  water: "/api/water",
  diary: {
    root: "/api/diary",
    photos: "/api/diary/photos",
    feed: "/api/diary/feed",
    photoShare: "/api/diary/photos/share",
  },
  profile: "/api/profile",
  settings: "/api/settings",
  chat: "/api/chat",
  search: "/api/search",
  webPush: {
    subscription: "/api/web-push/subscription",
    test: "/api/web-push/test",
    sync: "/api/web-push/sync",
  },
} as const;

/** Static assets served from public/. */
export const ASSETS = {
  mascotIcon: "/chatbot-star.png",
} as const;

/** URL of one diary photo's image. List endpoints omit the base64 data, so <img src> points here. */
export const diaryPhotoImageUrl = (id: string) => `${API_ROUTES.diary.photos}/${encodeURIComponent(id)}/image`;

/** URL of a user's avatar. The version changes with the picture, so browsers may cache each URL for good. */
export const userAvatarUrl = (userId: string, version: string) =>
  `/api/users/${encodeURIComponent(userId)}/avatar?v=${encodeURIComponent(version)}`;

/** URL of one chat message's attached image. List and realtime payloads point here instead of embedding base64. */
export const conversationMessageImageUrl = (conversationId: string, messageId: string) =>
  `${API_ROUTES.conversations}/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/image`;

export type QueryValue = string | number | boolean | null | undefined;

/**
 * Append query parameters, encoding each value and skipping undefined and null.
 * `withQuery(API_ROUTES.tasks, { id, mode })` → `/api/tasks?id=..&mode=..`.
 */
export function withQuery(path: string, params: Record<string, QueryValue>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) search.append(key, String(value));
  }
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}

/** Match a route or one of its descendants. For example, /chat matches /chat/abc but excludes /chatbot. */
export function isRouteActive(pathname: string, route: string): boolean {
  return pathname === route || pathname.startsWith(`${route}/`);
}
