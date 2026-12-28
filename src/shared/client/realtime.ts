import type { RealtimeClient } from "@supabase/realtime-js";

// Next.js replaces these while building, so each one must be written out in full.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let client: Promise<RealtimeClient> | null = null;

/** One shared connection. The library is loaded on first use, so other pages do not download it. */
function getClient(url: string, key: string): Promise<RealtimeClient> {
  client ??= import("@supabase/realtime-js").then(
    ({ RealtimeClient }) => new RealtimeClient(`${url.replace(/\/+$/, "")}/realtime/v1`, { params: { apikey: key } }),
  );
  return client;
}

/** The client returns the old channel while it is still being removed, so a new subscription waits for removals. */
let removals: Promise<unknown> = Promise.resolve();

export interface RealtimeSubscription {
  topic: string;
  /** Called with the contents of each event, by event name. */
  handlers: Record<string, (payload: unknown) => void>;
  /** True once events arrive live, false whenever the connection is lost. The client reconnects by itself. */
  onConnectionChange: (connected: boolean) => void;
}

/**
 * Listen for events on a channel and return a function that stops listening. Does nothing when Supabase is not
 * configured, so callers must keep a polling fallback.
 *
 * Channels are public: anyone with the site's publishable key who knows a topic can listen and send to it. Use only
 * topics that cannot be guessed, such as the user's own (see userEvents.ts).
 */
export function subscribeToRealtime({ topic, handlers, onConnectionChange }: RealtimeSubscription): () => void {
  if (!SUPABASE_URL || !SUPABASE_KEY) return () => undefined;

  let stopped = false;
  let stop = () => undefined as void;
  void Promise.all([getClient(SUPABASE_URL, SUPABASE_KEY), removals])
    .then(([realtime]) => {
      if (stopped) return;
      const channel = realtime.channel(topic);
      for (const [event, handler] of Object.entries(handlers)) {
        channel.on("broadcast", { event }, ({ payload }) => {
          if (!stopped) handler(payload);
        });
      }
      channel.subscribe((status) => {
        if (!stopped) onConnectionChange(status === "SUBSCRIBED");
      });
      stop = () => {
        removals = realtime.removeChannel(channel).catch(() => undefined);
      };
    })
    .catch((error) => {
      // Usually an offline browser that could not download the library. Allow the next subscription to try again.
      client = null;
      console.warn("Realtime unavailable, using polling:", error);
    });

  return () => {
    stopped = true;
    stop();
  };
}
