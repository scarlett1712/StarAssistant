import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../infrastructure/healthRepository", () => ({ healthRepository: { pingDatabase: vi.fn() } }));

import { healthRepository } from "../infrastructure/healthRepository";
import { checkHealth } from "./healthUseCases";
import { GET } from "../presentation/api/healthController";

const NOW = new Date("2026-12-03T10:00:00Z");

describe("checkHealth", () => {
  beforeEach(() => vi.clearAllMocks());

  it("reports ok when the database answers", async () => {
    vi.mocked(healthRepository.pingDatabase).mockResolvedValue(true);

    expect(await checkHealth(NOW)).toEqual({ status: "ok", database: "ok", timestamp: "2026-12-03T10:00:00.000Z" });
  });

  it("reports degraded when the database does not answer", async () => {
    vi.mocked(healthRepository.pingDatabase).mockResolvedValue(false);

    expect(await checkHealth(NOW)).toEqual({ status: "degraded", database: "down", timestamp: "2026-12-03T10:00:00.000Z" });
  });
});

describe("GET /api/health", () => {
  beforeEach(() => vi.clearAllMocks());

  it("answers 200 and is never cached when healthy", async () => {
    vi.mocked(healthRepository.pingDatabase).mockResolvedValue(true);

    const res = await GET();

    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toMatchObject({ status: "ok", database: "ok" });
  });

  it("answers 503 when the database is down, so monitors and load balancers react", async () => {
    vi.mocked(healthRepository.pingDatabase).mockResolvedValue(false);

    const res = await GET();

    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("exposes nothing but the status, since the endpoint is public", async () => {
    vi.mocked(healthRepository.pingDatabase).mockResolvedValue(false);

    const body = await (await GET()).json();

    expect(Object.keys(body).sort()).toEqual(["database", "status", "timestamp"]);
  });
});
