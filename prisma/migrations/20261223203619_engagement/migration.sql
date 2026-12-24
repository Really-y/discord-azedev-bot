-- AlterTable
ALTER TABLE "DailyQuestion" ADD COLUMN "channelId" TEXT;
ALTER TABLE "DailyQuestion" ADD COLUMN "messageId" TEXT;
ALTER TABLE "DailyQuestion" ADD COLUMN "threadId" TEXT;

-- CreateTable
CREATE TABLE "DailyActivity" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "messages" INTEGER NOT NULL DEFAULT 0,
    "replies" INTEGER NOT NULL DEFAULT 0,
    "peopleReached" INTEGER NOT NULL DEFAULT 0,
    "channelsUsed" INTEGER NOT NULL DEFAULT 0,
    "reactionsGiven" INTEGER NOT NULL DEFAULT 0,
    "thanksGiven" INTEGER NOT NULL DEFAULT 0,
    "thanksReceived" INTEGER NOT NULL DEFAULT 0,
    "newcomerReplies" INTEGER NOT NULL DEFAULT 0,
    "questionsAnswered" INTEGER NOT NULL DEFAULT 0,
    "dailyAnswers" INTEGER NOT NULL DEFAULT 0,
    "voiceMinutes" INTEGER NOT NULL DEFAULT 0,
    "questsCompleted" INTEGER NOT NULL DEFAULT 0,
    "messageXp" INTEGER NOT NULL DEFAULT 0,
    "xpEarned" INTEGER NOT NULL DEFAULT 0,
    "pointsEarned" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "DailyActivity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HourlyActivity" (
    "day" TEXT NOT NULL,
    "hour" INTEGER NOT NULL,
    "messages" INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY ("day", "hour")
);

