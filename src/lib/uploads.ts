// Where uploaded files (site map etc.) live. They must be on persistent
// storage: in the container, everything outside the data volume is replaced
// on every deploy — which is how the site map silently disappeared.
// Server-only module.

import { dirname, resolve } from "path";

/**
 * DATA_DIR/uploads if set; otherwise next to the SQLite database (the data
 * volume, /app/data in docker-compose); otherwise public/uploads (dev).
 */
export function uploadDir(): string {
  if (process.env.DATA_DIR) return resolve(process.env.DATA_DIR, "uploads");
  const db = process.env.DATABASE_URL ?? "";
  if (db.startsWith("file:/")) return resolve(dirname(db.slice("file:".length)), "uploads");
  return legacyUploadDir();
}

/** Where uploads used to go — still read, so files saved there keep working until replaced. */
export function legacyUploadDir(): string {
  return resolve(/* turbopackIgnore: true */ process.cwd(), "public", "uploads");
}
