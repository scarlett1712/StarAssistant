import { z } from "zod";
import { messageKey } from "@/shared/application/errors";
import { OTP_LENGTH, PASSWORD_MAX_BYTES, PASSWORD_MIN_LENGTH } from "@/shared/domain/accountPolicy";

/**
 * bcrypt ignores everything after 72 bytes, so two long passwords that share a prefix would be the same password.
 * Reject them instead of silently truncating. Counted in bytes because accented characters take more than one.
 */
const withinBcryptLimit = (value: string) => new TextEncoder().encode(value).length <= PASSWORD_MAX_BYTES;
const tooLong = (key: Parameters<typeof messageKey>[0]) => messageKey(key);

export const registerSchema = z.object({
  email: z.string().email(),
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, messageKey("auth.validation.passwordMinLength"))
    .refine(withinBcryptLimit, tooLong("auth.validation.passwordMaxLength")),
  name: z.string().max(120).optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email(messageKey("auth.validation.invalidEmail")),
});

export const resetPasswordSchema = z.object({
  email: z.string().email(messageKey("auth.validation.invalidEmail")),
  otp: z.string().length(OTP_LENGTH, messageKey("auth.validation.otpLength")),
  newPassword: z
    .string()
    .min(PASSWORD_MIN_LENGTH, messageKey("auth.validation.newPasswordMinLength"))
    .refine(withinBcryptLimit, tooLong("auth.validation.passwordMaxLength")),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, messageKey("auth.validation.currentPasswordRequired")),
  newPassword: z
    .string()
    .min(PASSWORD_MIN_LENGTH, messageKey("auth.validation.newPasswordMinLength"))
    .refine(withinBcryptLimit, tooLong("auth.validation.passwordMaxLength")),
});

const MISSING_CREDENTIALS = messageKey("auth.validation.missingCredentials");

export const mobileLoginSchema = z.object(
  {
    email: z.string({ error: MISSING_CREDENTIALS }).min(1, MISSING_CREDENTIALS),
    password: z.string({ error: MISSING_CREDENTIALS }).min(1, MISSING_CREDENTIALS),
  },
  { error: MISSING_CREDENTIALS },
);

export interface RegisterInput {
  email: string;
  password: string;
  name?: string;
}

export interface ForgotPasswordInput {
  email: string;
}

export interface ResetPasswordInput {
  email: string;
  otp: string;
  newPassword: string;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

export interface MobileLoginInput {
  email: string;
  password: string;
}
