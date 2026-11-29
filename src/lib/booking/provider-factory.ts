// Builds the configured booking-system client from the stored settings.
// Plain server module (not a server action) — callers do their own auth.

import { prisma } from "../prisma";
import { logger } from "../logger";
import { readGlobalSettings } from "../settings";
import { getBookingProvider, type BookingProvider } from "./index";

async function persistRefreshedSession(cookies: string): Promise<void> {
  await prisma.globalSetting.upsert({
    where: { key: "danplanner_cookies" },
    create: { key: "danplanner_cookies", value: cookies },
    update: { value: cookies },
  });
  logger.info("danplanner", "Persisted refreshed session cookies");
}

export async function configuredBookingProvider(settings?: Record<string, string>): Promise<BookingProvider | null> {
  const s = settings ?? (await readGlobalSettings());
  return getBookingProvider((s.booking_provider || "none") as "danplanner" | "none", s, persistRefreshedSession);
}
