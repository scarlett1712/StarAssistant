import { isRealtimeConfigured } from "@/shared/infrastructure/supabaseRealtime";
import { userTopic } from "@/shared/infrastructure/userEvents";
import { withUser } from "@/shared/presentation/http";

/** The signed-in user's own realtime channel, or null when live updates are not configured. */
export const GET = withUser((_req, userId) => (isRealtimeConfigured() ? userTopic(userId) : { topic: null }));
