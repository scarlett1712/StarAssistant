import { API_ROUTES } from "@/shared/config/routes";
import { clearCache } from "./cacheSync";
import { STORAGE_KEYS } from "./storageKeys";

/**
 * localStorage entries that hold one user's private content or per-account state. They outlive the session, so on a
 * shared computer the next person to sign in would see the previous user's reminders and note positions.
 *
 * Harmless per-browser preferences (hidden hours, tag filters, tour completion) are kept so signing out does not reset
 * how the app looks.
 */
const USER_DATA_KEYS: readonly string[] = [
  STORAGE_KEYS.notificationLog,
  STORAGE_KEYS.notifiedReminders,
  STORAGE_KEYS.notifiedWaterSlots,
  STORAGE_KEYS.calendarTaskPositions,
  STORAGE_KEYS.dashboardTaskPositions,
  // Written by settingsContext. Its key is not in STORAGE_KEYS.
  "star-user-settings",
];

/** Remove one account's private data from this browser. Never throws: storage can be blocked. */
export function clearUserLocalData(storage: Pick<Storage, "removeItem"> | undefined = safeLocalStorage()): void {
  if (!storage) return;
  for (const key of USER_DATA_KEYS) {
    try {
      storage.removeItem(key);
    } catch {
      // Storage access can be blocked. Nothing more to do.
    }
  }
}

function safeLocalStorage(): Storage | undefined {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
}

/** Stop waiting for the server after this long, so a slow network can never keep someone signed in. */
const UNREGISTER_TIMEOUT_MS = 3000;

/**
 * Stop this browser receiving the signed-in user's push notifications.
 *
 * Without this the subscription stays attached to the account, so after signing out on a shared device the next person
 * still sees the previous user's reminder titles. Only this browser's subscription is removed: the user's other
 * devices keep working. Needs the session cookie, so call it before signing out. Never throws.
 */
export async function unregisterThisDevicePush(): Promise<void> {
  try {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager?.getSubscription();
    if (!subscription) return;

    // Tell the server first while the session is still valid, then drop the browser's own subscription.
    await fetch(API_ROUTES.webPush.subscription, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
      signal: AbortSignal.timeout(UNREGISTER_TIMEOUT_MS),
    }).catch(() => undefined);
    await subscription.unsubscribe().catch(() => false);
  } catch {
    // Signing out must never be blocked by notification cleanup.
  }
}

/** Everything that should be gone from this browser once the user signs out. */
export async function cleanUpBeforeSignOut(): Promise<void> {
  await unregisterThisDevicePush();
  clearUserLocalData();
  clearCache();
}
