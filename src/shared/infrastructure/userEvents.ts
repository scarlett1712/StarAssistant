import { createHmac } from "node:crypto";
import { broadcastSupabaseEvents, type BroadcastMessage } from "./supabaseRealtime";

/** Topics change every day, so one that leaked soon stops working. */
const TOPIC_LIFETIME_MS = 24 * 60 * 60 * 1000;

function topicFor(userId: string, period: number): string {
  const secret = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET;
  if (!secret) throw new Error("NEXTAUTH_SECRET is not set");
  // The prefix keeps this from ever equalling another value signed with the same secret.
  return `user:${createHmac("sha256", secret).update(`realtime-topic:${period}:${userId}`).digest("base64url")}`;
}

/**
 * The realtime channel that carries one person's events, and how long its name stays valid.
 *
 * Supabase lets anyone with the site's publishable key join any channel whose name they know, so the name is the
 * password: it cannot be computed without the server's secret, and it is only ever given to the signed-in user.
 */
export function userTopic(userId: string, now = Date.now()) {
  const period = Math.floor(now / TOPIC_LIFETIME_MS);
  return { topic: topicFor(userId, period), expiresInMs: (period + 1) * TOPIC_LIFETIME_MS - now };
}

/** Send an event to each person's own channel, with optional extra messages in the same request. */
export async function sendUserEvent(
  userIds: readonly string[],
  event: string,
  payload: Record<string, unknown> = {},
  extra: BroadcastMessage[] = [],
): Promise<void> {
  await broadcastSupabaseEvents([...userIds.map((id) => ({ topic: userTopic(id).topic, event, payload })), ...extra]);
}
