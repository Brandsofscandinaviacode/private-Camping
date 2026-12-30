// The service export (Økonomi → Eksport → Køb på services): one line per money
// event on laundry, showers and service credit, for bookkeeping and for
// reconciling with the till and QuickPay. Server-only; the action checks auth.
//
// Each amount comes from the one place that records it, so nothing counts twice:
//   desk money and desk refunds → the payments ledger (kind SERVICE)
//   online card                 → service_card_payments (older ones: the use)
//   balance / the stay's bill   → the use itself, and its cancellation

import { prisma } from "./prisma";
import { fmtDate, siteDayKey, SITE_TIME_ZONE } from "./format";
import { PAY_METHOD_LABELS, serviceChannel, type ServiceChannel } from "./service-billing";
import { unitDisplayName } from "./utils";

/** Danish standard rate; prices to guests include it. */
const VAT_RATE = 0.25;
/** A desk refund and the cancellation it belongs to are saved together. */
const SAME_ACTION_MS = 5_000;

export interface ServiceExportRow {
  at: Date;
  type: "Køb" | "Ekstra tid" | "Refusion";
  service: string;
  device: string;
  detail: string;
  /** DKK, negative for a refund. */
  amount: number;
  creditUsed: number;
  method: string;
  /** Money that came in (or went out) with this line: desk and online card. */
  received: number;
  status: string;
  quickpayId: string;
  orderId: string;
  reference: string;
  stayId: number | null;
  guest: string;
  unit: string;
  handledBy: string;
  note: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

const stayInclude = {
  session: { select: { id: true, guestName: true, unit: { select: { name: true, type: true } } } },
} as const;

/** Old starts saved as paid although nothing was collected — no sale, so no VAT. */
const NO_PAYMENT = "Ingen betaling registreret";

const METHOD_BY_CHANNEL: Partial<Record<ServiceChannel, string>> = {
  CARD: PAY_METHOD_LABELS.QUICKPAY,
  BALANCE: "Opholdets saldo",
  ACCOUNT: "Opholdets regning",
  INVOICED: "Opholdets regning",
  CREDIT: PAY_METHOD_LABELS.CREDIT,
  FREE: PAY_METHOD_LABELS.FREE,
  UNVERIFIED: NO_PAYMENT,
  UNPAID: "Ikke betalt",
};

const STATUS_BY_CHANNEL: Partial<Record<ServiceChannel, string>> = {
  BALANCE: "Trukket fra saldo",
  ACCOUNT: "På regning",
  INVOICED: "Faktureret",
  FREE: "Gratis",
  UNVERIFIED: NO_PAYMENT,
  UNPAID: "Ikke betalt",
};

/** Every line whose own time falls in [from, to), oldest first. */
export async function buildServiceExport(from: Date, to: Date): Promise<ServiceExportRow[]> {
  const inRange = { gte: from, lt: to };
  const [ledger, cardsInRange] = await Promise.all([
    prisma.payment.findMany({ where: { kind: "SERVICE", createdAt: inRange } }),
    prisma.serviceCardPayment.findMany({ where: { createdAt: inRange } }),
  ]);
  // Uses that a line in the period belongs to, even if the use itself started
  // outside it (a refund the month after, a payment just past midnight).
  const deskIds = ledger.flatMap((p) => [p.id, ...(p.reversesId ? [p.reversesId] : [])]);
  const cardIds = (kind: string) => cardsInRange.filter((c) => c.serviceKind === kind).map((c) => c.serviceId);
  const whereFor = (kind: string) => ({
    status: { not: "PENDING" },
    OR: [{ startedAt: inRange }, { cancelledAt: inRange }, { deskPaymentId: { in: deskIds } }, { id: { in: cardIds(kind) } }],
  });
  const [laundry, showers, creditSales] = await Promise.all([
    prisma.laundrySess.findMany({ where: whereFor("LAUNDRY"), include: { machine: { select: { name: true, kind: true } }, ...stayInclude } }),
    prisma.showerSess.findMany({ where: whereFor("SHOWER"), include: { shower: { select: { name: true } }, ...stayInclude } }),
    prisma.serviceCreditEntry.findMany({ where: { reason: "SALE", paymentId: { in: deskIds } } }),
  ]);
  const uses = [
    ...laundry.map((l) => {
      const metered = l.billingMode === "METERED";
      return {
        ...l,
        kind: "LAUNDRY",
        ref: `vask-${l.id}`,
        service: l.machine.kind === "DRYER" ? "Tørretumbler" : "Vaskemaskine",
        device: l.machine.name,
        metered,
        detail: metered
          ? `Målt, ${Math.round(l.billedMinutes)} min`
          : [l.programName, l.durationMinutes ? `${l.durationMinutes} min` : null].filter(Boolean).join(", "),
        // A metered wash cancelled while running held its reservation from the
        // balance; the final price was never set.
        price: metered && l.cancelledAt ? Math.max(l.pricePaid, l.refundMethod === "BALANCE" ? l.refundAmount ?? 0 : 0) : l.pricePaid,
      };
    }),
    ...showers.map((s) => ({
      ...s,
      kind: "SHOWER",
      ref: `bad-${s.id}`,
      service: "Bad",
      device: s.shower.name,
      metered: false,
      detail: s.minutesPaid ? `${s.minutesPaid} min` : "",
      price: s.pricePaid,
    })),
  ];
  type Use = (typeof uses)[number];

  // All card payments of those uses, so what the use says it cost can be
  // compared with what is recorded — also when one lies outside the period.
  const cards = await prisma.serviceCardPayment.findMany({
    where: {
      OR: [
        { createdAt: inRange },
        { serviceKind: "LAUNDRY", serviceId: { in: laundry.map((l) => l.id) } },
        { serviceKind: "SHOWER", serviceId: { in: showers.map((s) => s.id) } },
      ],
    },
    orderBy: { createdAt: "asc" },
  });
  const saleStays = new Map(
    (await prisma.session.findMany({
      where: { id: { in: creditSales.map((c) => c.sessionId) } },
      select: stayInclude.session.select,
    })).map((s) => [s.id, s]),
  );

  const stayOf = (s: Use["session"]) => ({
    stayId: s?.id ?? null,
    guest: s?.guestName ?? "",
    unit: s ? unitDisplayName(s.unit.type, s.unit.name) : "",
  });
  const fieldsOf = (u: Use) => ({
    service: u.service,
    device: u.device,
    detail: u.detail,
    reference: u.ref,
    ...stayOf(u.session),
    handledBy: u.startedBy ?? "",
  });
  const none = { quickpayId: "", orderId: "", creditUsed: 0 };
  const cancelText = (u: Use) =>
    u.cancelledAt ? `Annulleret ${fmtDate(u.cancelledAt)}${u.cancelReason ? `: ${u.cancelReason}` : ""}` : "";
  const joinNotes = (...n: Array<string | null | undefined>) => n.filter(Boolean).join(" · ");

  const rows: ServiceExportRow[] = [];
  const deskPaidUses = new Map(uses.filter((u) => u.deskPaymentId != null).map((u) => [u.deskPaymentId!, u]));
  const salesByPayment = new Map(creditSales.map((c) => [c.paymentId!, c]));

  // ── Desk money: the payments ledger ──
  for (const p of ledger) {
    const refund = p.amount < 0;
    const base = {
      at: p.createdAt,
      type: refund ? "Refusion" as const : "Køb" as const,
      amount: p.amount,
      received: p.amount,
      method: PAY_METHOD_LABELS[p.method] ?? p.method,
      ...none,
    };
    const sale = salesByPayment.get(p.id);
    // A refund of a card or balance use has no desk payment to point at, but
    // is saved in the same moment as the cancellation.
    const use = deskPaidUses.get(refund ? p.reversesId ?? -1 : p.id)
      ?? (refund
        ? uses.find((u) => u.cancelledAt && u.refundMethod === p.method && Math.abs((u.refundAmount ?? 0) + p.amount) < 0.005
          && Math.abs(u.cancelledAt.getTime() - p.createdAt.getTime()) < SAME_ACTION_MS)
        : undefined);
    if (use) {
      rows.push({
        ...base,
        ...fieldsOf(use),
        creditUsed: refund ? -use.creditUsed : use.creditUsed,
        status: refund ? "Refunderet" : use.cancelledAt ? "Betalt, senere annulleret" : "Betalt",
        reference: `${use.ref} / betaling-${p.id}`,
        handledBy: p.createdBy ?? "",
        note: refund ? use.cancelReason ?? p.note ?? "" : joinNotes(use.note, cancelText(use)),
      });
    } else {
      rows.push({
        ...base,
        service: sale ? "Servicekredit" : "Vask/bad",
        device: "",
        detail: sale ? "Kredit til vask og bad" : "",
        status: refund ? "Refunderet" : "Betalt",
        reference: `betaling-${p.id}`,
        ...stayOf(sale ? saleStays.get(sale.sessionId) ?? null : null),
        handledBy: p.createdBy ?? "",
        note: p.note ?? "",
      });
    }
  }

  // ── Online card: one line per QuickPay payment ──
  const cardMethod = PAY_METHOD_LABELS.QUICKPAY;
  const cardsByUse = new Map<string, typeof cards>();
  for (const c of cards) {
    const key = `${c.serviceKind}:${c.serviceId}`;
    cardsByUse.set(key, [...(cardsByUse.get(key) ?? []), c]);
  }
  const usesByKey = new Map(uses.map((u) => [`${u.kind}:${u.id}`, u]));
  /** Card money that didn't go back the way it came has to be checked in QuickPay. */
  const cardStatus = (u: Use | undefined) =>
    !u?.cancelledAt ? "Betalt"
      : u.refundMethod === "NONE" && u.price > 0 ? "Annulleret — tjek om beløbet er refunderet i QuickPay"
        : "Betalt, senere annulleret";
  for (const [key, list] of cardsByUse) {
    const u = usesByKey.get(key);
    const running = !!u?.metered && u.status === "ACTIVE";
    list.forEach((c, i) => {
      const amount = round2(c.amount ?? (u && !running ? u.price : 0));
      rows.push({
        at: c.createdAt,
        type: c.extension ? "Ekstra tid" : "Køb",
        ...(u
          ? fieldsOf(u)
          : { service: c.serviceKind === "LAUNDRY" ? "Vask" : "Bad", device: c.label, detail: "", reference: `${c.serviceKind === "LAUNDRY" ? "vask" : "bad"}-${c.serviceId}`, ...stayOf(null), handledBy: "" }),
        amount,
        received: amount,
        creditUsed: i === 0 && u && !c.undelivered ? u.creditUsed : 0,
        method: cardMethod,
        status: c.undelivered ? "Betalt, men ikke leveret — refundér i QuickPay" : running ? "Kører — beløbet er ikke endeligt" : cardStatus(u),
        quickpayId: c.quickpayId,
        orderId: c.orderId ?? "",
        note: u && !c.undelivered ? joinNotes(u.note, cancelText(u)) : "",
      });
    });
  }

  // ── Everything the use itself is the record of ──
  for (const u of uses) {
    // Left on the card page, or stopped before it cost anything.
    if (u.status === "CANCELLED" && !u.cancelledAt && (u.paymentStatus === "UNPAID" || u.price <= 0)) continue;
    const channel = serviceChannel(u);
    const running = u.metered && u.status === "ACTIVE";
    const recorded = cardsByUse.get(`${u.kind}:${u.id}`) ?? [];
    let amount = round2(running ? 0 : u.price);
    if (channel === "DESK") {
      if (u.deskPaymentId != null) continue; // in the ledger above
    } else if (channel === "CARD" && recorded.length > 0) {
      // Paid partly before each card payment was kept: the rest is still money.
      if (running || recorded.some((c) => c.amount === null)) continue;
      amount = round2(amount - recorded.filter((c) => !c.undelivered).reduce((s, c) => s + (c.amount ?? 0), 0));
      if (amount <= 0) continue;
    }
    const isMoney = channel === "CARD" || channel === "DESK";
    rows.push({
      at: u.startedAt,
      type: "Køb",
      ...fieldsOf(u),
      amount,
      received: isMoney ? amount : 0,
      creditUsed: recorded.length > 0 ? 0 : u.creditUsed,
      method: channel === "DESK" ? PAY_METHOD_LABELS[u.paymentMethod!] : METHOD_BY_CHANNEL[channel] ?? channel,
      status: running ? "Kører — beløbet er ikke endeligt"
        : channel === "CARD" ? cardStatus(u)
          : `${STATUS_BY_CHANNEL[channel] ?? "Betalt"}${u.cancelledAt ? ", senere annulleret" : ""}`,
      quickpayId: channel === "CARD" && recorded.length === 0 ? u.paymentId ?? "" : "",
      orderId: "",
      note: joinNotes(u.note, cancelText(u)),
    });
  }

  // ── Refunds that aren't desk money: back on the balance, off the bill, credit ──
  for (const u of uses) {
    if (!u.cancelledAt) continue;
    const internal = u.refundMethod === "BALANCE" || u.refundMethod === "ACCOUNT";
    const amount = internal ? round2(u.refundAmount ?? 0) : 0;
    const deskRefund = !internal && (u.refundAmount ?? 0) > 0; // its ledger line carries the credit
    const credit = deskRefund ? 0 : u.creditUsed;
    if (amount <= 0 && credit <= 0) continue;
    rows.push({
      at: u.cancelledAt,
      type: "Refusion",
      ...fieldsOf(u),
      amount: amount > 0 ? -amount : 0,
      received: 0,
      creditUsed: credit > 0 ? -credit : 0,
      method: u.refundMethod === "BALANCE" ? "Opholdets saldo" : u.refundMethod === "ACCOUNT" ? "Opholdets regning" : PAY_METHOD_LABELS.CREDIT,
      status: "Tilbageført",
      quickpayId: "",
      orderId: "",
      handledBy: u.cancelledBy ?? "",
      note: u.cancelReason ?? "",
    });
  }

  return rows
    .filter((r) => r.at >= from && r.at < to)
    .sort((a, b) => a.at.getTime() - b.at.getTime() || a.reference.localeCompare(b.reference));
}

export interface ServiceExportSummary {
  count: number;
  /** Net money received: desk and online card, after refunds. */
  received: number;
  methods: Array<{ method: string; count: number; amount: number; received: boolean }>;
}

export function summarizeServiceExport(rows: ServiceExportRow[]): ServiceExportSummary {
  const by = new Map<string, { count: number; amount: number; received: boolean }>();
  for (const r of rows) {
    const m = by.get(r.method) ?? { count: 0, amount: 0, received: false };
    by.set(r.method, { count: m.count + 1, amount: round2(m.amount + r.amount), received: m.received || r.received !== 0 });
  }
  return {
    count: rows.length,
    received: round2(rows.reduce((s, r) => s + r.received, 0)),
    methods: [...by].map(([method, m]) => ({ method, ...m })).sort((a, b) => Number(b.received) - Number(a.received) || b.amount - a.amount),
  };
}

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: SITE_TIME_ZONE, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

/** Semicolons and decimal commas, so Danish Excel reads the amounts as numbers. */
export function serviceExportCsv(rows: ServiceExportRow[]): string {
  const money = (n: number) => (Math.abs(n) < 0.005 ? 0 : n).toFixed(2).replace(".", ",");
  const text = (v: string | number | null) => {
    let s = String(v ?? "").replace(/\s*[\r\n]+\s*/g, " ");
    // Guests choose their own names: never let a cell start a formula.
    if (/^[=+\-@\t]/.test(s)) s = `'${s}`;
    return /[;"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = [
    "Dato", "Klokkeslæt", "Type", "Service", "Maskine/bad", "Program/tid",
    "Beløb inkl. moms (DKK)", "Heraf moms ved 25 % (DKK)", "Betalt med servicekredit (DKK)",
    "Betalingsform", "Modtaget/udbetalt (DKK)", "Status", "QuickPay-ID", "QuickPay-ordrenr.",
    "Reference", "Ophold-ID", "Gæst", "Plads", "Ekspederet af", "Bemærkning",
  ];
  const lines = rows.map((r) => [
    siteDayKey(r.at)!.split("-").reverse().join("-"),
    clock.format(r.at),
    r.type,
    r.service,
    text(r.device),
    text(r.detail),
    money(r.amount),
    money(r.method === NO_PAYMENT ? 0 : r.amount * VAT_RATE / (1 + VAT_RATE)),
    money(r.creditUsed),
    text(r.method),
    money(r.received),
    text(r.status),
    text(r.quickpayId),
    text(r.orderId),
    text(r.reference),
    text(r.stayId),
    text(r.guest),
    text(r.unit),
    text(r.handledBy),
    text(r.note),
  ].join(";"));
  return [header.join(";"), ...lines].join("\r\n");
}
