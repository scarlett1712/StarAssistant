-- Integrity constraints and missing indexes.
--
-- Every statement is safe to run on a database that already has data, and safe to run twice.

-- ---------------------------------------------------------------------------------------------------------------
-- 1. Account and tag names must be unique per user.
--
-- Two accounts with the same name make the chatbot (which finds accounts by name) pick one at random, and a double
-- click used to create the same tag twice. A unique index cannot be created while duplicates exist, so first rename
-- the duplicates instead of failing the deployment or deleting anything. The oldest row keeps its name, and each later
-- duplicate becomes "Name (2)", "Name (3)" and so on, taking the first number that no account of that user already
-- uses. A name the user chose themselves, such as an existing "Ví (2)", is therefore never the one that gets renamed.
-- Names are compared ignoring case, like the lookups in the application.
-- ---------------------------------------------------------------------------------------------------------------

DO $$
DECLARE
  duplicate record;
  candidate text;
  suffix integer;
BEGIN
  FOR duplicate IN
    SELECT "id", "userId", "name"
    FROM (
      SELECT "id", "userId", "name",
             ROW_NUMBER() OVER (PARTITION BY "userId", LOWER("name") ORDER BY "createdAt", "id") AS position
      FROM "BudgetAccount"
    ) AS ranked
    WHERE position > 1
    ORDER BY "userId", "name"
  LOOP
    suffix := 2;
    LOOP
      candidate := duplicate."name" || ' (' || suffix || ')';
      EXIT WHEN NOT EXISTS (
        SELECT 1 FROM "BudgetAccount"
        WHERE "userId" = duplicate."userId" AND LOWER("name") = LOWER(candidate) AND "id" <> duplicate."id"
      );
      suffix := suffix + 1;
    END LOOP;
    UPDATE "BudgetAccount" SET "name" = candidate WHERE "id" = duplicate."id";
  END LOOP;

  FOR duplicate IN
    SELECT "id", "userId", "name"
    FROM (
      SELECT "id", "userId", "name",
             ROW_NUMBER() OVER (PARTITION BY "userId", LOWER("name") ORDER BY "createdAt", "id") AS position
      FROM "CalendarTag"
    ) AS ranked
    WHERE position > 1
    ORDER BY "userId", "name"
  LOOP
    suffix := 2;
    LOOP
      candidate := duplicate."name" || ' (' || suffix || ')';
      EXIT WHEN NOT EXISTS (
        SELECT 1 FROM "CalendarTag"
        WHERE "userId" = duplicate."userId" AND LOWER("name") = LOWER(candidate) AND "id" <> duplicate."id"
      );
      suffix := suffix + 1;
    END LOOP;
    UPDATE "CalendarTag" SET "name" = candidate WHERE "id" = duplicate."id";
  END LOOP;
END $$;

-- Unique on the lower-cased name, so "Ví" and "ví" count as the same account.
CREATE UNIQUE INDEX IF NOT EXISTS "BudgetAccount_userId_name_key" ON "BudgetAccount" ("userId", LOWER("name"));
CREATE UNIQUE INDEX IF NOT EXISTS "CalendarTag_userId_name_key" ON "CalendarTag" ("userId", LOWER("name"));

-- ---------------------------------------------------------------------------------------------------------------
-- 2. Indexes for foreign keys that deletes and joins go through.
-- ---------------------------------------------------------------------------------------------------------------

-- Deleting a chat session deletes its messages. Without an index starting at sessionId that scans every message.
CREATE INDEX IF NOT EXISTS "ChatMessage_sessionId_idx" ON "ChatMessage" ("sessionId");

-- Deleting a budget category deletes its goals.
CREATE INDEX IF NOT EXISTS "BudgetGoal_categoryId_idx" ON "BudgetGoal" ("categoryId");

-- The existing unique index starts with userId and categoryId, which does not serve a lookup by month.
CREATE INDEX IF NOT EXISTS "BudgetGoal_userId_year_month_idx" ON "BudgetGoal" ("userId", "year", "month");

-- The reminder cleanup deletes by age. The old (key, createdAt) index cannot serve that, and key is already unique.
CREATE INDEX IF NOT EXISTS "ReminderNotificationLog_createdAt_idx" ON "ReminderNotificationLog" ("createdAt");
DROP INDEX IF EXISTS "ReminderNotificationLog_key_createdAt_idx";
