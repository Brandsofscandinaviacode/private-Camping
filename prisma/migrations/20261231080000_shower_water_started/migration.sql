-- When the valve was opened for a shower; null = not yet.
ALTER TABLE "shower_sessions" ADD COLUMN "waterStartedAt" DATETIME;
