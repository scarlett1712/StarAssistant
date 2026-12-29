/** Events sent to one person's own realtime channel. */
export const USER_EVENTS = {
  /** A message in one of their conversations. Payload: { message }. */
  newMessage: "new_message",
  /** Someone in a conversation is typing. Payload: { conversationId, userId }. */
  typing: "typing",
  /** A shared expense was added or settled. Payload: { conversationId }. */
  expenseUpdated: "expense_updated",
  /** A friend request or event invite arrived, so the number on the Friends link changed. */
  badgeChanged: "badge_changed",
} as const;
