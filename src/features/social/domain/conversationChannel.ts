/** Realtime channel of one conversation. The server sends events on it and an open chat listens. */
export const conversationChannel = (conversationId: string) => `conversation:${conversationId}`;

export const CONVERSATION_EVENTS = { newMessage: "new_message", expenseUpdated: "expense_updated" } as const;
