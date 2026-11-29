-- What the booking system (Danplanner) says about a stay at the last sync.
ALTER TABLE "sessions" ADD COLUMN "externalStatus" TEXT;
ALTER TABLE "sessions" ADD COLUMN "externalStatusAt" DATETIME;
