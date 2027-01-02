-- Fee added once per shower, on top of the minutes.
ALTER TABLE "showers" ADD COLUMN "serviceFee" REAL NOT NULL DEFAULT 0;
