import { badRequest, readJson, withUser } from "@/shared/presentation/http";
import { respondFriendRequestSchema, sendFriendRequestSchema } from "../../application/friendSchemas";
import {
  listFriends,
  removeFriendship,
  respondFriendRequest,
  searchUsers,
  sendFriendRequest,
} from "../../application/friendUseCases";

export const GET = withUser((_req, userId) => listFriends(userId), { avatarUrls: true });

export const POST = withUser(async (req, userId) => {
  const { targetUserId } = sendFriendRequestSchema.parse(await readJson(req));
  return sendFriendRequest(userId, targetUserId);
});

export const PATCH = withUser(async (req, userId) => {
  const { friendshipId, action } = respondFriendRequestSchema.parse(await readJson(req));
  return respondFriendRequest(userId, friendshipId, action);
});

export const DELETE = withUser((req, userId) => {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw badRequest("common.missingId");
  return removeFriendship(userId, id);
});

export const searchFriends = withUser(
  (req, userId) => searchUsers(userId, new URL(req.url).searchParams.get("q") ?? ""),
  { avatarUrls: true, userRateLimit: { keyPrefix: "friends-search", limit: 30, windowMs: 60_000 } },
);
