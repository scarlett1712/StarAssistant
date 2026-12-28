export interface BroadcastMessage {
  topic: string;
  event: string;
  payload: Record<string, unknown>;
}

const BROADCAST_TIMEOUT_MS = 5_000;

export const isRealtimeConfigured = () =>
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

/**
 * Send realtime events to clients through Supabase Realtime, all in one request.
 * Does nothing when Supabase is not configured, and never fails: clients then find the changes by polling.
 */
export async function broadcastSupabaseEvents(messages: BroadcastMessage[]): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || messages.length === 0) return;

  try {
    const res = await fetch(`${url.replace(/\/+$/, "")}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}` },
      body: JSON.stringify({ messages }),
      signal: AbortSignal.timeout(BROADCAST_TIMEOUT_MS),
    });
    if (!res.ok) console.warn("Supabase Realtime broadcast refused:", res.status, await res.text());
  } catch (err) {
    console.warn("Supabase Realtime broadcast skipped:", err);
  }
}
