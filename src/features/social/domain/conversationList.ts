export interface ListedConversation {
  id: string;
  type: "DIRECT" | "GROUP";
  updatedAt: Date;
  /** Number of the newest message. */
  lastSeq: number;
  members: { userId: string; lastReadSeq: number }[];
  lastMessage: { createdAt: Date } | null;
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

/** How many messages arrived after the last one the user read. Their own messages count as read. */
export function unreadCount(conversation: ListedConversation, userId: string): number {
  const member = conversation.members.find((entry) => entry.userId === userId);
  return member ? Math.max(conversation.lastSeq - member.lastReadSeq, 0) : 0;
}

/** Newest activity first: the last message, or the conversation's own update time when it has none. */
export function byLatestActivity(a: ListedConversation, b: ListedConversation): number {
  const activityOf = (conversation: ListedConversation) =>
    (conversation.lastMessage?.createdAt ?? conversation.updatedAt).getTime();
  return activityOf(b) - activityOf(a);
}
