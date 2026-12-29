import { getAcceptedFriendIds } from "@/features/friends/application/friendUseCases";
import { badRequest, notFound } from "@/shared/application/errors";
import { ROUTES } from "@/shared/config/routes";
import { USER_EVENTS } from "@/shared/config/userEvents";
import { finishInBackground } from "@/shared/infrastructure/backgroundTask";
import { sendUserEvent } from "@/shared/infrastructure/userEvents";
import { sendPushToUser } from "@/shared/infrastructure/webpush";
import { generateRecurringInstances, generateRecurringTaskInstances } from "@/shared/domain/recurrence";
import { effectiveShareLevel, mergeBusyIntervals, taskToBusyEvent, toSharedEvents, type ShareLevel } from "../domain/sharedEvent";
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

/** A friend's events (with recurring series expanded) and incomplete task busy blocks, merged when overlapping. */
export async function getFriendCalendar(userId: string, friendId: string, range: CalendarRange, busyColor: string) {
  // Loaded together to save round trips. A stranger's events and tasks are discarded here and never returned.
  const [friendIds, rule, rawEvents, rawTasks] = await Promise.all([
    getAcceptedFriendIds(userId),
    sharedCalendarRepository.getCalendarShareRule(friendId, userId),
    sharedCalendarRepository.findSharedCalendarEvents(friendId, range.start, range.end),
    sharedCalendarRepository.findBusyTasks(friendId, range.start, range.end),
  ]);
  if (!friendIds.includes(friendId)) return { level: "NONE" as const, events: [] };

  const level: ShareLevel = rule?.level ?? "NONE";
  const expandedEvents = rawEvents
    .flatMap((event) => generateRecurringInstances(event, range.start, range.end))
    .filter((event) => event.startAt <= range.end && event.endAt >= range.start);
  const sharedEvents = toSharedEvents(
    expandedEvents,
    (event) => effectiveShareLevel(event.visibility, level),
    busyColor,
  );

  // Include incomplete tasks as busy blocks whenever the friend shares their calendar.
  const taskBusyBlocks =
    level === "NONE"
      ? []
      : rawTasks
          .flatMap((task) => generateRecurringTaskInstances(task, range.start, range.end))
          .filter((task) => !task.completed && task.dueAt && task.dueAt >= range.start && task.dueAt <= range.end)
          .map((task) => taskToBusyEvent({ id: task.id, dueAt: new Date(task.dueAt!) }, busyColor));

  return { level, events: mergeBusyIntervals([...sharedEvents, ...taskBusyBlocks], busyColor) };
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
  finishInBackground(
    Promise.allSettled(
      inviteeIds.map((inviteeId) =>
        sendPushToUser(inviteeId, {
          title: "Lời mời lịch chung mới",
          body: `Bạn được mời tham gia "${event.title}"`,
          tag: `cal-invite-${event.id}`,
          data: { url: ROUTES.friends },
        }),
      ),
    ),
  );
  return participants;
}

export async function respondToInvite(userId: string, { inviteId, status }: RespondToInviteInput) {
  const invite = await sharedCalendarRepository.findEventInvite(inviteId, userId);
  if (!invite) throw notFound("common.notFound");
  return sharedCalendarRepository.updateEventInviteStatus(invite.id, status);
}
