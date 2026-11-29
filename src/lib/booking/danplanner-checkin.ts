// Check a CampSense stay in on Danplanner (Checkin/OverviewPost). Shared by
// the self check-in tablet and the "Tjek ind i Danplanner" button on the
// booking page. Server-only module — callers do their own auth.

import { prisma } from "../prisma";
import { logger } from "../logger";
import { fmtDateTime } from "../format";
import { readGlobalSettings } from "../settings";
import { bookingProductIdFromRaw } from "./danplanner";
import { configuredBookingProvider } from "./provider-factory";
import { ARRIVALS_SNAPSHOT_KEY, GUESTS_SNAPSHOT_KEY, readFeedSnapshot } from "./sync";
import type { ArrivalEntry, BookingEntry } from "./types";

const PREFIX = "danplanner:";

/** Danplanner's booking-product id for a booking, from the last fetched lists. */
export async function bookingProductIdFor(bookingId: string): Promise<string | null> {
  const arrivals = await readFeedSnapshot<ArrivalEntry>(ARRIVALS_SNAPSHOT_KEY);
  const fromArrivals = arrivals?.rows.find((r) => r.bookingId === bookingId)?.bookingProductId;
  if (fromArrivals) return fromArrivals;
  const guests = await readFeedSnapshot<BookingEntry>(GUESTS_SNAPSHOT_KEY);
  return bookingProductIdFromRaw(guests?.rows.find((r) => r.externalBookingId === bookingId)?.raw);
}

export interface DanplannerCheckInOutcome {
  ok: boolean;
  /** Danish, for the booking note / the desk. */
  message: string;
}

/**
 * Check the stay's booking in on Danplanner and note the outcome on the stay.
 * On success the stay's booking-system status becomes ON_SITE right away,
 * without waiting for the next sync.
 */
export async function checkInStayOnDanplanner(sessionId: number, source: string): Promise<DanplannerCheckInOutcome> {
  const session = await prisma.session.findUnique({ where: { id: sessionId }, select: { externalBookingId: true } });
  const bookingId = session?.externalBookingId?.startsWith(PREFIX) ? session.externalBookingId.slice(PREFIX.length) : null;

  let outcome: DanplannerCheckInOutcome;
  if (!bookingId) {
    outcome = { ok: false, message: "ikke en Danplanner-booking" };
  } else {
    const productId = await bookingProductIdFor(bookingId);
    const provider = await configuredBookingProvider(await readGlobalSettings());
    if (!productId) {
      outcome = { ok: false, message: "booking-produkt-id mangler i Danplanners lister — tjek ind manuelt i Danplanner" };
    } else if (!provider?.checkInBooking) {
      outcome = { ok: false, message: "Danplanner er ikke sat op" };
    } else {
      try {
        const res = await provider.checkInBooking(bookingId, productId);
        outcome = res.ok
          ? { ok: true, message: "tjekket ind" }
          : { ok: false, message: `${res.error ?? "ukendt fejl"} — tjek ind manuelt i Danplanner` };
      } catch (e) {
        outcome = { ok: false, message: `${e instanceof Error ? e.message : "fejl"} — tjek ind manuelt i Danplanner` };
      }
    }
  }

  const line = `${source} ${fmtDateTime(new Date())}: Danplanner ${outcome.ok ? "tjekket ind" : `IKKE tjekket ind (${outcome.message})`}.`;
  const current = await prisma.session.findUnique({ where: { id: sessionId }, select: { notes: true } });
  await prisma.session.update({
    where: { id: sessionId },
    data: {
      notes: current?.notes ? `${current.notes}\n${line}` : line,
      ...(outcome.ok ? { externalStatus: "ON_SITE", externalStatusAt: new Date() } : {}),
    },
  });
  logger.info("danplanner", `Tjek ind af ophold ${sessionId}`, { source, ok: outcome.ok, message: outcome.message });
  return outcome;
}
