import { healthRepository } from "../infrastructure/healthRepository";

export interface HealthReport {
  status: "ok" | "degraded";
  database: "ok" | "down";
  /** When the check ran, so a cached or stale response is easy to spot. */
  timestamp: string;
}

/**
 * Whether the app can do its job. The app is useless without its database, so a failed query reports "degraded" and
 * the endpoint answers 503. That is what a load balancer, a Docker healthcheck or an uptime monitor needs to see to
 * stop sending traffic to, or restart, a broken instance.
 *
 * Deliberately reports nothing about versions, hosts or error text: the endpoint is public.
 */
export async function checkHealth(now = new Date()): Promise<HealthReport> {
  const databaseUp = await healthRepository.pingDatabase();
  return {
    status: databaseUp ? "ok" : "degraded",
    database: databaseUp ? "ok" : "down",
    timestamp: now.toISOString(),
  };
}
