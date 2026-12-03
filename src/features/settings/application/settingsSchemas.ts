import { z } from "zod";
import { START_ROUTES } from "@/shared/domain/settings";

const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const updateSettingsSchema = z.object({
  theme: z.enum(["light", "dark"]).optional(),
  fontSize: z.enum(["sm", "md", "lg"]).optional(),
  notificationsEnabled: z.boolean().optional(),
  quietHoursEnabled: z.boolean().optional(),
  quietStart: z.string().regex(hhmmRegex).optional(),
  quietEnd: z.string().regex(hhmmRegex).optional(),
  defaultStartRoute: z.enum(START_ROUTES).optional(),
  weatherCity: z.enum(["auto", "hanoi", "hcm", "danang"]).optional(),
  starRoamEnabled: z.boolean().optional(),
  starPersonality: z.enum(["cute", "cool", "tsundere", "energetic", "zen"]).optional(),
  starSoundEnabled: z.boolean().optional(),
});

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
