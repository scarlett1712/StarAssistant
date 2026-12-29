import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "@/shared/client/api";
import { getCachedData, setCachedData } from "@/shared/client/cacheSync";
import { useIsLive } from "@/shared/client/userEvents";
import { API_ROUTES } from "@/shared/config/routes";
import { notifyFriendBadgeChanged } from "@/shared/ui/layout/hooks/useFriendBadge";
import { encodeChatImage, splitChatImage } from "../../domain/chatImage";
import { isSaved, lastSeqWithoutGap, mergeMessages, newClientId, newestSeq, type ChatMsg } from "../chatMessages";

/** Without a live connection, new messages are found only by asking. */
const POLLING_REFRESH_MS = 4_000;
/** With one, this only catches an event that got lost. It asks for newer messages, so the answer is usually empty. */
const LIVE_REFRESH_MS = 60_000;
const PAGE_SIZE = 150;
const OLDER_PAGE_SIZE = 50;
/** Reading several messages in a row is reported once. */
const READ_DELAY_MS = 400;
/** Stop waiting for the assistant when its answer got lost. */
const ASSISTANT_TIMEOUT_MS = 90_000;

const ASSISTANT_MENTION = /@star\b/i;
const NO_MESSAGES: ChatMsg[] = [];
const cacheKey = (conversationId: string) => `messages:thread:${conversationId}`;
const messagesUrl = (conversationId: string) => `${API_ROUTES.conversations}/${conversationId}/messages`;

function cachedMessages(conversationId: string): ChatMsg[] {
  const cached = getCachedData<ChatMsg[]>(cacheKey(conversationId)) ?? [];
  // Entries from before messages were numbered cannot be continued, so load them again.
  return cached.every(isSaved) ? cached : [];
}

/**
 * The messages of the open conversation. Live events add to them directly, and the server is asked only for what is
 * missing: after opening the conversation, after a lost connection, or when a number in the sequence was skipped.
 */
