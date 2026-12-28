import { useSyncExternalStore } from "react";
import { API_ROUTES } from "@/shared/config/routes";
import { USER_EVENTS } from "@/shared/config/userEvents";
import { apiRequest } from "./api";
import { subscribeToRealtime } from "./realtime";

type UserEvent = (typeof USER_EVENTS)[keyof typeof USER_EVENTS];
export type UserEventHandlers = Partial<Record<UserEvent, (payload: unknown) => void>>;

const RENEWAL_CHECK_MS = 30_000;

/** Everything on the page shares one channel, open while anyone uses it. */
const handlers = new Set<UserEventHandlers>();
const connectionListeners = new Set<() => void>();
let connected = false;
let close: (() => void) | null = null;

function setConnected(value: boolean) {
  if (connected === value) return;
  connected = value;
  connectionListeners.forEach((listener) => listener());
}

/** Join the signed-in user's own channel, and move to its next name when the server changes it. */
function open(): () => void {
  let stopped = false;
  let isJoining = false;
  let renewAt = 0;
  let leave = () => undefined as void;

  const join = async () => {
    isJoining = true;
    try {
      const { topic, expiresInMs } = await apiRequest<{ topic: string | null; expiresInMs?: number }>(API_ROUTES.realtime);
      if (stopped) return;
      leave();
      setConnected(false);
      renewAt = topic === null ? Infinity : Date.now() + (expiresInMs ?? Infinity);
      if (topic === null) return;
      leave = subscribeToRealtime({
        topic,
        handlers: Object.fromEntries(
          Object.values(USER_EVENTS).map((event) => [
            event,
            (payload: unknown) => handlers.forEach((entry) => entry[event]?.(payload)),
          ]),
        ),
        onConnectionChange: setConnected,
      });
    } catch {
      // Usually offline. renewAt is still in the past, so the next check tries again.
    } finally {
      isJoining = false;
    }
  };
  // Compares clock times instead of using one long timer, which stands still while the device sleeps.
  const check = () => {
    if (!isJoining && Date.now() >= renewAt) void join();
  };
  check();
  const timer = setInterval(check, RENEWAL_CHECK_MS);
  document.addEventListener("visibilitychange", check);

  return () => {
    stopped = true;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", check);
    leave();
    setConnected(false);
  };
}

/** Close the channel once nothing needs it. */
function closeIfUnused() {
  if (handlers.size > 0 || connectionListeners.size > 0) return;
  close?.();
  close = null;
}

/** Listen for the signed-in user's events. Returns a function that stops listening. */
export function subscribeToUserEvents(entry: UserEventHandlers): () => void {
  handlers.add(entry);
  close ??= open();
  return () => {
    handlers.delete(entry);
    closeIfUnused();
  };
}

function subscribeToConnection(listener: () => void): () => void {
  connectionListeners.add(listener);
  close ??= open();
  return () => {
    connectionListeners.delete(listener);
    closeIfUnused();
  };
}

/**
 * True while the user's events arrive live. Events sent while it is false are lost, so load the current state again
 * whenever it becomes true, and keep polling until then.
 */
export function useIsLive(): boolean {
  return useSyncExternalStore(subscribeToConnection, () => connected, () => false);
}
