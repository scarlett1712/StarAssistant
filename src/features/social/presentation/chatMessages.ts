export interface ChatMsg {
  id: string;
  /** Missing only on messages cached before it was added to this type. */
  conversationId?: string;
  senderId: string | null;
  senderType: "USER" | "AI";
  content: string;
  createdAt: string;
  sender?: { id: string; name: string | null; image?: string | null } | null;
}

const TEMP_PREFIX = "temp-";
export const temporaryMessageId = () => `${TEMP_PREFIX}${Date.now()}-${Math.random()}`;
const isTemporary = (message: ChatMsg) => message.id.startsWith(TEMP_PREFIX);

/**
 * The server's messages plus the user's own that are still being sent to this conversation. A message is often in the
 * server's list before its send request finishes, and then the temporary copy is dropped so it does not show twice.
 */
export function mergeServerMessages(shown: readonly ChatMsg[], fromServer: readonly ChatMsg[], conversationId: string): ChatMsg[] {
  const alreadyShown = new Set(shown.map((message) => message.id));
  const arrived = fromServer.filter((message) => !alreadyShown.has(message.id));
  const stillSending = shown.filter((message) => {
    if (!isTemporary(message) || message.conversationId !== conversationId) return false;
    const match = arrived.findIndex((other) => other.senderId === message.senderId && other.content === message.content);
    if (match === -1) return true;
    // Each arrival accounts for one copy only, so sending the same text twice still shows two messages.
    arrived.splice(match, 1);
    return false;
  });
  return [...fromServer, ...stillSending];
}

/** Replace a temporary message with the saved one, and add the assistant's answer, skipping any already shown. */
export function applySentMessage(shown: readonly ChatMsg[], temporaryId: string, saved: readonly ChatMsg[]): ChatMsg[] {
  const present = new Set(shown.map((message) => message.id));
  const missing = saved.filter((message) => !present.has(message.id));
  const position = shown.findIndex((message) => message.id === temporaryId);
  if (position === -1) return [...shown, ...missing];
  const [first, ...rest] = missing;
  const replaced = first ? [...shown.slice(0, position), first, ...shown.slice(position + 1)] : shown.filter((_, i) => i !== position);
  return [...replaced, ...rest];
}
