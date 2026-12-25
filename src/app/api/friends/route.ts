import { z } from "zod";
import {
  listFriends,
  removeFriendship,
  respondFriendRequest,
  sendFriendRequest,
} from "@/features/friends/application/friendUseCases";
import { badRequest } from "@/shared/application/errors";
import { readJson, withUser } from "@/shared/presentation/http";

const sendSchema = z.object({ targetUserId: z.string().min(1) });
const respondSchema = z.object({
  friendshipId: z.string().min(1),
  action: z.enum(["accept", "decline", "block"]),
});

export const GET = withUser(async (_req, userId) => listFriends(userId));

export const POST = withUser(async (req, userId) => {
  const body = sendSchema.parse(await readJson(req));
  return sendFriendRequest(userId, body.targetUserId);
});

export const PATCH = withUser(async (req, userId) => {
  const body = respondSchema.parse(await readJson(req));
  return respondFriendRequest(userId, body.friendshipId, body.action);
});

export const DELETE = withUser(async (req, userId) => {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw badRequest("common.missingId");
  return removeFriendship(userId, id);
});
