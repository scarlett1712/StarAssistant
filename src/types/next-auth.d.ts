import { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user?: DefaultSession["user"] & {
      id: string;
      role?: string;
    };
  }

  interface User {
    id: string;
    role?: string;
    /** Bumped when the password changes, so older sessions can be revoked. */
    tokenVersion?: number;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: string;
    tokenVersion?: number;
  }
}
