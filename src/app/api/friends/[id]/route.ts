import { getAcceptedFriendIds } from "@/features/friends/application/friendUseCases";
import { socialRepository } from "@/features/social/infrastructure/socialRepository";
import { notFound } from "@/shared/application/errors";
import { withUser } from "@/shared/presentation/http";
import { colors } from "@/shared/theme/tokens";

export const GET = withUser(async (req, userId) => {
  const url = new URL(req.url);
  const segments = url.pathname.split("/").filter(Boolean);
  const friendId = segments[segments.indexOf("friends") + 1];

  const friendIds = await getAcceptedFriendIds(userId);
  const isSelf = friendId === userId;
  const isFriend = friendIds.includes(friendId);
  if (!isSelf && !isFriend) throw notFound("common.notFound");

  const profile = await socialRepository.findUserSummary(friendId);
  if (!profile) throw notFound("common.notFound");

  const now = new Date();
  const startRaw = url.searchParams.get("start");
  const endRaw = url.searchParams.get("end");
  const start = startRaw ? new Date(startRaw) : new Date(now.getFullYear(), now.getMonth(), 1);
  const end = endRaw ? new Date(endRaw) : new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

  const [rawPhotos, rule, rawEvents] = await Promise.all([
    isSelf
      ? socialRepository.findFeedPhotos(userId, [], 30)
      : socialRepository.findFriendVisiblePhotos(friendId, userId, 30),
    isSelf ? Promise.resolve({ level: "FULL" as const }) : socialRepository.getCalendarShareRule(friendId, userId),
    socialRepository.findSharedCalendarEvents(friendId, start, end),
  ]);

  const photos = rawPhotos.map((p) => ({
    id: p.id,
    dateKey: p.dateKey,
    takenAt: p.takenAt,
    caption: p.caption,
    meal: p.meal
      ? {
          mealName: p.meal.mealName,
          note: p.meal.note,
          calories: isSelf || !p.hideMealCalories ? p.meal.calories : null,
        }
      : null,
    transaction: p.transaction
      ? {
          type: p.transaction.type,
          note: p.transaction.note,
          amount: isSelf || !p.hideTransactionAmount ? p.transaction.amount : null,
        }
      : null,
  }));

  const defaultLevel = rule?.level ?? "NONE";
  const events = rawEvents
    .map((ev) => {
      const effectiveLevel =
        isSelf || ev.visibility === "FULL"
          ? "FULL"
          : ev.visibility === "BUSY_ONLY"
            ? "BUSY_ONLY"
            : defaultLevel;
      if (effectiveLevel === "NONE") return null;
      if (effectiveLevel === "BUSY_ONLY") {
        return {
          id: ev.id,
          title: "Bận",
          startAt: ev.startAt,
          endAt: ev.endAt,
          color: colors.inkMuted,
          visibility: "BUSY_ONLY" as const,
        };
      }
      return {
        id: ev.id,
        title: ev.title,
        startAt: ev.startAt,
        endAt: ev.endAt,
        color: ev.color,
        visibility: "FULL" as const,
      };
    })
    .filter(Boolean);

  return {
    user: profile,
    isSelf,
    calendarLevel: defaultLevel,
    photos,
    events,
  };
});
