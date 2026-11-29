"use server";

// Booking page: "Tjek ind i Danplanner" for a stay that is checked in here
// but still waits on Danplanner's arrivals list. Admin only.

import { revalidatePath } from "next/cache";
import { requireAuth } from "../auth";
import { prisma } from "../prisma";
import { checkInStayOnDanplanner } from "./danplanner-checkin";

export async function checkInOnDanplannerAction(sessionId: number): Promise<{ ok: boolean; message: string }> {
  const auth = await requireAuth();
  if (!Number.isInteger(sessionId)) return { ok: false, message: "Ugyldig forespørgsel" };
  const session = await prisma.session.findUnique({
    where: { id: sessionId },
    select: { status: true, externalBookingId: true, cancelledAt: true },
  });
  if (!session?.externalBookingId?.startsWith("danplanner:")) return { ok: false, message: "Opholdet er ikke en Danplanner-booking" };
  if (session.status !== "ACTIVE" || session.cancelledAt) return { ok: false, message: "Tjek gæsten ind her først" };

  const who = "username" in auth && auth.username ? auth.username : "skranken";
  const r = await checkInStayOnDanplanner(sessionId, `Skranken (${who})`);
  revalidatePath(`/admin/bookings/${sessionId}`);
  revalidatePath("/admin/bookings");
  return r.ok
    ? { ok: true, message: "Tjekket ind i Danplanner" }
    : { ok: false, message: `Ikke tjekket ind i Danplanner: ${r.message}` };
}
