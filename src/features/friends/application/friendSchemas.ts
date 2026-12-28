import { z } from "zod";

export const sendFriendRequestSchema = z.object({ targetUserId: z.string().min(1) });

export const respondFriendRequestSchema = z.object({
  friendshipId: z.string().min(1),
  action: z.enum(["accept", "decline", "block"]),
});
