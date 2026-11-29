"use server";

// Self check-in on the reception tablet. Only works from the paired tablet
// (kiosk cookie); every action re-checks it. Guests find their booking by
// phone number, confirm, and are checked in — in CampSense and, when enabled
// and possible, on Danplanner too.

import QRCode from "qrcode";
import { headers } from "next/headers";
import { prisma } from "../prisma";
import { logger } from "../logger";
import { rateLimit } from "../rate-limit";
import { runWithApiAuth } from "../auth-context";
import { activateBookingSession } from "../actions";
import { readGlobalSettings } from "../settings";
import { originFromHeaders } from "../mcp/oauth";
import { countryByCode, phoneMatches } from "../phone";
import { fmtDateTime, siteDayKey, siteDayStart } from "../format";
import { arrivedNotCheckedInWhere, isReservationExpired, openReservationWhere } from "../booking-status";
import { unitDisplayName } from "../utils";
import { configuredBookingProvider } from "../booking/provider-factory";
import {
  ARRIVALS_SNAPSHOT_KEY,
  GUESTS_SNAPSHOT_KEY,
  claimBookingSyncSlot,
  readFeedSnapshot,
  syncBookingsWithProvider,
} from "../booking/sync";
import type { ArrivalEntry, BookingEntry } from "../booking/types";
import { currentKioskKey } from "./auth";

export type KioskErrorCode = "NOT_PAIRED" | "RATE" | "INVALID" | "NOT_FOUND" | "CHECKIN_FAILED";

export interface KioskMapPin { url: string; x: number; y: number }

export interface KioskMatch {
  sessionId: number;
  guestName: string;
  unitName: string;
  arrival: string;          // ISO
  departure: string | null; // ISO
  /** READY: can check in now · CHECKED_IN: already in · EARLY: arrives on a later day. */
  state: "READY" | "CHECKED_IN" | "EARLY";
  map: KioskMapPin | null;
}

export type KioskLookupResult = { ok: true; matches: KioskMatch[] } | { ok: false; code: KioskErrorCode };

export type KioskCheckInResult =
  | {
      ok: true;
      alreadyCheckedIn: boolean;
      guestName: string;
      unitName: string;
      departure: string | null;
      portalUrl: string;
      qr: string;
      map: KioskMapPin | null;
    }
  | { ok: false; code: KioskErrorCode };

const MAX_MATCHES = 5;
/** Fetch bookings from Danplanner first when the last sync is older than this. */
const FRESH_SYNC_MS = 3 * 60_000;

async function ensureFreshBookings(): Promise<void> {
  const last = await prisma.globalSetting.findUnique({ where: { key: "_booking_last_sync" } });
  if (last?.value && Date.now() - new Date(last.value).getTime() < FRESH_SYNC_MS) return;
  const settings = await readGlobalSettings();
  if (!settings.booking_provider || settings.booking_provider === "none") return;
  // Share the cron's slot so a lookup never runs a sync on top of another.
  if (!(await claimBookingSyncSlot(20_000))) return;
  const provider = await configuredBookingProvider(settings);
  if (!provider) return;
  const productType = (settings.booking_sync_product_type || "all") as "all" | "tourist" | "seasonal";
  try {
    await syncBookingsWithProvider(provider, settings.booking_provider, productType);
  } catch (e) {
    logger.warn("kiosk", "Hentning fra bookingsystemet før opslag fejlede", e instanceof Error ? e.message : e);
  }
}

function mapPin(siteMapUrl: string | undefined, unit: { mapX: number | null; mapY: number | null }): KioskMapPin | null {
  if (!siteMapUrl || unit.mapX == null || unit.mapY == null) return null;
  return { url: siteMapUrl, x: unit.mapX, y: unit.mapY };
}

async function guard(kind: "lookup" | "checkin"): Promise<KioskErrorCode | null> {
  const key = await currentKioskKey();
  if (!key) return "NOT_PAIRED";
  // Bounds guessing numbers on the tablet; a family checking in uses a few.
  const limit = kind === "lookup" ? rateLimit("kiosk:lookup", 20, 60_000) : rateLimit("kiosk:checkin", 10, 60_000);
  return limit.ok ? null : "RATE";
}

const stayInclude = { unit: { select: { name: true, type: true, mapX: true, mapY: true } } } as const;

export async function kioskLookup(countryCode: string, phone: string): Promise<KioskLookupResult> {
  const blocked = await guard("lookup");
  if (blocked) return { ok: false, code: blocked };
  const country = countryByCode(String(countryCode));
  if (!country || typeof phone !== "string" || phone.replace(/\D/g, "").length < 6 || phone.length > 30) {
    return { ok: false, code: "INVALID" };
  }

  await ensureFreshBookings();

  const now = new Date();
  const tomorrowEnd = siteDayStart(now, 2);
  const candidates = await prisma.session.findMany({
    where: {
      OR: [
        arrivedNotCheckedInWhere(now),
        { status: "ACTIVE" },
        // Early birds: a booking for tomorrow shows up, but can't be checked in yet.
        { AND: [openReservationWhere(now), { checkInTime: { lt: tomorrowEnd } }] },
      ],
    },
    include: stayInclude,
    orderBy: { checkInTime: "asc" },
    take: 2000,
  });

  const settings = await readGlobalSettings();
  const today = siteDayKey(now)!;
  const matches: KioskMatch[] = candidates
    .filter((s) => phoneMatches(s.guestPhone, phone, country))
    .slice(0, MAX_MATCHES)
    .map((s) => ({
      sessionId: s.id,
      guestName: s.guestName,
      unitName: unitDisplayName(s.unit.type, s.unit.name),
      arrival: s.checkInTime.toISOString(),
      departure: s.expectedCheckOut?.toISOString() ?? null,
      state: s.status === "ACTIVE" ? "CHECKED_IN" : siteDayKey(s.checkInTime)! > today ? "EARLY" : "READY",
      map: mapPin(settings.site_map_url, s.unit),
    }));

  logger.info("kiosk", "Opslag på tablet", { country: country.code, matches: matches.length });
  return matches.length ? { ok: true, matches } : { ok: false, code: "NOT_FOUND" };
}

