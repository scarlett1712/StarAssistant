export interface ChatMsg {
  /** The server's id, or the clientId until the server has saved the message. */
  id: string;
  conversationId: string;
  senderId: string | null;
  senderType: "USER" | "AI";
  content: string;
  createdAt: string;
  /** Position in the conversation: 1, 2, 3... Missing until the server has saved the message. */
  seq?: number;
  /** Chosen by the sending device, to recognise its own message when it comes back. */
  clientId?: string | null;
  /** Only on messages that are not saved yet. */
  status?: "sending" | "failed";
  /** Whether a message that is not saved yet also asks the assistant, needed to send it again. */
  askAi?: boolean;
  /** Optional raw image data URL preserved on unsent messages for retries. */
  imageDataUrl?: string | null;
  sender?: { id: string; name: string | null; image?: string | null } | null;
}

type SavedMsg = ChatMsg & { seq: number };

export const newClientId = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
export const isSaved = (message: ChatMsg): message is SavedMsg => message.seq !== undefined;

/** Whether something received from outside has what is needed to show it as a message. */
export function isChatMessage(value: unknown): value is SavedMsg {
  const message = (value ?? {}) as Record<string, unknown>;
  return (
    typeof message.id === "string" &&
    typeof message.conversationId === "string" &&
    typeof message.content === "string" &&
    typeof message.createdAt === "string" &&
    typeof message.seq === "number" &&
    (message.senderType === "USER" || message.senderType === "AI")
  );
}

/**
 * Add saved messages to those shown, in conversation order, each once. A message still being sent stays at the end until
 * its saved copy arrives, whether through the live channel, the send request or a refresh.
 */
export function mergeMessages(shown: readonly ChatMsg[], arrived: readonly ChatMsg[]): ChatMsg[] {
  const saved = new Map<string, SavedMsg>();
  for (const message of [...shown, ...arrived]) if (isSaved(message)) saved.set(message.id, message);
  const savedClientIds = new Set([...saved.values()].map((message) => message.clientId));
  const unsaved = shown.filter((message) => !isSaved(message) && !savedClientIds.has(message.clientId));
  return [...[...saved.values()].sort((a, b) => a.seq - b.seq), ...unsaved];
}

/** Number of the newest saved message, or 0. */
export const newestSeq = (messages: readonly ChatMsg[]): number => messages.findLast(isSaved)?.seq ?? 0;

/** Number of the last message before the first gap, or 0 without saved messages. What comes after it must be fetched. */
export function lastSeqWithoutGap(messages: readonly ChatMsg[]): number {
  let last = 0;
  for (const message of messages) {
    if (!isSaved(message)) break;
    if (last !== 0 && message.seq !== last + 1) break;
    last = message.seq;
  }
  return last;
}
