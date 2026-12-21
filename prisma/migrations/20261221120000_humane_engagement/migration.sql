-- AlterTable: per-user preferences and reminder bookkeeping
ALTER TABLE "User" ADD COLUMN "rouletteOptOut" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "remindersOptOut" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "lastReminderAt" DATETIME;

-- AlterTable: who caused a transaction (e.g. the thanker), for persistent anti-abuse limits
ALTER TABLE "Transaction" ADD COLUMN "actorId" TEXT;

-- AlterTable: Coffee Roulette meetings are rewarded only once confirmed
ALTER TABLE "CoffeePair" ADD COLUMN "completedAt" DATETIME;

-- CreateIndex
CREATE INDEX "Transaction_actorId_createdAt_idx" ON "Transaction"("actorId", "createdAt");
CREATE INDEX "Transaction_createdAt_idx" ON "Transaction"("createdAt");
