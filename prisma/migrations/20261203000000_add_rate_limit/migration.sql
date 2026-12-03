-- CreateTable
-- Shared counters for fixed-window rate limiting. A row per key is updated atomically with INSERT ... ON CONFLICT,
-- so the limit holds across serverless instances (an in-memory counter only sees its own process).
CREATE TABLE IF NOT EXISTS "RateLimit" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "windowStart" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateLimit_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
-- Lets the periodic cleanup find expired windows without scanning the table.
CREATE INDEX IF NOT EXISTS "RateLimit_windowStart_idx" ON "RateLimit"("windowStart");