-- CreateTable
CREATE TABLE "UserQuest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "questKey" TEXT NOT NULL,
    "slot" INTEGER NOT NULL,
    "rerolled" BOOLEAN NOT NULL DEFAULT false,
    "completedAt" DATETIME,
    CONSTRAINT "UserQuest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "UserAchievement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "earnedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UserAchievement_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CommunityGoal" (
    "week" TEXT NOT NULL PRIMARY KEY,
    "metric" TEXT NOT NULL,
    "target" INTEGER NOT NULL,
    "startDay" TEXT NOT NULL,
    "endDay" TEXT NOT NULL,
    "channelId" TEXT,
    "messageId" TEXT,
    "completedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "MemberPost" (
    "messageId" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "repliedAt" DATETIME,
    "callFor" TEXT,
    "channelId" TEXT,
    CONSTRAINT "MemberPost_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WaitingMessage" (
    "messageId" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "topics" TEXT,
    "askedAt" DATETIME,
    "talkedAt" DATETIME,
    CONSTRAINT "WaitingMessage_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "WaitingMessage_channelId_idx" ON "WaitingMessage"("channelId");

-- CreateTable
CREATE TABLE "NewcomerWatch" (
    "userId" TEXT NOT NULL PRIMARY KEY,
    "channelId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "repliedAt" DATETIME,
    "alertedAt" DATETIME,
    "remindedAt" DATETIME,
    CONSTRAINT "NewcomerWatch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Pulse" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "week" TEXT NOT NULL,
    "dimension" TEXT NOT NULL,
    "secret" TEXT,
    "channelId" TEXT,
    "messageId" TEXT,
    "openedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" DATETIME
);

-- CreateTable
CREATE TABLE "PulseResponse" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pulseId" TEXT NOT NULL,
    "voterKey" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    CONSTRAINT "PulseResponse_pulseId_fkey" FOREIGN KEY ("pulseId") REFERENCES "Pulse" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ShopItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "roleId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Purchase" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "itemKey" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Purchase_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_CoffeePair" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "user1Id" TEXT NOT NULL,
    "user2Id" TEXT NOT NULL,
    "pairedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "week" TEXT NOT NULL,
    "threadId" TEXT,
    "user1Confirmed" BOOLEAN NOT NULL DEFAULT false,
    "user2Confirmed" BOOLEAN NOT NULL DEFAULT false,
    "completedAt" DATETIME,
    CONSTRAINT "CoffeePair_user1Id_fkey" FOREIGN KEY ("user1Id") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CoffeePair_user2Id_fkey" FOREIGN KEY ("user2Id") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_CoffeePair" ("id", "pairedAt", "user1Id", "user2Id", "week") SELECT "id", "pairedAt", "user1Id", "user2Id", "week" FROM "CoffeePair";
DROP TABLE "CoffeePair";
ALTER TABLE "new_CoffeePair" RENAME TO "CoffeePair";
CREATE INDEX "CoffeePair_user1Id_idx" ON "CoffeePair"("user1Id");
CREATE INDEX "CoffeePair_user2Id_idx" ON "CoffeePair"("user2Id");
CREATE INDEX "CoffeePair_week_idx" ON "CoffeePair"("week");
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "discordId" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "azcPoints" INTEGER NOT NULL DEFAULT 0,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "level" INTEGER NOT NULL DEFAULT 1,
    "lastActive" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "joinedAt" DATETIME,
    "leftAt" DATETIME,
    "firstMessageAt" DATETIME,
    "currentStreak" INTEGER NOT NULL DEFAULT 0,
    "longestStreak" INTEGER NOT NULL DEFAULT 0,
    "lastStreakWeek" TEXT,
    "dmOptIn" BOOLEAN NOT NULL DEFAULT false,
    "coffeeOptIn" BOOLEAN NOT NULL DEFAULT false,
    "coffeeJoinedAt" DATETIME,
    "levelUpNotices" BOOLEAN NOT NULL DEFAULT true,
    "trackingOptOut" BOOLEAN NOT NULL DEFAULT false,
    "insightsConsentAt" DATETIME,
    "insightsStep" TEXT,
    "motivationType" TEXT,
    "helpTopics" TEXT,
    "helpAskedAt" DATETIME,
    "helpMissed" INTEGER NOT NULL DEFAULT 0,
    "lastReminderAt" DATETIME,
    "reminderCount" INTEGER NOT NULL DEFAULT 0
);
INSERT INTO "new_User" ("azcPoints", "createdAt", "discordId", "id", "lastActive", "level", "updatedAt", "username", "xp") SELECT "azcPoints", "createdAt", "discordId", "id", "lastActive", "level", "updatedAt", "username", "xp" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_discordId_key" ON "User"("discordId");
CREATE INDEX "User_azcPoints_idx" ON "User"("azcPoints");
CREATE INDEX "User_lastActive_idx" ON "User"("lastActive");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "DailyActivity_day_idx" ON "DailyActivity"("day");

-- CreateIndex
CREATE UNIQUE INDEX "DailyActivity_userId_day_key" ON "DailyActivity"("userId", "day");

-- CreateIndex
CREATE INDEX "UserQuest_day_idx" ON "UserQuest"("day");

-- CreateIndex
CREATE UNIQUE INDEX "UserQuest_userId_day_questKey_key" ON "UserQuest"("userId", "day", "questKey");

-- CreateIndex
CREATE UNIQUE INDEX "UserQuest_userId_day_slot_key" ON "UserQuest"("userId", "day", "slot");

-- CreateIndex
CREATE UNIQUE INDEX "UserAchievement_userId_key_key" ON "UserAchievement"("userId", "key");

-- CreateIndex
CREATE INDEX "NewcomerWatch_messageId_idx" ON "NewcomerWatch"("messageId");

-- CreateIndex
CREATE INDEX "MemberPost_callFor_idx" ON "MemberPost"("callFor");

-- CreateIndex
CREATE UNIQUE INDEX "Pulse_week_key" ON "Pulse"("week");

-- CreateIndex
CREATE UNIQUE INDEX "PulseResponse_pulseId_voterKey_key" ON "PulseResponse"("pulseId", "voterKey");

-- CreateIndex
CREATE INDEX "Purchase_userId_createdAt_idx" ON "Purchase"("userId", "createdAt");

-- Data from the previous version

-- A pair without a thread ID counts as not announced yet, so this week's pairs
-- would be announced and paid a second time.
UPDATE "CoffeePair" SET "threadId" = 'legacy';

-- Known members have written before; their next message is not their first.
UPDATE "User" SET "firstMessageAt" = "createdAt" WHERE "lastActive" IS NOT NULL;

-- Earlier entries named the person who gave thanks.
UPDATE "Transaction" SET "description" = 'Thanks received' WHERE "description" LIKE 'Thanked by %';

-- Reached before achievements existed. Without this every existing member's
-- next message would announce them publicly.
INSERT INTO "UserAchievement" ("id", "userId", "key")
SELECT lower(hex(randomblob(16))), "User"."id", "earned"."key"
FROM "User"
JOIN (
    SELECT 'first_words' AS "key", 1 AS "level"
    UNION ALL SELECT 'level_5', 5
    UNION ALL SELECT 'level_10', 10
) AS "earned" ON "User"."level" >= "earned"."level"
WHERE "User"."lastActive" IS NOT NULL;
