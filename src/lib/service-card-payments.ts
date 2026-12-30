// QuickPay payments for laundry and showers, one row each — written by the
// callback, read by the service export. Server-only; not a server action
// module, so callers do their own auth (the callback checks its checksum).

import { prisma } from "./prisma";
import { logger } from "./logger";

export async function recordServiceCardPayment(p: {
  quickpayId: string;
  orderId: string | null;
  serviceKind: "LAUNDRY" | "SHOWER";
  serviceId: number;
  label: string;
  /** DKK; null for a reservation (metered wash). */
  amount: number | null;
  extension?: boolean;
}): Promise<void> {
  try {
    await prisma.serviceCardPayment.create({
      data: { ...p, amount: p.amount === null ? null : Math.round(p.amount * 100) / 100, extension: p.extension ?? false },
    });
  } catch (e) {
    // QuickPay repeats its callbacks: the payment is already recorded.
    if ((e as { code?: string })?.code === "P2002") return;
    // Bookkeeping must never keep a guest who paid from getting the service.
    logger.error("quickpay", `Betaling ${p.quickpayId} kunne ikke gemmes til afstemning`, e);
  }
}

/** The guest paid, but got nothing for it — the export asks for a refund. */
export async function markServiceCardUndelivered(quickpayId: string): Promise<void> {
  try {
    await prisma.serviceCardPayment.updateMany({ where: { quickpayId }, data: { undelivered: true } });
  } catch (e) {
    logger.error("quickpay", `Betaling ${quickpayId} kunne ikke markeres som ikke leveret`, e);
  }
}
