import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * How long an unused connection stays open. The driver's default of 10 seconds is shorter than the pause between two
 * user actions, so most actions paid for a new TLS connection (about 250 ms) on top of their query.
 */
const IDLE_CONNECTION_TIMEOUT_MS = 5 * 60 * 1000;

function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }
  const adapter = new PrismaPg({
    connectionString: url,
    idleTimeoutMillis: IDLE_CONNECTION_TIMEOUT_MS,
    // Stops routers from silently dropping a connection that is open but quiet.
    keepAlive: true,
  });
  return new PrismaClient({
    adapter,
    log: ["error", "warn"],
  });
}

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}
