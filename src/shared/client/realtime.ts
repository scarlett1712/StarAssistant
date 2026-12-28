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
  /** Called for each event name. Contents are deliberately not passed on, see subscribeToRealtime. */
  handlers: Record<string, () => void>;
  /** True once events arrive live, false whenever the connection is lost. The client reconnects by itself. */
  onConnectionChange: (connected: boolean) => void;
}

/**
 * Listen for events on a channel and return a function that stops listening. Does nothing when Supabase is not
 * configured, so callers must keep a polling fallback.
 *
 * Channels are public: anyone with the site's publishable key who knows a topic can send to it. Treat an event only as
 * a hint to load the data again from our own API, which checks the user. Never show what an event contains.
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
        channel.on("broadcast", { event }, () => {
          if (!stopped) handler();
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