export function useConversationMessages(conversationId: string | null, myUserId: string | null) {
  const [threads, setThreads] = useState<Record<string, ChatMsg[]>>({});
  /** The same as `threads`, for code that runs between renders. */
  const threadsRef = useRef<Record<string, ChatMsg[]>>({});
  const openIdRef = useRef<string | null>(null);
  const syncsRef = useRef(new Map<string, { again: boolean }>());
  /** Highest number the server knows the user has read, by conversation. */
  const readRef = useRef(new Map<string, number>());
  const [question, setQuestion] = useState<{ conversationId: string; afterSeq: number } | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const isLive = useIsLive();

  const update = useCallback((id: string, change: (messages: ChatMsg[]) => ChatMsg[]) => {
    const messages = change(threadsRef.current[id] ?? cachedMessages(id));
    threadsRef.current = { ...threadsRef.current, [id]: messages };
    setThreads(threadsRef.current);
    setCachedData(cacheKey(id), messages.filter(isSaved).slice(-PAGE_SIZE));
  }, []);

  /** Fetch what is missing after the last message without a gap. */
  const sync = useCallback(async (id: string) => {
    const running = syncsRef.current.get(id);
    if (running) {
      running.again = true;
      return;
    }
    const state = { again: false };
    syncsRef.current.set(id, state);
    try {
      do {
        state.again = false;
        const after = lastSeqWithoutGap(threadsRef.current[id] ?? []);
        let arrived = await apiRequest<ChatMsg[]>(after ? `${messagesUrl(id)}?after=${after}` : messagesUrl(id));
        // Too far behind to fill in. Start again from the newest messages, and scrolling back loads the rest.
        const restart = after !== 0 && arrived.length >= PAGE_SIZE;
        if (restart) arrived = await apiRequest<ChatMsg[]>(messagesUrl(id));
        const firstArrived = arrived.find(isSaved)?.seq ?? 0;
        update(id, (shown) =>
          mergeMessages(restart ? shown.filter((message) => !isSaved(message) || message.seq >= firstArrived) : shown, arrived),
        );
        // The server marks what it returned as read.
        const newestArrived = newestSeq(arrived);
        if (newestArrived > (readRef.current.get(id) ?? 0)) {
          readRef.current.set(id, newestArrived);
          notifyFriendBadgeChanged();
        }
      } while (state.again);
    } catch {
      // The next refresh tries again.
    } finally {
      syncsRef.current.delete(id);
    }
  }, [update]);

  /** Add a message that arrived live. */
  const receive = useCallback((message: ChatMsg) => {
    const id = message.conversationId;
    // A conversation that was not opened yet is loaded when it is.
    if (!threadsRef.current[id]) return;
    update(id, (shown) => mergeMessages(shown, [message]));
    if (openIdRef.current === id && lastSeqWithoutGap(threadsRef.current[id]) < newestSeq(threadsRef.current[id])) void sync(id);
  }, [sync, update]);

  // Open the conversation, and catch up whenever the connection comes back.
  useEffect(() => {
    openIdRef.current = conversationId;
    if (!conversationId) return;
    if (!threadsRef.current[conversationId]) update(conversationId, (messages) => messages);
    void sync(conversationId);

    const refresh = () => {
      if (!document.hidden) void sync(conversationId);
    };
    const timer = setInterval(refresh, isLive ? LIVE_REFRESH_MS : POLLING_REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [conversationId, isLive, sync, update]);

  const messages = (conversationId && threads[conversationId]) || NO_MESSAGES;
  const newest = messages.findLast(isSaved);
  const newestNumber = newest?.seq ?? 0;
  // The server already counts the sender of a message as having read everything before it.
  const isNewestMine = newest !== undefined && newest.senderId === myUserId;

  // Report messages that arrived live as read, once they are actually on a visible page.
  useEffect(() => {
    if (!conversationId || newestNumber === 0 || isNewestMine) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const report = () => {
      clearTimeout(timer);
      if (document.hidden) return;
      timer = setTimeout(() => {
        if ((readRef.current.get(conversationId) ?? 0) >= newestNumber) return;
        readRef.current.set(conversationId, newestNumber);
        apiRequest(`${API_ROUTES.conversations}/${conversationId}/read`, { method: "POST", body: { seq: newestNumber } })
          .then(() => notifyFriendBadgeChanged())
          .catch(() => {
            readRef.current.delete(conversationId);
          });
      }, READ_DELAY_MS);
    };
    report();
    document.addEventListener("visibilitychange", report);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", report);
    };
  }, [conversationId, newestNumber, isNewestMine]);

  useEffect(() => {
    if (!question) return;
    const timer = setTimeout(() => setQuestion(null), ASSISTANT_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [question]);

  /** Send, or send again, a message that is already shown. Throws when it could not be sent. */
  const deliver = async (message: ChatMsg) => {
    const { conversationId: id, clientId, content, askAi, imageDataUrl } = message;
    const setStatus = (status: ChatMsg["status"]) =>
      update(id, (shown) => shown.map((entry) => (!isSaved(entry) && entry.clientId === clientId ? { ...entry, status } : entry)));
    setStatus("sending");
    if (askAi) setQuestion({ conversationId: id, afterSeq: newestSeq(threadsRef.current[id] ?? []) });
    try {
      const caption = imageDataUrl ? splitChatImage(content).text : content;
      const { message: sent } = await apiRequest<{ message: ChatMsg }>(messagesUrl(id), {
        method: "POST",
        body: { content: caption, imageDataUrl: imageDataUrl ?? undefined, askAi, clientId },
      });
      receive(sent);
    } catch (error) {
      setStatus("failed");
      if (askAi) setQuestion(null);
      throw error;
    }
  };

  const send = (content: string, askAi: boolean, imageDataUrl?: string | null) => {
    if (!conversationId) return Promise.resolve();
    const clientId = newClientId();
    const message: ChatMsg = {
      id: clientId,
      clientId,
      conversationId,
      senderId: myUserId,
      senderType: "USER",
      content: encodeChatImage(content, imageDataUrl),
      imageDataUrl: imageDataUrl ?? null,
      createdAt: new Date().toISOString(),
      askAi: askAi || ASSISTANT_MENTION.test(content),
      status: "sending",
    };
    update(conversationId, (shown) => [...shown, message]);
    return deliver(message);
  };

  const oldest = messages.find(isSaved)?.seq ?? 1;
  const loadOlder = async () => {
    if (!conversationId || loadingOlder || oldest <= 1) return;
    setLoadingOlder(true);
    try {
      const older = await apiRequest<ChatMsg[]>(`${messagesUrl(conversationId)}?before=${oldest}&limit=${OLDER_PAGE_SIZE}`);
      update(conversationId, (shown) => mergeMessages(shown, older));
    } finally {
      setLoadingOlder(false);
    }
  };

  const assistantThinking =
    question !== null &&
    question.conversationId === conversationId &&
    !messages.some((message) => message.senderType === "AI" && (message.seq ?? 0) > question.afterSeq);

  return { messages, receive, send, resend: deliver, hasOlder: oldest > 1, loadOlder, loadingOlder, assistantThinking, isLive };
}
