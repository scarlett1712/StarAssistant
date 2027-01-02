import { cache } from "react";
import { compare } from "bcryptjs";
import { type NextAuthOptions, getServerSession } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { db } from "@/shared/infrastructure/db";
import { ROUTES } from "@/shared/config/routes";
import { LOGIN_RATE_LIMITED_ERROR } from "@/shared/config/auth";
import { checkSharedRateLimit } from "./sharedRateLimiter";

/**
 * Sign-in attempt limits, shared by every server instance.
 * - Per address and email: stops one client from guessing a password. Because the email is part of the key, an
 *   attacker cannot lock a victim out from their own address by spending the victim's attempts.
 * - Per email alone, with a much higher ceiling: a distributed attack on one account is still slowed down, but it
 *   takes a large botnet rather than a single script to lock the real owner out.
 */
const LOGIN_LIMIT_PER_CLIENT = { maxRequests: 10, windowMs: 15 * 60 * 1000 };
const LOGIN_LIMIT_PER_EMAIL = { maxRequests: 50, windowMs: 15 * 60 * 1000 };

/**
 * A valid bcrypt hash (cost 12) of a random value nobody knows. Comparing against it when the account does not exist
 * makes that path take as long as a real check, so response time does not reveal which emails are registered.
 */
const TIMING_DECOY_HASH = "$2b$12$.id0HeYcDsHbWtlhi5OHUedr2oo2V6ZjjuESRDHG3esqc0We8MmZK";

/** The address that made the request, from the headers NextAuth passes to authorize(). */
function requestIp(headers: Record<string, unknown> | undefined): string {
  const get = (name: string) => {
    const value = headers?.[name];
    return typeof value === "string" ? value : undefined;
  };
  const platform = get("x-vercel-forwarded-for") || get("x-real-ip");
  if (platform) return platform.split(",")[0].trim();
  const forwarded = get("x-forwarded-for")?.split(",").map((part) => part.trim()).filter(Boolean);
  return forwarded?.length ? forwarded[forwarded.length - 1] : "anonymous";
}

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      id: "credentials",
      name: "Email và mật khẩu",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Mật khẩu", type: "password" },
      },
      async authorize(credentials, req) {
        const email = credentials?.email?.trim().toLowerCase();
        const password = credentials?.password;
        if (!email || !password) return null;

        const ip = requestIp(req?.headers as Record<string, unknown> | undefined);
        const [perClient, perEmail] = await Promise.all([
          checkSharedRateLimit(`login:${ip}:${email}`, LOGIN_LIMIT_PER_CLIENT),
          checkSharedRateLimit(`login:email:${email}`, LOGIN_LIMIT_PER_EMAIL),
        ]);
        if (!perClient.success || !perEmail.success) {
          throw new Error(LOGIN_RATE_LIMITED_ERROR);
        }

        const user = await db.user.findUnique({ where: { email } });
        // Always run one bcrypt comparison, so unknown accounts and wrong passwords take the same time.
        const valid = await compare(password, user?.passwordHash ?? TIMING_DECOY_HASH);
        if (!user?.passwordHash || !valid) return null;

        return {
          id: user.id,
          email: user.email,
          name: user.name ?? undefined,
          role: user.role ?? "USER",
          tokenVersion: user.tokenVersion ?? 0,
        };
      },
    }),
  ],
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  pages: {
    signIn: ROUTES.login,
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user?.id) {
        token.id = user.id;
        token.role = user.role ?? "USER";
        token.tokenVersion = user.tokenVersion ?? 0;
      }
      return token;
    },
    async session({ session, token }) {
      if (!session.user || !token.id) return session;

      // Fail closed: if the account cannot be confirmed, treat the session as signed out. Accepting the token when the
      // database errors would let a revoked token (after a password change) or a deleted account back in.
      try {
        const dbUser = await db.user.findUnique({
          where: { id: token.id },
          select: { name: true, email: true, role: true, tokenVersion: true },
        });
        if (!dbUser) return {} as typeof session;
        if (typeof token.tokenVersion === "number" && token.tokenVersion < dbUser.tokenVersion) {
          // The password was changed since this token was issued.
          return {} as typeof session;
        }

        session.user.id = token.id;
        session.user.name = dbUser.name;
        session.user.email = dbUser.email;
        session.user.role = dbUser.role ?? "USER";
        return session;
      } catch (e) {
        console.error("Could not verify the session user:", e);
        return {} as typeof session;
      }
    },
  },
};

export const getAuthSession = cache(() => getServerSession(authOptions));
