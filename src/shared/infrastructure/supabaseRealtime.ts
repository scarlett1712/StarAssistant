/**
 * Broadcast realtime events to clients via Supabase Realtime Broadcast REST API.
 * Safe no-op when NEXT_PUBLIC_SUPABASE_URL or key is not configured yet (clients fall back to polling).
 */
export async function broadcastSupabaseEvent(
  channel: string,
  event: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return;

  try {
    const endpoint = `${url.replace(/\/+$/, "")}/realtime/v1/api/broadcast`;
    await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        messages: [
          {
            topic: channel,
            event,
            payload,
          },
        ],
      }),
    });
  } catch (err) {
    console.warn("Supabase Realtime broadcast skipped:", err);
  }
}
