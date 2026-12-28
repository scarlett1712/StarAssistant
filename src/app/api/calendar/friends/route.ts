import { getAcceptedFriendIds } from "@/features/friends/application/friendUseCases";
import { socialRepository } from "@/features/social/infrastructure/socialRepository";
import { withUser } from "@/shared/presentation/http";
import { colors } from "@/shared/theme/tokens";

export const GET = withUser(async (req, userId) => {
  const { searchParams } = new URL(req.url);
  const friendId = searchParams.get("friendId");
  const startRaw = searchParams.get("start");
  const endRaw = searchParams.get("end");

  const friendIds = await getAcceptedFriendIds(userId);

  if (!friendId) {
    const [rulesOut, rulesIn] = await socialRepository.getCalendarShareRules(userId);
    return {
      outgoingRules: rulesOut,
      incomingRules: rulesIn,
      friendIds,
    };
  }

  if (!friendIds.includes(friendId)) {
    return { level: "NONE", events: [] };
  }

  const rule = await socialRepository.getCalendarShareRule(friendId, userId);
  const defaultLevel = rule?.level ?? "NONE";

  const now = new Date();
  const start = startRaw ? new Date(startRaw) : new Date(now.getFullYear(), now.getMonth(), 1);
  const end = endRaw ? new Date(endRaw) : new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

  const rawEvents = await socialRepository.findSharedCalendarEvents(friendId, start, end);

  const events = rawEvents
    .map((ev) => {
      const effectiveLevel =
        ev.visibility === "FULL"
          ? "FULL"
          : ev.visibility === "BUSY_ONLY"
            ? "BUSY_ONLY"
            : defaultLevel;
      if (effectiveLevel === "NONE") return null;
      if (effectiveLevel === "BUSY_ONLY") {
        return {
          id: ev.id,
          startAt: ev.startAt,
          endAt: ev.endAt,
          allDay: ev.allDay,
          title: "Bận",
          description: null,
          color: colors.inkMuted,
          visibility: "BUSY_ONLY",
        };
      }
      return {
        id: ev.id,
        startAt: ev.startAt,
        endAt: ev.endAt,
        allDay: ev.allDay,
        title: ev.title,
        description: ev.description,
        color: ev.color,
        visibility: "FULL",
      };
    })
    .filter(Boolean);

  return { level: defaultLevel, events };
});
