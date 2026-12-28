import { countIncomingRequests } from "@/features/friends/application/friendUseCases";
import { hasUnreadMessage, uniqueDirectConversations } from "../domain/conversationList";
import { conversationRepository } from "../infrastructure/conversationRepository";
import { sharedCalendarRepository } from "../infrastructure/sharedCalendarRepository";

/** The number on the Friends link: friend requests, event invites and conversations waiting for the user. */
export async function getSocialBadge(userId: string) {
  const [friendRequests, eventInvites, conversations] = await Promise.all([
    countIncomingRequests(userId),
    sharedCalendarRepository.countPendingEventInvites(userId),
    conversationRepository.findConversationReadStates(userId),
  ]);
  const unreadConversations = uniqueDirectConversations(conversations, userId).filter((conversation) =>
    hasUnreadMessage(conversation, userId),
  ).length;
  return { count: friendRequests + eventInvites + unreadConversations };
}
