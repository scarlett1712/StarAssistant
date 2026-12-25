import { getAcceptedFriendIds } from "@/features/friends/application/friendUseCases";
import { db } from "@/shared/infrastructure/db";
import { withUser } from "@/shared/presentation/http";

export const GET = withUser(async (req, userId) => {
  const { searchParams } = new URL(req.url);
  const friendId = searchParams.get("friendId");
  const startRaw = searchParams.get("start");
  const endRaw = searchParams.get("end");

  const friendIds = await getAcceptedFriendIds(userId);

  if (!friendId) {
    const [rulesOut, rulesIn] = await Promise.all([
      db.calendarShareRule.findMany({ where: { ownerId: userId } }),
      db.calendarShareRule.findMany({ where: { viewerId: userId } }),
    ]);
    return {
      outgoingRules: rulesOut,
      incomingRules: rulesIn,
      friendIds,
    };
  }

  if (!friendIds.includes(friendId)) {
    return { level: "NONE", events: [] };
  }

  const rule = await db.calendarShareRule.findUnique({
    where: { ownerId_viewerId: { ownerId: friendId, viewerId: userId } },
  });
  const defaultLevel = rule?.level ?? "NONE";

  const now = new Date();
  const start = startRaw ? new Date(startRaw) : new Date(now.getFullYear(), now.getMonth(), 1);
  const end = endRaw ? new Date(endRaw) : new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

  const rawEvents = await db.calendarEvent.findMany({
    where: {
      userId: friendId,
      startAt: { lte: end },
      endAt: { gte: start },
      visibility: { not: "PRIVATE" },
    },
    orderBy: { startAt: "asc" },
  });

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
          color: "#9CA3AF",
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
