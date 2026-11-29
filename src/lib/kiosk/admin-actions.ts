"use server";

// Indstillinger → Booking → Selvbetjening (tablet). Admin only.

import QRCode from "qrcode";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireAuth } from "../auth";
import { prisma } from "../prisma";
import { logger } from "../logger";
import { originFromHeaders } from "../mcp/oauth";
import { disableKiosk, newKioskKey, storeKioskKey } from "./auth";

export interface KioskAdminState {
  enabled: boolean;
  pairedAt: string | null;
  danplannerCheckIn: boolean;
  kioskUrl: string;
}

async function setting(key: string): Promise<string | null> {
  return (await prisma.globalSetting.findUnique({ where: { key } }))?.value ?? null;
}

export async function getKioskAdminState(): Promise<KioskAdminState> {
  await requireAuth();
  const [enabled, pairedAt, dp] = await Promise.all([
    setting("kiosk_enabled"), setting("kiosk_paired_at"), setting("kiosk_danplanner_checkin"),
  ]);
  return {
    enabled: enabled === "true",
    pairedAt,
    danplannerCheckIn: dp !== "false",
    kioskUrl: `${originFromHeaders(await headers())}/kiosk`,
  };
}

/**
 * New pairing link for the reception tablet (shown once, with a QR code).
 * Creating one unpairs any tablet paired before.
 */
export async function createKioskPairing(): Promise<{ ok: true; url: string; qr: string }> {
  const auth = await requireAuth();
  const key = newKioskKey();
  await storeKioskKey(key);
  const url = `${originFromHeaders(await headers())}/kiosk/pair?key=${encodeURIComponent(key)}`;
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 280 });
  logger.info("kiosk", "Nyt tablet-link oprettet", { by: auth.username });
  revalidatePath("/admin/settings");
  return { ok: true, url, qr };
}

export async function turnOffKiosk(): Promise<{ ok: true }> {
  const auth = await requireAuth();
  await disableKiosk();
  logger.info("kiosk", "Selvbetjening slået fra", { by: auth.username });
  revalidatePath("/admin/settings");
  return { ok: true };
}

export async function setKioskDanplannerCheckIn(on: boolean): Promise<{ ok: true }> {
  await requireAuth();
  if (typeof on !== "boolean") throw new Error("Ugyldig værdi");
  await prisma.globalSetting.upsert({
    where: { key: "kiosk_danplanner_checkin" },
    update: { value: on ? "true" : "false" },
    create: { key: "kiosk_danplanner_checkin", value: on ? "true" : "false" },
  });
  revalidatePath("/admin/settings");
  return { ok: true };
}
