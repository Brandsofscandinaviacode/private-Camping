import { NextResponse } from "next/server";
import { isValidKioskKey, KIOSK_COOKIE, KIOSK_COOKIE_MAX_AGE } from "@/lib/kiosk/auth";
import { requestOrigin } from "@/lib/mcp/oauth";

// GET /kiosk/pair?key=… — opened once on the reception tablet. Stores the key
// in a long-lived cookie and continues to the self check-in screen.
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const key = new URL(req.url).searchParams.get("key");
  const origin = requestOrigin(req);
  if (!(await isValidKioskKey(key))) {
    return NextResponse.redirect(`${origin}/kiosk?pair=invalid`);
  }
  const res = NextResponse.redirect(`${origin}/kiosk`);
  res.cookies.set(KIOSK_COOKIE, key!, {
    httpOnly: true,
    secure: process.env.FORCE_HTTPS === "true",
    sameSite: "lax",
    path: "/",
    maxAge: KIOSK_COOKIE_MAX_AGE,
  });
  return res;
}
