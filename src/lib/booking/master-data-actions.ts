"use server";

// Indstillinger → Booking → Danplanner-data: everything the booking system
// sent on the last fetch (guests on site / arriving, the week's arrivals) and
// how each booking and resource maps to CampSense. Admin only.

import { requireAuth } from "../auth";
import { prisma } from "../prisma";
import { unitDisplayName } from "../utils";
import { configuredBookingProvider } from "./provider-factory";
import {
  ARRIVALS_SNAPSHOT_KEY,
  GUESTS_SNAPSHOT_KEY,
  readFeedSnapshot,
  refreshArrivalsSnapshot,
  type FeedSnapshot,
} from "./sync";
import type { ArrivalEntry, BookingEntry } from "./types";

export interface MasterDataLink {
  sessionId: number;
  status: string;
  cancelled: boolean;
  unit: string;
}

export interface DanplannerMasterData {
  guests: FeedSnapshot<BookingEntry> | null;
  arrivals: FeedSnapshot<ArrivalEntry> | null;
  /** externalBookingId ("danplanner:123") → the CampSense stay it is linked to. */
  links: Record<string, MasterDataLink>;
  units: { id: number; name: string; type: string; externalId: string | null; resourceType: string | null }[];
}

export async function getDanplannerMasterData(): Promise<DanplannerMasterData> {
  await requireAuth();
  const [guests, arrivals, units] = await Promise.all([
    readFeedSnapshot<BookingEntry>(GUESTS_SNAPSHOT_KEY),
    readFeedSnapshot<ArrivalEntry>(ARRIVALS_SNAPSHOT_KEY),
    prisma.unit.findMany({
      select: { id: true, name: true, type: true, externalId: true, resourceType: { select: { name: true } } },
      orderBy: [{ resourceTypeId: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);

  const refs = new Set<string>();
  for (const b of guests?.rows ?? []) refs.add(`danplanner:${b.externalBookingId}`);
  for (const a of arrivals?.rows ?? []) if (a.bookingId) refs.add(`danplanner:${a.bookingId}`);
  const sessions = refs.size
    ? await prisma.session.findMany({
        where: { externalBookingId: { in: [...refs] } },
        select: { id: true, status: true, cancelledAt: true, externalBookingId: true, unit: { select: { name: true, type: true } } },
      })
    : [];
  const links: Record<string, MasterDataLink> = {};
  for (const s of sessions) {
    links[s.externalBookingId!] = {
      sessionId: s.id,
      status: s.status,
      cancelled: !!s.cancelledAt,
      unit: unitDisplayName(s.unit.type, s.unit.name),
    };
  }

  return {
    guests,
    arrivals,
    links,
    units: units.map((u) => ({
      id: u.id, name: u.name, type: u.type, externalId: u.externalId, resourceType: u.resourceType?.name ?? null,
    })),
  };
}

/** "Hent ankomster nu" — the week's arrivals right away (the sync also does it every run). */
export async function refreshDanplannerArrivals(): Promise<{ ok: boolean; message: string }> {
  await requireAuth();
  const provider = await configuredBookingProvider();
  if (!provider?.getArrivals) return { ok: false, message: "Intet bookingsystem med ankomstliste er sat op" };
  const snap = await refreshArrivalsSnapshot(provider);
  if (!snap) {
    const saved = await readFeedSnapshot<ArrivalEntry>(ARRIVALS_SNAPSHOT_KEY);
    return { ok: false, message: `Ankomster kunne ikke hentes${saved?.error ? `: ${saved.error}` : ""}` };
  }
  return { ok: true, message: `Hentet ${snap.rows.length} ankomster` };
}
