/** Channel shared by a conversation's members. Kept for the mobile app: the website uses each person's own channel. */
export const conversationChannel = (conversationId: string) => `conversation:${conversationId}`;
