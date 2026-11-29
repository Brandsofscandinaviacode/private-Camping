// Self check-in tablet ("kiosk") authorisation. The tablet is paired once by
// opening a secret link from Indstillinger → Booking; that sets a long-lived
// cookie. Every kiosk request checks the cookie against the stored hash, so
// guests' booking lookups only work on the paired tablet — not for anyone on
// the internet. Rotating the link unpairs the old tablet.
// Server-only module (not a server action).

import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { prisma } from "../prisma";

export const KIOSK_COOKIE = "campsense-kiosk";
export const KIOSK_COOKIE_MAX_AGE = 400 * 24 * 3600; // browsers cap at ~400 days
const KEY_HASH = "kiosk_key_hash";
const ENABLED = "kiosk_enabled";

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

export function newKioskKey(): string {
  return randomBytes(24).toString("base64url");
}

export async function storeKioskKey(key: string): Promise<void> {
  const rows = [
    { key: KEY_HASH, value: sha256(key) },
    { key: "kiosk_paired_at", value: new Date().toISOString() },
    { key: ENABLED, value: "true" },
  ];
  for (const r of rows) {
    await prisma.globalSetting.upsert({ where: { key: r.key }, update: { value: r.value }, create: r });
  }
}

/** True when `key` is the current pairing key and self check-in is switched on. */
export async function isValidKioskKey(key: string | null | undefined): Promise<boolean> {
  if (!key) return false;
  const [hash, enabled] = await Promise.all([
    prisma.globalSetting.findUnique({ where: { key: KEY_HASH } }),
    prisma.globalSetting.findUnique({ where: { key: ENABLED } }),
  ]);
  if (enabled?.value !== "true" || !hash?.value) return false;
  const a = Buffer.from(sha256(key), "hex");
  const b = Buffer.from(hash.value, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The paired tablet's key from its cookie, or null when this browser isn't the kiosk. */
export async function currentKioskKey(): Promise<string | null> {
  const key = (await cookies()).get(KIOSK_COOKIE)?.value ?? null;
  return (await isValidKioskKey(key)) ? key : null;
}

export async function disableKiosk(): Promise<void> {
  await prisma.globalSetting.deleteMany({ where: { key: { in: [KEY_HASH, "kiosk_paired_at"] } } });
  await prisma.globalSetting.upsert({ where: { key: ENABLED }, update: { value: "false" }, create: { key: ENABLED, value: "false" } });
}
