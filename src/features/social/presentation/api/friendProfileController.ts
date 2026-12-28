import { withUser } from "@/shared/presentation/http";
import { colors } from "@/shared/theme/tokens";
import { getFriendProfile } from "../../application/friendProfileUseCases";
import { calendarRangeFrom, pathParamAfter } from "./requestParams";

export const GET = withUser(
  (req, userId) =>
    getFriendProfile(
      userId,
      pathParamAfter(req.url, "friends"),
      calendarRangeFrom(new URL(req.url).searchParams),
      colors.inkMuted,
    ),
  { avatarUrls: true },
);
