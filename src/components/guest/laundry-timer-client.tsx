"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, MapPin, Tent, WashingMachine, Wind, XCircle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { completeExpiredLaundry, getLaundryRunStatus } from "@/lib/actions";
import { fmtTime } from "@/lib/format";
import { type Locale, detectLocale, getTranslations } from "@/lib/guest-translations";
import { LanguagePicker } from "./language-picker";

type RunStatus = NonNullable<Awaited<ReturnType<typeof getLaundryRunStatus>>>;

// Guests on the campsite WiFi share one IP and its rate limit, so poll fast
// only while the payment is about to land; the countdown itself runs locally.
const POLL_FAST_MS = 3_000;
const POLL_SLOW_MS = 15_000;
const FAST_WINDOW_MS = 2 * 60_000;

const labels = {
  da: {
    running: "Maskinen kører", doneAt: "Færdig ca. kl.", program: "Program",
    keepOpen: "Du kan lukke siden — maskinen kører videre. Gem linket, hvis du vil se tiden igen.",
    notStarted: "Starter maskinen ikke? Kontakt receptionen.",
    done: "Færdig!", doneInfo: "Tiden er gået, og du kan tømme maskinen. Tak!",
    cancelled: "Vasken er annulleret", cancelledInfo: "Er der trukket penge, så kontakt receptionen.",
  },
  en: {
    running: "The machine is running", doneAt: "Done at about", program: "Program",
    keepOpen: "You can close this page — the machine keeps running. Save the link to check the time again.",
    notStarted: "Machine not starting? Contact reception.",
    done: "Done!", doneInfo: "Your time is up and you can empty the machine. Thank you!",
    cancelled: "This use has been cancelled", cancelledInfo: "If you were charged, please contact reception.",
  },
  de: {
    running: "Die Maschine läuft", doneAt: "Fertig gegen", program: "Programm",
    keepOpen: "Sie können die Seite schließen — die Maschine läuft weiter. Speichern Sie den Link, um die Zeit erneut zu sehen.",
    notStarted: "Startet die Maschine nicht? Bitte wenden Sie sich an die Rezeption.",
    done: "Fertig!", doneInfo: "Die Zeit ist abgelaufen, Sie können die Maschine leeren. Danke!",
    cancelled: "Der Vorgang wurde storniert", cancelledInfo: "Falls Ihnen etwas berechnet wurde, wenden Sie sich bitte an die Rezeption.",
  },
} as const;

