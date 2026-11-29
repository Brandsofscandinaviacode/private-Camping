import type { Metadata, Viewport } from "next";
import { currentKioskKey } from "@/lib/kiosk/auth";
import { readGlobalSettings } from "@/lib/settings";
import { KioskApp } from "@/components/kiosk/kiosk-app";

// Self check-in on the reception tablet. Only the paired tablet gets the app;
// any other browser sees how to pair (or that self check-in is off).
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Selvbetjening · CampSense" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false };

export default async function KioskPage({
  searchParams,
}: {
  searchParams: Promise<{ pair?: string }>;
}) {
  const { pair } = await searchParams;
  const [key, settings] = await Promise.all([currentKioskKey(), readGlobalSettings()]);
  const campName = settings.camp_name?.trim() || "CampSense";

  if (!key) {
    return (
      <main className="min-h-dvh flex items-center justify-center bg-muted/30 p-8">
        <div className="max-w-lg text-center space-y-4">
          <h1 className="text-3xl font-bold">{campName}</h1>
          <p className="text-lg">
            {pair === "invalid"
              ? "Tablet-linket er ugyldigt eller erstattet af et nyt."
              : "Denne skærm er ikke tilknyttet selvbetjening."}
          </p>
          <p className="text-muted-foreground">
            Opret et tablet-link under Indstillinger → Booking → Selvbetjening, og åbn det på tabletten.
          </p>
          <p className="text-muted-foreground text-sm">Please ask at the reception · Bitte wenden Sie sich an die Rezeption</p>
        </div>
      </main>
    );
  }

  return <KioskApp campName={campName} />;
}
