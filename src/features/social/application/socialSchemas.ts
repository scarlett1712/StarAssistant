import { z } from "zod";
import { MAX_MONEY_VND } from "@/shared/domain/limits";

const id = z.string().min(1);

// ---------- Conversations ----------

export const createConversationSchema = z.object({
  type: z.enum(["DIRECT", "GROUP"]),
  title: z.string().trim().max(100).optional(),
  memberIds: z.array(id).min(1),
});
export type CreateConversationInput = z.infer<typeof createConversationSchema>;

export const sendMessageSchema = z
  .object({
    content: z.string().trim().max(2000).default(""),
    imageDataUrl: z.string().max(2_000_000).optional().nullable(),
    replyToPhotoId: id.optional().nullable(),
    askAi: z.boolean().optional(),
    /** Chosen by the device. Sending the same one again returns the saved message instead of adding another. */
    clientId: z.string().min(1).max(64).optional(),
  })
  .refine((data) => data.content.length > 0 || Boolean(data.imageDataUrl), {
    message: "common.invalidData",
  });
export type SendMessageInput = z.infer<typeof sendMessageSchema>;

const seq = z.coerce.number().int().min(0).max(2_147_483_647);

export const messageRangeSchema = z.object({
  after: seq.optional(),
  before: seq.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(150),
});
export type MessageRangeInput = z.infer<typeof messageRangeSchema>;

export const markReadSchema = z.object({ seq });

// ---------- Group expenses ----------

export const createGroupExpenseSchema = z.object({
  title: z.string().trim().min(1).max(120),
  amount: z.number().int().positive().max(MAX_MONEY_VND),
  paidByUserId: id.optional(),
  splitType: z.enum(["EQUAL", "EXACT"]).default("EQUAL"),
  memberIds: z.array(id).optional(),
  exactShares: z.array(z.object({ userId: id, shareAmount: z.number().int().nonnegative().max(MAX_MONEY_VND) })).optional(),
  note: z.string().max(300).optional(),
});
export type CreateGroupExpenseInput = z.infer<typeof createGroupExpenseSchema>;

export const settleShareSchema = z.object({ shareId: id, settled: z.boolean() });
export type SettleShareInput = z.infer<typeof settleShareSchema>;

// ---------- Shared calendar ----------

export const calendarShareRuleSchema = z.object({
  viewerId: id,
  level: z.enum(["NONE", "BUSY_ONLY", "FULL"]),
});
export type CalendarShareRuleInput = z.infer<typeof calendarShareRuleSchema>;

export const inviteToEventSchema = z.object({ eventId: id, userIds: z.array(id).min(1) });
export type InviteToEventInput = z.infer<typeof inviteToEventSchema>;

export const respondToInviteSchema = z.object({ inviteId: id, status: z.enum(["ACCEPTED", "DECLINED"]) });
export type RespondToInviteInput = z.infer<typeof respondToInviteSchema>;

// ---------- Shared diary photos ----------

export const sharePhotoSchema = z.object({
  photoId: id,
  visibility: z.enum(["PRIVATE", "FRIENDS", "CUSTOM", "PUBLIC"]),
  audienceUserIds: z.array(id).optional(),
  hideMealCalories: z.boolean().optional(),
  hideTransactionAmount: z.boolean().optional(),
});
export type SharePhotoInput = z.infer<typeof sharePhotoSchema>;
