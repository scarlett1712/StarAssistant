import { searchUsers } from "@/features/friends/application/friendUseCases";
import { withUser } from "@/shared/presentation/http";

export const GET = withUser(
  async (req, userId) => {
    const q = new URL(req.url).searchParams.get("q") ?? "";
    return searchUsers(userId, q);
  },
  {
    userRateLimit: { keyPrefix: "friends-search", limit: 30, windowMs: 60_000 },
  },
);
