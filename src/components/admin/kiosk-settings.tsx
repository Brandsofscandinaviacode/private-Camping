"use client";

import { useEffect, useState, useTransition } from "react";
import { Copy, ExternalLink, Loader2, TabletSmartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { fmtDateTime } from "@/lib/format";
import {
  createKioskPairing,
  getKioskAdminState,
  setKioskDanplannerCheckIn,
  turnOffKiosk,
  type KioskAdminState,
} from "@/lib/kiosk/admin-actions";

// Indstillinger → Booking → Selvbetjening: pair the reception tablet and
// choose whether self check-in also checks the guest in on Danplanner.

export function KioskSettings() {
  const [state, setState] = useState<KioskAdminState | null>(null);
  const [pairing, setPairing] = useState<{ url: string; qr: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const load = () => startTransition(async () => setState(await getKioskAdminState()));
  useEffect(load, []);

  const pair = () => {
    if (state?.pairedAt && !confirm("Et nyt tablet-link afbryder den tablet, der er tilknyttet nu. Fortsæt?")) return;
    startTransition(async () => {
      const res = await createKioskPairing();
      setPairing({ url: res.url, qr: res.qr });
      setState(await getKioskAdminState());
    });
  };

  const off = () => {
    if (!confirm("Slå selvbetjening fra? Tabletten viser så kun en besked om at henvende sig i receptionen.")) return;
    startTransition(async () => {
      await turnOffKiosk();
      setPairing(null);
      setState(await getKioskAdminState());
      toast.success("Selvbetjening er slået fra");
    });
  };

  const toggleDanplanner = (on: boolean) => startTransition(async () => {
    await setKioskDanplannerCheckIn(on);
    setState(await getKioskAdminState());
  });

  return (
    <div className="rounded-xl border border-border/60 bg-card shadow-sm">
      <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold flex items-center gap-2">
            <TabletSmartphone className="h-4 w-4 text-muted-foreground" />
            Selvbetjening (tablet)
          </h2>
          <p className="text-xs text-muted-foreground mt-1">
            Gæsten finder sin booking med telefonnummeret, bekræfter og tjekker selv ind — og får en QR-kode til gæsteportalen.
          </p>
        </div>
        <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${state?.enabled ? "bg-emerald-50 text-emerald-700" : "bg-muted text-muted-foreground"}`}>
          {state ? (state.enabled ? "Aktiv" : "Slået fra") : "…"}
        </span>
      </div>

      <div className="p-5 space-y-4 text-sm">
        {state?.enabled && state.pairedAt && (
          <p className="text-muted-foreground">Tablet tilknyttet {fmtDateTime(state.pairedAt)}.</p>
        )}

        <div className="flex flex-wrap gap-2">
          <Button onClick={pair} disabled={pending}>
            {pending ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <TabletSmartphone className="h-4 w-4 mr-1.5" />}
            {state?.enabled ? "Nyt tablet-link" : "Aktivér og opret tablet-link"}
          </Button>
          {state?.enabled && (
            <Button variant="outline" onClick={off} disabled={pending}>Slå fra</Button>
          )}
        </div>

        {pairing && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-4 flex flex-col sm:flex-row gap-4 items-start">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={pairing.qr} alt="QR-kode til tabletten" className="h-40 w-40 rounded bg-white p-1" />
            <div className="space-y-2 min-w-0">
              <p className="font-medium text-emerald-900">Åbn linket på tabletten én gang</p>
              <p className="text-xs text-emerald-900/80">
                Scan QR-koden med tablettens kamera eller åbn linket i tablettens browser. Linket vises kun nu og virker kun på én tablet ad gangen —
                tilføj derefter siden til hjemmeskærmen.
              </p>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(pairing.url); toast.success("Link kopieret"); }}>
                  <Copy className="h-3.5 w-3.5 mr-1.5" /> Kopiér link
                </Button>
              </div>
            </div>
          </div>
        )}

        {state?.enabled && (
          <>
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-primary"
                checked={state.danplannerCheckIn}
                onChange={(e) => toggleDanplanner(e.target.checked)}
                disabled={pending}
              />
              <span>
                <span className="font-medium">Tjek også ind i Danplanner</span>
                <span className="block text-xs text-muted-foreground">
                  Når gæsten tjekker ind på tabletten, markeres bookingen også som ankommet i Danplanner. Lykkes det ikke, står det i bookingens noter.
                </span>
              </span>
            </label>
            <a href={state.kioskUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary underline">
              Selvbetjeningssiden <ExternalLink className="h-3 w-3" />
            </a>
          </>
        )}
      </div>
    </div>
  );
}
