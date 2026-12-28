-- Number the messages of each conversation 1, 2, 3... so that:
-- - the unread count is "lastSeq" - "lastReadSeq", without reading any message;
-- - a device that has message 10 and receives 12 knows it missed 11, and asks for exactly that;
-- - resending after a network failure cannot create the message twice ("clientId").
--
-- Nothing is deleted. Triggers assign the numbers, so versions of the app that do not know these columns keep working
-- on the same database.

BEGIN;

ALTER TABLE "Conversation" ADD COLUMN "lastSeq" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ConversationMember" ADD COLUMN "lastReadSeq" INTEGER NOT NULL DEFAULT 0;
-- ALTER TABLE also blocks writes to these tables until COMMIT, so no message can slip in between the numbering of
-- existing rows and the creation of the trigger.
ALTER TABLE "Message" ADD COLUMN "seq" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "clientId" TEXT;

-- Existing messages, in the order they were sent.
UPDATE "Message" AS m
SET "seq" = numbered.position
FROM (
  SELECT "id", ROW_NUMBER() OVER (PARTITION BY "conversationId" ORDER BY "createdAt", "id") AS position
  FROM "Message"
) AS numbered
WHERE numbered."id" = m."id";

UPDATE "Conversation" AS c
SET "lastSeq" = newest.seq
FROM (SELECT "conversationId", MAX("seq") AS seq FROM "Message" GROUP BY "conversationId") AS newest
WHERE newest."conversationId" = c."id";

-- A member has read what arrived before they last opened the conversation, and everything before their own messages.
UPDATE "ConversationMember" AS cm
SET "lastReadSeq" = seen.seq
FROM (
  SELECT member."id", MAX(m."seq") AS seq
  FROM "ConversationMember" AS member
  JOIN "Message" AS m ON m."conversationId" = member."conversationId"
  WHERE m."createdAt" <= member."lastReadAt" OR m."senderId" = member."userId"
  GROUP BY member."id"
) AS seen
WHERE seen."id" = cm."id";

CREATE UNIQUE INDEX "Message_conversationId_seq_key" ON "Message"("conversationId", "seq");
CREATE UNIQUE INDEX "Message_conversationId_senderId_clientId_key" ON "Message"("conversationId", "senderId", "clientId");

-- Give each new message the next number. The UPDATE locks the conversation, so two messages sent at the same moment get
-- different numbers, and numbers become visible in order. If the insert fails, the number is rolled back with it, which
-- keeps the numbers free of gaps.
CREATE FUNCTION "assign_message_seq"() RETURNS trigger AS $$
BEGIN
  UPDATE "Conversation"
  SET "lastSeq" = "lastSeq" + 1, "updatedAt" = CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
  WHERE "id" = NEW."conversationId"
  RETURNING "lastSeq" INTO NEW."seq";

  -- People have read their own message and what came before it.
  IF NEW."senderId" IS NOT NULL THEN
    UPDATE "ConversationMember" SET "lastReadSeq" = NEW."seq"
    WHERE "conversationId" = NEW."conversationId" AND "userId" = NEW."senderId";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "Message_assign_seq" BEFORE INSERT ON "Message"
FOR EACH ROW EXECUTE FUNCTION "assign_message_seq"();

-- Versions of the app from before this migration record reading only as a time. Translate that into a number.
CREATE FUNCTION "sync_last_read_seq"() RETURNS trigger AS $$
BEGIN
  SELECT GREATEST(NEW."lastReadSeq", "lastSeq") INTO NEW."lastReadSeq"
  FROM "Conversation" WHERE "id" = NEW."conversationId";
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "ConversationMember_sync_last_read_seq" BEFORE UPDATE OF "lastReadAt" ON "ConversationMember"
FOR EACH ROW
WHEN (NEW."lastReadAt" IS DISTINCT FROM OLD."lastReadAt" AND NEW."lastReadSeq" = OLD."lastReadSeq")
EXECUTE FUNCTION "sync_last_read_seq"();

COMMIT;
