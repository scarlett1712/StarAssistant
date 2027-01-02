import { randomInt } from "crypto";
import { finishInBackground } from "@/shared/infrastructure/backgroundTask";
import { sendOtpEmail } from "@/shared/infrastructure/email";
import { signMobileToken } from "@/shared/infrastructure/token";
import { badRequest, HttpError, notFound } from "@/shared/application/errors";
import {
  checkOtp,
  generateOtp,
  isWithinResendCooldown,
  MAX_OTP_ATTEMPTS,
  normalizeEmail,
  OTP_TTL_MS,
  otpExpiry,
  remainingOtpAttempts,
} from "../domain/otp";
import { passwordHasher as hasher } from "../infrastructure/passwordHasher";
import { getApiTranslator } from "@/shared/i18n/apiTranslator";
import { authRepository } from "../infrastructure/authRepository";
import { passwordHasher } from "../infrastructure/passwordHasher";
import type {
  ChangePasswordInput,
  ForgotPasswordInput,
  MobileLoginInput,
  RegisterInput,
  ResetPasswordInput,
} from "./authSchemas";

export async function registerUser(input: RegisterInput) {
  const email = normalizeEmail(input.email);
  // Check first: hashing at cost 12 is the expensive part, and a taken address should not spend it.
  if (await authRepository.findUserByEmail(email)) throw new HttpError(409, "auth.register.emailTaken");
  const passwordHash = await passwordHasher.hash(input.password);

  try {
    await authRepository.createUser({ email, passwordHash, name: input.name?.trim() || null });
  } catch (error) {
    const code = prismaErrorCode(error);
    if (code === "P2002") throw new HttpError(409, "auth.register.emailTaken");
    if (code === "P1000" || code === "P1001") {
      throw new HttpError(
        503,
        "auth.register.databaseUnavailable",
      );
    }
    throw error;
  }
  return { ok: true };
}

/**
 * Send a password-reset OTP.
 *
 * Every address gets the same answer, so the response cannot be used to find out which emails are registered:
 * the same message, and the same 60 second cooldown whether or not the account exists. The cooldown is enforced
 * from the rate limiter in the caller, which counts by email, not from the stored code that only real accounts have.
 */
export async function requestPasswordReset(input: ForgotPasswordInput, now = new Date()) {
  const email = normalizeEmail(input.email);
  const sentIfExists = {
    ok: true,
    message: getApiTranslator()("auth.forgotPassword.sentIfExists"),
  };

  // Allow at most one code per email address every 60 seconds.
  const latest = await authRepository.findLatestOtp(email);
  if (latest && isWithinResendCooldown(latest, now)) {
    // Answer like any other request instead of a distinct "wait" error: only an account that exists has a stored
    // code, so a 429 here would confirm that the address is registered.
    return sentIfExists;
  }

  const user = await authRepository.findUserByEmail(email);
  if (!user) return sentIfExists;

  // Use cryptographically secure randomness. An attacker who requests codes could predict Math.random output.
  const otp = generateOtp(secureRandom);
  await authRepository.replaceOtp(email, otp, otpExpiry(now));
  // Do not wait for delivery. Sending takes noticeably longer than the unknown-address path above, and that
  // difference in response time would again reveal which addresses exist.
  const delivery = sendOtpEmail({ to: email, otp, name: user.name, ttlMinutes: OTP_TTL_MS / 60_000 }).catch((error) => {
    console.error("Failed to send the password reset email:", error);
    return null;
  });

  if (process.env.NODE_ENV !== "production") {
    // Local development without SMTP: wait, so the simulated code can be shown on screen.
    const emailRes = await delivery;
    return { ...sentIfExists, devOtp: emailRes?.simulated ? otp : undefined };
  }
  // Keep the serverless function alive until SMTP delivery finishes.
  finishInBackground(delivery);
  return sentIfExists;
}

