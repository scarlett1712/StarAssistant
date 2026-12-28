export interface ListedMessage {
  senderId: string | null;
  createdAt: Date;
}

export interface ListedConversation {
  id: string;
  type: "DIRECT" | "GROUP";
  updatedAt: Date;
  members: { userId: string; lastReadAt: Date | null }[];
  /** Only the newest message, or empty when nothing was sent yet. */
  messages: ListedMessage[];
}

/** Keep one direct conversation per peer, the first in the given order. Group conversations are all kept. */
export function uniqueDirectConversations<C extends ListedConversation>(conversations: readonly C[], userId: string): C[] {
  const seenPeers = new Set<string>();
  return conversations.filter((conversation) => {
    if (conversation.type !== "DIRECT") return true;
    const peerKey = conversation.members.find((member) => member.userId !== userId)?.userId ?? conversation.id;
    if (seenPeers.has(peerKey)) return false;
    seenPeers.add(peerKey);
    return true;
  });
}

/** The newest message came from someone else and arrived after the user last opened the conversation. */
export function hasUnreadMessage(conversation: ListedConversation, userId: string): boolean {
  const lastMessage = conversation.messages[0];
  if (!lastMessage || lastMessage.senderId === userId) return false;
  const lastReadAt = conversation.members.find((member) => member.userId === userId)?.lastReadAt;
  return !lastReadAt || lastMessage.createdAt > lastReadAt;
}

/** Newest activity first: the last message, or the conversation's own update time when it has none. */
export function byLatestActivity(a: ListedConversation, b: ListedConversation): number {
  const activityOf = (conversation: ListedConversation) =>
    (conversation.messages[0]?.createdAt ?? conversation.updatedAt).getTime();
  return activityOf(b) - activityOf(a);
}
