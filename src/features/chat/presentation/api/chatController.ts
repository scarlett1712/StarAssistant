import { readJson, withErrorHandling, withUser } from "@/shared/presentation/http";
import { apiErrorResponse } from "@/shared/presentation/apiError";
import { applyUserRateLimit, rateLimitResponse } from "@/shared/presentation/rateLimit";
import { requireUserId } from "@/shared/presentation/requireUser";
import { chatPostSchema, deleteSessionsSchema, renameSessionSchema } from "../../application/chatSchemas";
import { buildGuestReply } from "../../domain/guestReply";
import {
  deleteChatSessions,
  draftSession,
  getChatState,
  renameChatSession,
  sendChatMessage,
} from "../../application/chatUseCases";

export const GET = withUser((req, userId) =>
  getChatState(userId, new URL(req.url).searchParams.get("sessionId")),
);

/**
 * One chat message can trigger several LLM calls (the reply plus up to four rounds of tools, each trying more than one
 * model), which costs money. These limits are per account, not per address, so they cannot be avoided by changing
 * address. The hourly and daily caps bound a single account's spend even when it stays under the per-minute limit.
 */
const CHAT_LIMITS = [
  { keyPrefix: "chat-min", limit: 12, windowMs: 60_000 },
  { keyPrefix: "chat-hour", limit: 120, windowMs: 60 * 60_000 },
  { keyPrefix: "chat-day", limit: 400, windowMs: 24 * 60 * 60_000 },
] as const;

/** Guests can chat using predefined replies, so this endpoint also accepts unauthenticated requests. */
export const POST = withErrorHandling(
  async (req) => {
    const auth = await requireUserId(req);
    const body = chatPostSchema.parse((await readJson(req)) ?? {});

    if (body.reset || body.newSession) {
      return auth.response ? { session: null, messages: [] } : { session: draftSession(), messages: [] };
    }

    const { content, sessionId } = body;
    // An empty message used to be accepted when a session id was present, which stored a blank message and still paid
    // for an LLM call.
    if (!content.trim()) {
      return apiErrorResponse(400, "chat.contentOrSessionRequired");
    }

    if (auth.response) {
      return { guest: true, reply: { role: "ASSISTANT", content: buildGuestReply(content) } };
    }

    // Only a message that will reach the LLM counts. Resets and empty drafts above are free.
    for (const limit of CHAT_LIMITS) {
      const result = await applyUserRateLimit(auth.userId, limit);
      if (!result.success) return rateLimitResponse(result.reset);
    }

    return sendChatMessage(auth.userId, { content, sessionId });
  },
  { rateLimit: { keyPrefix: "chat", limit: 40, windowMs: 60_000 } },
);

export const PATCH = withUser(
  async (req, userId) => {
    const { sessionId, title } = renameSessionSchema.parse((await readJson(req)) ?? {});
    return renameChatSession(userId, sessionId, title);
  },
  { errorCode: "chat.updateSessionFailed" },
);

export const DELETE = withUser(
  async (req, userId) => {
    const ids = deleteSessionsSchema.parse(new URL(req.url).searchParams.get("sessionId"));
    await deleteChatSessions(userId, ids);
    return { ok: true };
  },
  { errorCode: "chat.deleteSessionFailed" },
);