export async function resetPassword(input: ResetPasswordInput, now = new Date()) {
  const email = normalizeEmail(input.email);
  const otp = input.otp.trim();

  // Spend a guess first, atomically, and only then compare. Counting after comparing lets parallel requests each see
  // zero failures and all get their guess. A null result means there is no code, or its guesses are used up.
  const stored = await authRepository.consumeOtpAttempt(email, MAX_OTP_ATTEMPTS);
  if (!stored) {
    const latest = await authRepository.findLatestOtp(email);
    if (latest) {
      // Out of guesses: invalidate the code so it cannot be tried again.
      await authRepository.deleteOtps(email);
      throw new HttpError(429, "auth.resetPassword.otpLocked");
    }
    // The same generic response as a wrong code, so nobody can tell whether the address has an account.
    throw badRequest("auth.resetPassword.otpMismatch");
  }

  // `attempts` already includes this guess. checkOtp's "locked" test is for stored values from before the guess.
  switch (checkOtp({ ...stored, attempts: stored.attempts - 1 }, otp, now)) {
    case "expired":
      await authRepository.deleteOtps(email);
      throw badRequest("auth.resetPassword.otpExpired");
    case "locked":
      await authRepository.deleteOtps(email);
      throw new HttpError(429, "auth.resetPassword.otpLocked");
    case "mismatch": {
      const remaining = remainingOtpAttempts(stored.attempts);
      if (remaining <= 0) {
        await authRepository.deleteOtps(email);
        throw new HttpError(429, "auth.resetPassword.otpAttemptsExceeded");
      }
      throw badRequest("auth.resetPassword.otpMismatch");
    }
    case "valid":
      break;
  }

  const user = await authRepository.findUserByEmail(email);
  if (!user) throw notFound("auth.resetPassword.accountNotFound");

  const passwordHash = await passwordHasher.hash(input.newPassword);
  await authRepository.resetPasswordByEmail(email, passwordHash);

  return {
    ok: true,
    message: getApiTranslator()("auth.resetPassword.success"),
  };
}

export async function changePassword(userId: string, input: ChangePasswordInput) {
  const user = await authRepository.findUserById(userId);
  if (!user || !user.passwordHash) {
    throw badRequest("auth.changePassword.invalidAccount");
  }
  if (!(await passwordHasher.verify(input.currentPassword, user.passwordHash))) {
    throw badRequest("auth.changePassword.wrongCurrentPassword");
  }
  if (await passwordHasher.verify(input.newPassword, user.passwordHash)) {
    throw badRequest("auth.changePassword.sameAsCurrent");
  }

  await authRepository.updatePassword(userId, await passwordHasher.hash(input.newPassword));
  return { ok: true, message: getApiTranslator()("auth.changePassword.success") };
}

export async function mobileLogin(input: MobileLoginInput) {
  const user = await authRepository.findUserWithProfileByEmail(normalizeEmail(input.email));
  // Always run one bcrypt comparison, so an unknown email takes as long as a wrong password.
  const passwordMatches = await hasher.verify(input.password, user?.passwordHash ?? TIMING_DECOY_HASH);
  if (!user || !user.passwordHash || !passwordMatches) {
    throw new HttpError(401, "auth.mobileLogin.invalidCredentials");
  }

  return {
    token: signMobileToken(user.id, user.tokenVersion),
    user: { id: user.id, email: user.email, name: user.name, profile: user.profile },
  };
}

/**
 * A valid bcrypt hash (cost 12) of a random value nobody knows, compared against when the account does not exist.
 * Same value as the web sign-in in shared/infrastructure/auth.ts.
 */
const TIMING_DECOY_HASH = "$2b$12$.id0HeYcDsHbWtlhi5OHUedr2oo2V6ZjjuESRDHG3esqc0We8MmZK";

/** A uniform CSPRNG value in [0, 1) with sufficient precision for all 900,000 possible OTPs. */
function secureRandom(): number {
  return randomInt(0, 900000) / 900000;
}

function prismaErrorCode(error: unknown): string {
  return typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
}
