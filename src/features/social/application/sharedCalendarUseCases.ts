import { getAcceptedFriendIds } from "@/features/friends/application/friendUseCases";
import { badRequest, notFound } from "@/shared/application/errors";
import { ROUTES } from "@/shared/config/routes";
import { USER_EVENTS } from "@/shared/config/userEvents";
import { finishInBackground } from "@/shared/infrastructure/backgroundTask";
import { sendUserEvent } from "@/shared/infrastructure/userEvents";
import { sendPushToUser } from "@/shared/infrastructure/webpush";
import { effectiveShareLevel, toSharedEvents, type ShareLevel } from "../domain/sharedEvent";
import { sharedCalendarRepository } from "../infrastructure/sharedCalendarRepository";
import type { CalendarShareRuleInput, InviteToEventInput, RespondToInviteInput } from "./socialSchemas";

export interface CalendarRange {
  start: Date;
  end: Date;
}

// ---------- Sharing ----------

/** The rules the user set for friends, the rules friends set for the user, and who the friends are. */
export async function getCalendarSharing(userId: string) {
  const [friendIds, [outgoingRules, incomingRules]] = await Promise.all([
    getAcceptedFriendIds(userId),
    sharedCalendarRepository.getCalendarShareRules(userId),
  ]);
  return { outgoingRules, incomingRules, friendIds };
}

/** A friend's events, each shown as fully or as little as the friend allows. Strangers see nothing. */
export async function getFriendCalendar(userId: string, friendId: string, range: CalendarRange, busyColor: string) {
  // Loaded together to save two round trips. A stranger's events are discarded here and never returned.
  const [friendIds, rule, events] = await Promise.all([
    getAcceptedFriendIds(userId),
    sharedCalendarRepository.getCalendarShareRule(friendId, userId),
    sharedCalendarRepository.findSharedCalendarEvents(friendId, range.start, range.end),
  ]);
  if (!friendIds.includes(friendId)) return { level: "NONE" as const, events: [] };

  const level: ShareLevel = rule?.level ?? "NONE";
  return { level, events: toSharedEvents(events, (event) => effectiveShareLevel(event.visibility, level), busyColor) };
}

/** Choose how much of the user's calendar a friend may see. */
export async function setCalendarShareRule(userId: string, { viewerId, level }: CalendarShareRuleInput) {
  const friendIds = await getAcceptedFriendIds(userId);
  if (!friendIds.includes(viewerId)) throw badRequest("common.invalidData");
  return sharedCalendarRepository.upsertCalendarShareRule(userId, viewerId, level);
}

// ---------- Event invites ----------

export function listEventInvites(userId: string) {
  return sharedCalendarRepository.findEventInvites(userId);
}

/** Invite friends to an event the user owns. People who are not friends are left out. */
export async function inviteToEvent(userId: string, input: InviteToEventInput) {
  const [event, friendIds] = await Promise.all([
    sharedCalendarRepository.findOwnedEvent(input.eventId, userId),
    getAcceptedFriendIds(userId),
  ]);
  if (!event) throw notFound("common.notFound");

  const inviteeIds = input.userIds.filter((id) => friendIds.includes(id));
  if (inviteeIds.length === 0) throw badRequest("common.invalidData");

  const participants = await sharedCalendarRepository.createEventInvites(event.id, inviteeIds);
  finishInBackground(sendUserEvent(inviteeIds, USER_EVENTS.badgeChanged));
  for (const inviteeId of inviteeIds) {
    // Not awaited: a slow push service must not delay the response.
    sendPushToUser(inviteeId, {
      title: "Lời mời lịch chung mới",
      body: `Bạn được mời tham gia "${event.title}"`,
      tag: `cal-invite-${event.id}`,
      data: { url: ROUTES.friends },
    }).catch(() => undefined);
  }
  return participants;
}

export async function respondToInvite(userId: string, { inviteId, status }: RespondToInviteInput) {
  const invite = await sharedCalendarRepository.findEventInvite(inviteId, userId);
  if (!invite) throw notFound("common.notFound");
  return sharedCalendarRepository.updateEventInviteStatus(invite.id, status);
}
