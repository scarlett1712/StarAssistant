-- CreateEnum
CREATE TYPE "FriendStatus" AS ENUM ('PENDING', 'ACCEPTED', 'BLOCKED');
CREATE TYPE "VisibilityScope" AS ENUM ('PRIVATE', 'FRIENDS', 'CUSTOM', 'PUBLIC');
CREATE TYPE "CalendarShareLevel" AS ENUM ('NONE', 'BUSY_ONLY', 'FULL');
CREATE TYPE "CalendarVisibility" AS ENUM ('DEFAULT', 'PRIVATE', 'BUSY_ONLY', 'FULL');
CREATE TYPE "ParticipantRole" AS ENUM ('HOST', 'MEMBER');
CREATE TYPE "InviteStatus" AS ENUM ('INVITED', 'ACCEPTED', 'DECLINED');
CREATE TYPE "ConversationType" AS ENUM ('DIRECT', 'GROUP');
CREATE TYPE "SenderType" AS ENUM ('USER', 'AI');
CREATE TYPE "MemberRole" AS ENUM ('ADMIN', 'MEMBER');
CREATE TYPE "SplitType" AS ENUM ('EQUAL', 'EXACT');

-- AlterTable
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "username" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "User_username_key" ON "User"("username");

ALTER TABLE "CalendarEvent" ADD COLUMN IF NOT EXISTS "visibility" "CalendarVisibility" NOT NULL DEFAULT 'DEFAULT';

ALTER TABLE "DiaryPhoto"
  ADD COLUMN IF NOT EXISTS "visibility" "VisibilityScope" NOT NULL DEFAULT 'PRIVATE',
  ADD COLUMN IF NOT EXISTS "hideMealCalories" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "hideTransactionAmount" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS "DiaryPhoto_visibility_takenAt_idx" ON "DiaryPhoto"("visibility", "takenAt");

-- CreateTable MonthlyBrief
CREATE TABLE IF NOT EXISTS "MonthlyBrief" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "year" INTEGER NOT NULL,
  "month" INTEGER NOT NULL,
  "statsJson" JSONB NOT NULL,
  "narrative" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MonthlyBrief_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MonthlyBrief_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "MonthlyBrief_userId_year_month_key" ON "MonthlyBrief"("userId", "year", "month");
CREATE INDEX IF NOT EXISTS "MonthlyBrief_userId_year_month_idx" ON "MonthlyBrief"("userId", "year", "month");

-- CreateTable Friendship
CREATE TABLE IF NOT EXISTS "Friendship" (
  "id" TEXT NOT NULL,
  "requesterId" TEXT NOT NULL,
  "addresseeId" TEXT NOT NULL,
  "status" "FriendStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Friendship_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Friendship_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Friendship_addresseeId_fkey" FOREIGN KEY ("addresseeId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "Friendship_requesterId_addresseeId_key" ON "Friendship"("requesterId", "addresseeId");
CREATE INDEX IF NOT EXISTS "Friendship_addresseeId_status_idx" ON "Friendship"("addresseeId", "status");
CREATE INDEX IF NOT EXISTS "Friendship_requesterId_status_idx" ON "Friendship"("requesterId", "status");

-- CreateTable DiaryPhotoAudience
CREATE TABLE IF NOT EXISTS "DiaryPhotoAudience" (
  "photoId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  CONSTRAINT "DiaryPhotoAudience_pkey" PRIMARY KEY ("photoId", "userId"),
  CONSTRAINT "DiaryPhotoAudience_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "DiaryPhoto"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "DiaryPhotoAudience_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "DiaryPhotoAudience_userId_idx" ON "DiaryPhotoAudience"("userId");

-- CreateTable CalendarShareRule
CREATE TABLE IF NOT EXISTS "CalendarShareRule" (
  "id" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "viewerId" TEXT NOT NULL,
  "level" "CalendarShareLevel" NOT NULL DEFAULT 'NONE',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CalendarShareRule_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CalendarShareRule_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CalendarShareRule_viewerId_fkey" FOREIGN KEY ("viewerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "CalendarShareRule_ownerId_viewerId_key" ON "CalendarShareRule"("ownerId", "viewerId");
CREATE INDEX IF NOT EXISTS "CalendarShareRule_viewerId_idx" ON "CalendarShareRule"("viewerId");

-- CreateTable CalendarEventParticipant
CREATE TABLE IF NOT EXISTS "CalendarEventParticipant" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "role" "ParticipantRole" NOT NULL DEFAULT 'MEMBER',
  "status" "InviteStatus" NOT NULL DEFAULT 'INVITED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CalendarEventParticipant_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CalendarEventParticipant_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "CalendarEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CalendarEventParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "CalendarEventParticipant_eventId_userId_key" ON "CalendarEventParticipant"("eventId", "userId");
CREATE INDEX IF NOT EXISTS "CalendarEventParticipant_userId_status_idx" ON "CalendarEventParticipant"("userId", "status");

-- CreateTable Conversation
CREATE TABLE IF NOT EXISTS "Conversation" (
  "id" TEXT NOT NULL,
  "type" "ConversationType" NOT NULL DEFAULT 'DIRECT',
  "title" TEXT,
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "Conversation_updatedAt_idx" ON "Conversation"("updatedAt");

-- CreateTable ConversationMember
CREATE TABLE IF NOT EXISTS "ConversationMember" (
  "id" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "role" "MemberRole" NOT NULL DEFAULT 'MEMBER',
  "lastReadAt" TIMESTAMP(3),
  "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ConversationMember_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ConversationMember_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ConversationMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "ConversationMember_conversationId_userId_key" ON "ConversationMember"("conversationId", "userId");
CREATE INDEX IF NOT EXISTS "ConversationMember_userId_idx" ON "ConversationMember"("userId");

-- CreateTable Message
CREATE TABLE IF NOT EXISTS "Message" (
  "id" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "senderId" TEXT,
  "senderType" "SenderType" NOT NULL DEFAULT 'USER',
  "content" TEXT NOT NULL,
  "replyToPhotoId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Message_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Message_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Message_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "Message_replyToPhotoId_fkey" FOREIGN KEY ("replyToPhotoId") REFERENCES "DiaryPhoto"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "Message_conversationId_createdAt_idx" ON "Message"("conversationId", "createdAt");
CREATE INDEX IF NOT EXISTS "Message_replyToPhotoId_idx" ON "Message"("replyToPhotoId");

-- CreateTable GroupExpense
CREATE TABLE IF NOT EXISTS "GroupExpense" (
  "id" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "paidByUserId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "amount" DOUBLE PRECISION NOT NULL,
  "splitType" "SplitType" NOT NULL DEFAULT 'EQUAL',
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GroupExpense_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GroupExpense_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "GroupExpense_paidByUserId_fkey" FOREIGN KEY ("paidByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "GroupExpense_conversationId_createdAt_idx" ON "GroupExpense"("conversationId", "createdAt");

-- CreateTable GroupExpenseShare
CREATE TABLE IF NOT EXISTS "GroupExpenseShare" (
  "id" TEXT NOT NULL,
  "expenseId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "shareAmount" DOUBLE PRECISION NOT NULL,
  "settled" BOOLEAN NOT NULL DEFAULT false,
  "settledAt" TIMESTAMP(3),
  CONSTRAINT "GroupExpenseShare_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GroupExpenseShare_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "GroupExpense"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "GroupExpenseShare_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "GroupExpenseShare_expenseId_userId_key" ON "GroupExpenseShare"("expenseId", "userId");
CREATE INDEX IF NOT EXISTS "GroupExpenseShare_userId_settled_idx" ON "GroupExpenseShare"("userId", "settled");
