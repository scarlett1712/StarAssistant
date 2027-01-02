import { getAcceptedFriendIds } from "@/features/friends/application/friendUseCases";
import { notFound } from "@/shared/application/errors";
import { generateRecurringInstances } from "@/shared/domain/recurrence";
import { visibleMeal, visibleTransaction } from "../domain/photoPrivacy";
import { effectiveShareLevel, toSharedEvents, type ShareLevel } from "../domain/sharedEvent";
import { sharedCalendarRepository } from "../infrastructure/sharedCalendarRepository";
import { sharedDiaryRepository } from "../infrastructure/sharedDiaryRepository";
import { userSummaryRepository } from "../infrastructure/userSummaryRepository";
import type { CalendarRange } from "./sharedCalendarUseCases";

const PROFILE_PHOTO_LIMIT = 30;

/** A friend's profile page: identity, the photos and events shared with the viewer. Also opens the user's own page. */
export async function getFriendProfile(viewerId: string, profileId: string, range: CalendarRange, busyColor: string) {
  const isSelf = profileId === viewerId;
  // Loaded together to save two round trips. Nothing is returned until the friendship check below has passed.
  const [friendIds, user, calendarLevel, events] = await Promise.all([
    getAcceptedFriendIds(viewerId),
    userSummaryRepository.findUserSummary(profileId),
    isSelf ? ("FULL" as const) : grantedLevel(profileId, viewerId),
    sharedCalendarRepository.findSharedCalendarEvents(profileId, range.start, range.end),
  ]);
  if (!user || (!isSelf && !friendIds.includes(profileId))) throw notFound("common.notFound");

  const photos = isSelf
    ? await sharedDiaryRepository.findOwnPhotos(viewerId, PROFILE_PHOTO_LIMIT)
    : await sharedDiaryRepository.findFriendVisiblePhotos(profileId, viewerId, friendIds, PROFILE_PHOTO_LIMIT);

  const expandedEvents = events
    .flatMap((event) => generateRecurringInstances(event, range.start, range.end))
    .filter((event) => event.startAt <= range.end && event.endAt >= range.start);

  return {
    user,
    isSelf,
    calendarLevel,
    photos: photos.map((photo) => toProfilePhoto(photo, isSelf)),
    events: toSharedEvents(
      expandedEvents,
      (event) => (isSelf ? "FULL" : effectiveShareLevel(event.visibility, calendarLevel)),
      busyColor,
    ).map(({ id, title, startAt, endAt, color, visibility }) => ({ id, title, startAt, endAt, color, visibility })),
  };
}

async function grantedLevel(ownerId: string, viewerId: string): Promise<ShareLevel> {
  const rule = await sharedCalendarRepository.getCalendarShareRule(ownerId, viewerId);
  return rule?.level ?? "NONE";
}

type ProfilePhoto = Awaited<ReturnType<typeof sharedDiaryRepository.findFriendVisiblePhotos>>[number];

function toProfilePhoto(photo: ProfilePhoto, isOwner: boolean) {
  const meal = visibleMeal(photo, isOwner);
  const transaction = visibleTransaction(photo, isOwner);
  return {
    id: photo.id,
    dateKey: photo.dateKey,
    takenAt: photo.takenAt,
    caption: photo.caption,
    meal: meal && { mealName: meal.mealName, note: meal.note, calories: meal.calories },
    transaction: transaction && { type: transaction.type, note: transaction.note, amount: transaction.amount },
  };
}
