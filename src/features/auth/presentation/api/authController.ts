import { NextRequest } from "next/server";
import { badRequest, HttpError, withErrorHandling, withUser } from "@/shared/presentation/http";
import { clientIp } from "@/shared/presentation/rateLimit";
import { checkSharedRateLimit } from "@/shared/infrastructure/sharedRateLimiter";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  mobileLoginSchema,
  registerSchema,
  resetPasswordSchema,
} from "../../application/authSchemas";
import {
  changePassword,
  mobileLogin,
  registerUser,
  requestPasswordReset,
  resetPassword,
} from "../../application/authUseCases";

const MINUTE_MS = 60 * 1000;
const MOBILE_LOGIN_LIMIT_PER_CLIENT = { maxRequests: 10, windowMs: 15 * MINUTE_MS };
const MOBILE_LOGIN_LIMIT_PER_EMAIL = { maxRequests: 50, windowMs: 15 * MINUTE_MS };

/** Treat malformed bodies as empty so Zod returns the usual validation error. */
const readJsonOrNull = (req: NextRequest): Promise<unknown> => req.json().catch(() => null);

export const registerHandler = withErrorHandling(
  async (req) => {
    const body: unknown = await req.json().catch(() => {
      throw badRequest("auth.register.invalidBody");
    });
    return registerUser(registerSchema.parse(body));
  },
  { errorCode: "auth.register.serverError", rateLimit: { keyPrefix: "register", limit: 10, windowMs: 10 * MINUTE_MS } },
);

export const forgotPasswordHandler = withErrorHandling(
  async (req) => {
    return requestPasswordReset(forgotPasswordSchema.parse(await readJsonOrNull(req)));
  },
  { errorCode: "auth.forgotPassword.serverError", rateLimit: { keyPrefix: "forgot-pw", limit: 3, windowMs: 5 * MINUTE_MS } },
);

export const resetPasswordHandler = withErrorHandling(
  async (req) => {
    return resetPassword(resetPasswordSchema.parse(await readJsonOrNull(req)));
  },
  { errorCode: "auth.resetPassword.serverError", rateLimit: { keyPrefix: "reset-pw", limit: 5, windowMs: MINUTE_MS } },
);

/** Apply the IP rate limit before authentication. */
export const changePasswordHandler = withUser(
  async (req, userId) => changePassword(userId, changePasswordSchema.parse(await readJsonOrNull(req))),
  { errorCode: "auth.changePassword.serverError", rateLimit: { keyPrefix: "change-pw", limit: 5, windowMs: MINUTE_MS } },
);

export const mobileLoginHandler = withErrorHandling(
  async (req) => {
    const input = mobileLoginSchema.parse(await readJsonOrNull(req));
    const email = input.email.trim().toLowerCase();
    const ip = clientIp(req);
    const [perClient, perEmail] = await Promise.all([
      checkSharedRateLimit(`mobile-login:${ip}:${email}`, MOBILE_LOGIN_LIMIT_PER_CLIENT),
      checkSharedRateLimit(`mobile-login:email:${email}`, MOBILE_LOGIN_LIMIT_PER_EMAIL),
    ]);
    if (!perClient.success || !perEmail.success) {
      throw new HttpError(429, "common.tooManyRequests");
    }
    return mobileLogin(input);
  },
  { errorCode: "auth.mobileLogin.serverError", rateLimit: { keyPrefix: "mobile-login", limit: 10, windowMs: MINUTE_MS } },
);