/** 4805 → "1:20:05", 65 → "01:05". */
function fmtClock(sec: number): string {
  const h = Math.floor(sec / 3600);
  const mm = String(Math.floor((sec % 3600) / 60)).padStart(2, "0");
  const ss = String(sec % 60).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function LaundryTimerClient({ accessToken, initial }: { accessToken: string; initial: RunStatus }) {
  const [locale, setLocale] = useState<Locale>(detectLocale);
  const tx = getTranslations(locale);
  const l = labels[locale];
  const [status, setStatus] = useState(initial);
  const [secondsLeft, setSecondsLeft] = useState(initial.secondsLeft);
  // From the server's "seconds left", not its end time, so a phone with a
  // wrong clock still counts right.
  const deadline = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    try {
      const fresh = await getLaundryRunStatus(accessToken);
      if (!fresh) return;
      deadline.current = Date.now() + fresh.secondsLeft * 1000;
      setStatus(fresh);
      setSecondsLeft(fresh.secondsLeft);
    } catch { /* offline for a moment — the next poll catches up */ }
  }, [accessToken]);

  // A late payment can still start an expired one, so only "completed" is final.
  const final = status.state === "COMPLETED";
  const running = status.state === "ACTIVE";
  useEffect(() => {
    if (final) return;
    // A cancelled or never-paid page left open must not poll fast forever.
    const fastUntil = running ? 0 : Date.now() + FAST_WINDOW_MS;
    let stopped = false;
    let poll: ReturnType<typeof setTimeout>;
    const schedule = () => {
      poll = setTimeout(async () => {
        await refresh();
        if (!stopped) schedule();
      }, Date.now() < fastUntil ? POLL_FAST_MS : POLL_SLOW_MS);
    };
    schedule();
    // Phones freeze timers in the background: correct the time on return.
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { stopped = true; clearTimeout(poll); document.removeEventListener("visibilitychange", onVisible); };
  }, [refresh, final, running]);

  useEffect(() => {
    if (!running) return;
    deadline.current ??= Date.now() + initial.secondsLeft * 1000;
    const tick = setInterval(() => {
      setSecondsLeft(Math.max(0, Math.ceil((deadline.current! - Date.now()) / 1000)));
    }, 1000);
    return () => clearInterval(tick);
  }, [running, initial.secondsLeft]);

  // Time's up: switch the machine off now instead of at the next sweep.
  const timeUp = running && secondsLeft <= 0;
  useEffect(() => {
    if (timeUp) completeExpiredLaundry(status.id).then(refresh).catch(() => {});
  }, [timeUp, status.id, refresh]);

  const Icon = status.machineKind === "DRYER" ? Wind : WashingMachine;
  const total = status.durationMinutes * 60;
  const progress = total > 0 ? Math.min(100, Math.max(0, (1 - secondsLeft / total) * 100)) : 0;

  return (
    <div className="min-h-screen bg-background">
      <div className="bg-gradient-to-br from-primary/15 via-primary/5 to-background px-4 pt-6 pb-10 text-center">
        <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-primary to-primary/80 flex items-center justify-center mx-auto mb-3 shadow-lg shadow-primary/20">
          <Icon className="h-6 w-6 text-white" />
        </div>
        <p className="text-xs uppercase tracking-wide text-muted-foreground">
          {status.machineKind === "DRYER" ? tx.dryer : tx.washer}
        </p>
        <h1 className="text-xl font-bold mt-0.5">{status.machineName}</h1>
        {status.machineLocation && (
          <p className="text-muted-foreground text-sm mt-1 flex items-center justify-center gap-1">
            <MapPin className="h-3.5 w-3.5" />
            {status.machineLocation}
          </p>
        )}
        <LanguagePicker locale={locale} onChange={setLocale} />
      </div>

      <div className="max-w-md mx-auto px-4 py-4 -mt-4">
        <Card>
          <CardContent className="p-6 text-center">
            {status.state === "PENDING" ? (
              <>
                <Loader2 className="h-10 w-10 mx-auto mb-3 text-primary animate-spin" />
                <h2 className="text-lg font-bold">{tx.waitingForPayment}</h2>
                <p className="text-sm text-muted-foreground mt-2">{tx.pageUpdatesAuto}</p>
              </>
            ) : status.state === "CANCELLED" ? (
              <>
                <XCircle className="h-10 w-10 mx-auto mb-3 text-red-500" />
                <h2 className="text-lg font-bold">{l.cancelled}</h2>
                <p className="text-sm text-muted-foreground mt-2">{l.cancelledInfo}</p>
              </>
            ) : final || timeUp ? (
              <>
                <CheckCircle2 className="h-10 w-10 mx-auto mb-3 text-green-600" />
                <h2 className="text-lg font-bold">{l.done}</h2>
                <p className="text-sm text-muted-foreground mt-2">{l.doneInfo}</p>
              </>
            ) : (
              <>
                <p className="inline-flex items-center gap-2 text-xs px-2.5 py-1 rounded-full bg-green-50 text-green-700 font-medium">
                  <span className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
                  {l.running}
                </p>
                <p className="text-xs text-muted-foreground uppercase tracking-wide mt-5">{tx.timeLeft}</p>
                <p className="text-6xl font-bold tabular-nums tracking-tight mt-1" role="timer">
                  {fmtClock(secondsLeft)}
                </p>
                <div className="h-2 rounded-full bg-muted mt-5 overflow-hidden" aria-hidden="true">
                  <div className="h-full bg-primary transition-[width] duration-1000 ease-linear" style={{ width: `${progress}%` }} />
                </div>
                <p className="text-sm font-medium mt-3">{l.doneAt} {fmtTime(status.endsAt)}</p>
              </>
            )}

            {status.state !== "CANCELLED" && (
              <dl className="mt-5 pt-4 border-t border-border text-sm space-y-2">
                {status.programName && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">{l.program}</dt>
                    <dd className="font-medium text-right">{status.programName}</dd>
                  </div>
                )}
                {status.state !== "PENDING" && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">{tx.paidLabel}</dt>
                    <dd className="font-medium">{status.pricePaid.toFixed(2)} DKK</dd>
                  </div>
                )}
              </dl>
            )}
          </CardContent>
        </Card>

        {running && !timeUp && (
          <div className="text-xs text-center text-muted-foreground mt-4 space-y-1.5 px-2">
            <p>{l.keepOpen}</p>
            <p>{l.notStarted}</p>
          </div>
        )}

        <p className="text-[10px] text-center text-muted-foreground/40 pt-6 pb-6 flex items-center justify-center gap-1">
          <Tent className="h-3 w-3" />
          CampSense
        </p>
      </div>
    </div>
  );
}
