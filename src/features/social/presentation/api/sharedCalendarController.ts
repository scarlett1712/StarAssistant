import { readJson, withUser } from "@/shared/presentation/http";
import { colors } from "@/shared/theme/tokens";
import {
  getCalendarSharing,
  getFriendCalendar,
  inviteToEvent,
  listEventInvites,
  respondToInvite,
  setCalendarShareRule,
} from "../../application/sharedCalendarUseCases";
import { calendarShareRuleSchema, inviteToEventSchema, respondToInviteSchema } from "../../application/socialSchemas";
import { calendarRangeFrom } from "./requestParams";

/** Without friendId, return the sharing rules. With it, return that friend's calendar. */
export const getFriendsCalendar = withUser((req, userId) => {
  const { searchParams } = new URL(req.url);
  const friendId = searchParams.get("friendId");
  if (!friendId) return getCalendarSharing(userId);
  return getFriendCalendar(userId, friendId, calendarRangeFrom(searchParams), colors.inkMuted);
});

export const putShareRule = withUser(async (req, userId) =>
  setCalendarShareRule(userId, calendarShareRuleSchema.parse(await readJson(req))),
);

export const getInvites = withUser((_req, userId) => listEventInvites(userId), { avatarUrls: true });

export const postInvites = withUser(
  async (req, userId) => inviteToEvent(userId, inviteToEventSchema.parse(await readJson(req))),
  { avatarUrls: true },
);

export const patchInvite = withUser(async (req, userId) =>
  respondToInvite(userId, respondToInviteSchema.parse(await readJson(req))),
);