/** Danplanner's booking-product id for a booking, from the last fetched lists. */
async function bookingProductIdFor(bookingId: string): Promise<string | null> {
  const arrivals = await readFeedSnapshot<ArrivalEntry>(ARRIVALS_SNAPSHOT_KEY);
  const fromArrivals = arrivals?.rows.find((r) => r.bookingId === bookingId && r.bookingProductId)?.bookingProductId;
  if (fromArrivals) return fromArrivals;
  const guests = await readFeedSnapshot<BookingEntry>(GUESTS_SNAPSHOT_KEY);
  const row = guests?.rows.find((r) => r.externalBookingId === bookingId);
  const attrs = row?.raw?.attributes ?? {};
  const key = Object.keys(attrs).find((k) => /^booking-?product-?id$/i.test(k));
  return key ? attrs[key] : null;
}

async function checkInOnDanplanner(externalBookingId: string | null): Promise<string> {
  const settings = await readGlobalSettings();
  if (settings.kiosk_danplanner_checkin === "false") return "ikke forsøgt (slået fra)";
  const bookingId = externalBookingId?.startsWith("danplanner:") ? externalBookingId.slice("danplanner:".length) : null;
  if (!bookingId) return "ikke relevant (ikke en Danplanner-booking)";
  const productId = await bookingProductIdFor(bookingId);
  if (!productId) return "IKKE tjekket ind — booking-produkt-id mangler i ankomstlisten; tjek ind manuelt i Danplanner";
  const provider = await configuredBookingProvider(settings);
  if (!provider?.checkInBooking) return "IKKE tjekket ind — Danplanner er ikke sat op";
  try {
    const res = await provider.checkInBooking(bookingId, productId);
    return res.ok ? "tjekket ind" : `IKKE tjekket ind — ${res.error ?? "ukendt fejl"}; tjek ind manuelt i Danplanner`;
  } catch (e) {
    return `IKKE tjekket ind — ${e instanceof Error ? e.message : "fejl"}; tjek ind manuelt i Danplanner`;
  }
}

export async function kioskCheckIn(sessionId: number, countryCode: string, phone: string): Promise<KioskCheckInResult> {
  const blocked = await guard("checkin");
  if (blocked) return { ok: false, code: blocked };
  const country = countryByCode(String(countryCode));
  if (!country || !Number.isInteger(sessionId) || typeof phone !== "string") return { ok: false, code: "INVALID" };

  const session = await prisma.session.findUnique({ where: { id: sessionId }, include: stayInclude });
  // The phone number is the guest's proof — re-checked so a tampered id can't
  // check in someone else's booking.
  if (!session || !phoneMatches(session.guestPhone, phone, country)) return { ok: false, code: "NOT_FOUND" };

  const settings = await readGlobalSettings();
  const now = new Date();
  let alreadyCheckedIn = session.status === "ACTIVE";
  if (!alreadyCheckedIn) {
    const ready = session.status === "PENDING" && !session.cancelledAt && !isReservationExpired(session, now)
      && siteDayKey(session.checkInTime)! <= siteDayKey(now)!;
    if (!ready) return { ok: false, code: "CHECKIN_FAILED" };

    const res = await runWithApiAuth(() => activateBookingSession(session.id, "POSTPAID"));
    if (!res.ok) {
      // Lost a race (someone else checked them in a second ago) counts as done.
      const fresh = await prisma.session.findUnique({ where: { id: session.id }, select: { status: true } });
      if (fresh?.status !== "ACTIVE") {
        logger.warn("kiosk", `Check-in af ophold ${session.id} fejlede`, res.message);
        return { ok: false, code: "CHECKIN_FAILED" };
      }
      alreadyCheckedIn = true;
    } else {
      const danplanner = await checkInOnDanplanner(session.externalBookingId);
      const line = `Selvbetjening (tablet) ${fmtDateTime(now)}: tjekket ind. Danplanner: ${danplanner}.`;
      const current = await prisma.session.findUnique({ where: { id: session.id }, select: { notes: true } });
      await prisma.session.update({
        where: { id: session.id },
        data: { notes: current?.notes ? `${current.notes}\n${line}` : line },
      });
      logger.info("kiosk", `Ophold ${session.id} tjekket ind på tablet`, { danplanner });
    }
  }

  const fresh = await prisma.session.findUnique({ where: { id: session.id }, select: { guestPortalToken: true } });
  const portalUrl = `${originFromHeaders(await headers())}/guest/${fresh!.guestPortalToken}`;
  const qr = await QRCode.toDataURL(portalUrl, { margin: 1, width: 320 });
  return {
    ok: true,
    alreadyCheckedIn,
    guestName: session.guestName,
    unitName: unitDisplayName(session.unit.type, session.unit.name),
    departure: session.expectedCheckOut?.toISOString() ?? null,
    portalUrl,
    qr,
    map: mapPin(settings.site_map_url, session.unit),
  };
}
