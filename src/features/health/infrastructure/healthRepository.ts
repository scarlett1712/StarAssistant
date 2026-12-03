import { db } from "@/shared/infrastructure/db";

/** A database that does not answer in this time counts as down, instead of hanging the health check. */
const PING_TIMEOUT_MS = 3000;

export const healthRepository = {
  /** True when a trivial query succeeds within the timeout. Never throws. */
  async pingDatabase(): Promise<boolean> {
    try {
      await Promise.race([
        db.$queryRaw`SELECT 1`,
        new Promise((_, reject) => setTimeout(() => reject(new Error("database ping timed out")), PING_TIMEOUT_MS)),
      ]);
      return true;
    } catch (error) {
      // Log the cause for operators. It is not put in the response, which is public.
      console.error("Health check: database is not reachable:", error);
      return false;
    }
  },
};
