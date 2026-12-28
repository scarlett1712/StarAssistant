import { countIncomingRequests } from "@/features/friends/application/friendUseCases";
import { conversationRepository } from "../infrastructure/conversationRepository";
import { sharedCalendarRepository } from "../infrastructure/sharedCalendarRepository";

/** The number on the Friends link: friend requests, event invites and conversations waiting for the user. */
export async function getSocialBadge(userId: string) {
  const [friendRequests, eventInvites, unreadConversations] = await Promise.all([
    countIncomingRequests(userId),
    sharedCalendarRepository.countPendingEventInvites(userId),
    conversationRepository.countUnreadConversations(userId),
  ]);
  return { count: friendRequests + eventInvites + unreadConversations };
}
