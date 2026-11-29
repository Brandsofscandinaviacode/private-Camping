"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Delete, Loader2, MapPin } from "lucide-react";
import { KIOSK_COUNTRIES, type CountryOption } from "@/lib/phone";
import { fmtDate } from "@/lib/format";
import {
  kioskCheckIn,
  kioskLookup,
  type KioskCheckInResult,
  type KioskErrorCode,
  type KioskMapPin,
  type KioskMatch,
} from "@/lib/kiosk/actions";

// Self check-in on the reception tablet: country → phone number → confirm
// the booking → checked in, with a QR code to the guest portal. Big touch
// targets, three languages, and it resets itself when a guest walks away.

type Lang = "da" | "en" | "de";
type Step = "start" | "country" | "phone" | "results" | "confirm" | "done" | "error";

const IDLE_RESET_MS = 90_000;
const DONE_RESET_S = 60;

const T = {
  da: {
    welcome: "Velkommen", start: "Tjek ind", startHint: "Find din booking med dit telefonnummer",
    country: "Hvilket land er dit telefonnummer fra?", phone: "Indtast dit telefonnummer", find: "Find min booking",
    back: "Tilbage", searching: "Finder din booking…", choose: "Vælg din booking",
    confirmTitle: "Er det din booking?", yes: "Ja, tjek mig ind", no: "Nej, det er ikke mig",
    unit: "Plads", arrival: "Ankomst", departure: "Afrejse", checking: "Tjekker dig ind…",
    doneTitle: "Velkommen", doneSub: "Du er nu tjekket ind.", already: "Du er allerede tjekket ind.",
    scan: "Scan med din telefon — her finder du dit forbrug, bad, vask og praktisk info.",
    finish: "Færdig", restartIn: "Starter forfra om", seconds: "sek.",
    early: "Din booking starter først", showQr: "Vis min QR-kode",
    notFound: "Vi kunne ikke finde en booking i dag med dette nummer.", tryAgain: "Prøv igen",
    otherCountry: "Prøv evt. at vælge 'Andet land', hvis nummeret har en anden landekode.",
    failed: "Vi kunne ikke tjekke dig ind automatisk.", rate: "For mange forsøg — vent et øjeblik.",
    askReception: "Henvend dig venligst i receptionen.", notPaired: "Skærmen er ikke tilknyttet — kontakt receptionen.",
    invalid: "Tjek telefonnummeret.", map: "Her ligger din plads",
  },
  en: {
    welcome: "Welcome", start: "Check in", startHint: "Find your booking with your phone number",
    country: "Which country is your phone number from?", phone: "Enter your phone number", find: "Find my booking",
    back: "Back", searching: "Finding your booking…", choose: "Choose your booking",
    confirmTitle: "Is this your booking?", yes: "Yes, check me in", no: "No, that's not me",
    unit: "Pitch", arrival: "Arrival", departure: "Departure", checking: "Checking you in…",
    doneTitle: "Welcome", doneSub: "You are now checked in.", already: "You are already checked in.",
    scan: "Scan with your phone — your usage, showers, laundry and practical info.",
    finish: "Done", restartIn: "Restarting in", seconds: "s",
    early: "Your booking starts on", showQr: "Show my QR code",
    notFound: "We couldn't find a booking for today with this number.", tryAgain: "Try again",
    otherCountry: "If your number has another country code, try 'Other country'.",
    failed: "We couldn't check you in automatically.", rate: "Too many attempts — please wait a moment.",
    askReception: "Please ask at the reception.", notPaired: "This screen isn't set up — please ask at the reception.",
    invalid: "Please check the phone number.", map: "Your pitch is here",
  },
  de: {
    welcome: "Willkommen", start: "Einchecken", startHint: "Finden Sie Ihre Buchung mit Ihrer Telefonnummer",
    country: "Aus welchem Land ist Ihre Telefonnummer?", phone: "Geben Sie Ihre Telefonnummer ein", find: "Meine Buchung finden",
    back: "Zurück", searching: "Ihre Buchung wird gesucht…", choose: "Wählen Sie Ihre Buchung",
    confirmTitle: "Ist das Ihre Buchung?", yes: "Ja, einchecken", no: "Nein, das bin ich nicht",
    unit: "Platz", arrival: "Anreise", departure: "Abreise", checking: "Sie werden eingecheckt…",
    doneTitle: "Willkommen", doneSub: "Sie sind jetzt eingecheckt.", already: "Sie sind bereits eingecheckt.",
    scan: "Mit dem Handy scannen — Verbrauch, Duschen, Wäsche und praktische Infos.",
    finish: "Fertig", restartIn: "Neustart in", seconds: "Sek.",
    early: "Ihre Buchung beginnt am", showQr: "Meinen QR-Code zeigen",
    notFound: "Wir konnten für heute keine Buchung mit dieser Nummer finden.", tryAgain: "Erneut versuchen",
    otherCountry: "Hat Ihre Nummer eine andere Ländervorwahl, wählen Sie 'Anderes Land'.",
    failed: "Wir konnten Sie nicht automatisch einchecken.", rate: "Zu viele Versuche — bitte kurz warten.",
    askReception: "Bitte wenden Sie sich an die Rezeption.", notPaired: "Dieser Bildschirm ist nicht eingerichtet — bitte an der Rezeption melden.",
    invalid: "Bitte prüfen Sie die Telefonnummer.", map: "Hier ist Ihr Platz",
  },
} as const;

type Dict = (typeof T)[Lang];

function errorText(t: Dict, code: KioskErrorCode): string {
  switch (code) {
    case "NOT_FOUND": return t.notFound;
    case "RATE": return t.rate;
    case "INVALID": return t.invalid;
    case "NOT_PAIRED": return t.notPaired;
    default: return t.failed;
  }
}

function MapView({ pin, label }: { pin: KioskMapPin; label: string }) {
  return (
    <div className="space-y-2">
      <p className="text-lg font-medium flex items-center gap-2"><MapPin className="h-5 w-5 text-primary" /> {label}</p>
      <div className="relative w-full max-w-xl rounded-xl overflow-hidden border">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={pin.url} alt="" className="w-full h-auto block" />
        <span
          className="absolute -translate-x-1/2 -translate-y-full"
          style={{ left: `${pin.x}%`, top: `${pin.y}%` }}
          aria-hidden="true"
        >
          <MapPin className="h-10 w-10 text-red-600 fill-red-500/30 drop-shadow animate-bounce" />
        </span>
      </div>
    </div>
  );
}

export function KioskApp({ campName }: { campName: string }) {
  const [lang, setLang] = useState<Lang>("da");
  const [step, setStep] = useState<Step>("start");
  const [country, setCountry] = useState<CountryOption | null>(null);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [matches, setMatches] = useState<KioskMatch[]>([]);
  const [chosen, setChosen] = useState<KioskMatch | null>(null);
  const [done, setDone] = useState<Extract<KioskCheckInResult, { ok: true }> | null>(null);
  const [error, setError] = useState<KioskErrorCode | null>(null);
  const [countdown, setCountdown] = useState(DONE_RESET_S);
  const t = T[lang];
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reset = useCallback(() => {
    setStep("start");
    setCountry(null);
    setPhone("");
    setMatches([]);
    setChosen(null);
    setDone(null);
    setError(null);
    setBusy(false);
    setLang("da");
  }, []);

  // Back to the start when a guest walks away mid-way.
  const touch = useCallback(() => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(reset, IDLE_RESET_MS);
  }, [reset]);
  useEffect(() => {
    window.addEventListener("pointerdown", touch);
    touch();
    return () => {
      window.removeEventListener("pointerdown", touch);
      if (idleTimer.current) clearTimeout(idleTimer.current);
    };
  }, [touch]);

  // The done screen counts down and starts over for the next guest.
  useEffect(() => {
    if (step !== "done") return;
    const started = Date.now();
    const id = setInterval(() => {
      const left = DONE_RESET_S - Math.floor((Date.now() - started) / 1000);
      setCountdown(Math.max(0, left));
      if (left <= 0) reset();
    }, 1000);
    return () => clearInterval(id);
  }, [step, reset]);

  const lookup = async () => {
    if (!country) return;
    setBusy(true);
    const fullNumber = country.dial && !phone.startsWith("+") && !phone.startsWith("00") ? `+${country.dial}${phone}` : phone;
    const res = await kioskLookup(country.code, fullNumber);
    setBusy(false);
    if (!res.ok) {
      setError(res.code);
      setStep("error");
      return;
    }
    setMatches(res.matches);
    if (res.matches.length === 1 && res.matches[0].state === "READY") {
      setChosen(res.matches[0]);
      setStep("confirm");
    } else {
      setStep("results");
    }
  };

  const checkIn = async (m: KioskMatch) => {
    if (!country) return;
    setBusy(true);
    const fullNumber = country.dial && !phone.startsWith("+") && !phone.startsWith("00") ? `+${country.dial}${phone}` : phone;
    const res = await kioskCheckIn(m.sessionId, country.code, fullNumber);
    setBusy(false);
    if (!res.ok) {
      setError(res.code);
      setStep("error");
      return;
    }
    setDone(res);
    setCountdown(DONE_RESET_S);
    setStep("done");
  };

  const key = (k: string) => {
    if (k === "⌫") setPhone((p) => p.slice(0, -1));
    else if (k === "+" ) setPhone((p) => (p.length === 0 ? "+" : p));
    else setPhone((p) => (p.length < 16 ? p + k : p));
  };

  const bigBtn = "rounded-2xl text-2xl font-semibold px-8 py-6 transition active:scale-[0.98] disabled:opacity-50";

  return (
    <main className="min-h-dvh flex flex-col bg-gradient-to-b from-muted/40 to-background select-none">
      <header className="flex items-center justify-between px-8 py-5">
        <span className="text-2xl font-bold tracking-tight">{campName}</span>
        <div className="flex gap-2">
          {(["da", "en", "de"] as const).map((l) => (
            <button
              key={l}
              onClick={() => setLang(l)}
              className={`text-3xl rounded-xl px-3 py-1 ${lang === l ? "bg-primary/15 ring-2 ring-primary" : "opacity-60"}`}
              aria-label={l}
            >
              {l === "da" ? "🇩🇰" : l === "en" ? "🇬🇧" : "🇩🇪"}
            </button>
          ))}
        </div>
      </header>

      <section className="flex-1 flex flex-col items-center justify-center px-8 pb-10">
        {step === "start" && (
          <div className="text-center space-y-8">
            <h1 className="text-5xl font-bold">{t.welcome}</h1>
            <p className="text-2xl text-muted-foreground">{t.startHint}</p>
            <button className={`${bigBtn} bg-primary text-primary-foreground text-3xl px-16 py-8`} onClick={() => setStep("country")}>
              {t.start}
            </button>
          </div>
        )}

        {step === "country" && (
          <div className="w-full max-w-4xl space-y-6">
            <h2 className="text-3xl font-semibold text-center">{t.country}</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {KIOSK_COUNTRIES.map((c) => (
                <button
                  key={c.code}
                  className="rounded-2xl border-2 bg-card px-4 py-5 text-left flex items-center gap-3 hover:border-primary active:scale-[0.98]"
                  onClick={() => { setCountry(c); setPhone(""); setStep("phone"); }}
                >
                  <span className="text-4xl">{c.flag}</span>
                  <span>
                    <span className="block text-xl font-medium">{c.name[lang]}</span>
                    {c.dial && <span className="text-muted-foreground">+{c.dial}</span>}
                  </span>
                </button>
              ))}
            </div>
            <div className="text-center">
              <button className="text-xl text-muted-foreground inline-flex items-center gap-2" onClick={() => setStep("start")}>
                <ArrowLeft className="h-5 w-5" /> {t.back}
              </button>
            </div>
          </div>
        )}

        {step === "phone" && country && (
          <div className="w-full max-w-md space-y-5">
            <h2 className="text-3xl font-semibold text-center">{t.phone}</h2>
            <div className="rounded-2xl border-2 bg-card px-5 py-4 text-4xl font-mono tracking-wider flex items-center gap-3 min-h-20">
              <span className="text-3xl">{country.flag}</span>
              {country.dial && !phone.startsWith("+") && <span className="text-muted-foreground">+{country.dial}</span>}
              <span>{phone || <span className="text-muted-foreground/40">…</span>}</span>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "+", "0", "⌫"].map((k) => (
                <button
                  key={k}
                  className="rounded-2xl bg-card border-2 text-4xl font-medium py-5 active:bg-muted active:scale-[0.97] flex items-center justify-center"
                  onClick={() => key(k)}
                  aria-label={k === "⌫" ? "Slet" : k}
                >
                  {k === "⌫" ? <Delete className="h-9 w-9" /> : k}
                </button>
              ))}
            </div>
            <button
              className={`${bigBtn} w-full bg-primary text-primary-foreground flex items-center justify-center gap-3`}
              disabled={busy || phone.replace(/\D/g, "").length < 6}
              onClick={lookup}
            >
              {busy ? <><Loader2 className="h-7 w-7 animate-spin" /> {t.searching}</> : t.find}
            </button>
            <div className="text-center">
              <button className="text-xl text-muted-foreground inline-flex items-center gap-2" onClick={() => setStep("country")} disabled={busy}>
                <ArrowLeft className="h-5 w-5" /> {t.back}
              </button>
            </div>
          </div>
        )}

        {step === "results" && (
          <div className="w-full max-w-2xl space-y-5">
            <h2 className="text-3xl font-semibold text-center">{t.choose}</h2>
            {matches.map((m) => (
              <button
                key={m.sessionId}
                className="w-full rounded-2xl border-2 bg-card p-6 text-left hover:border-primary active:scale-[0.99] disabled:opacity-60"
                disabled={busy || m.state === "EARLY"}
                onClick={() => (m.state === "CHECKED_IN" ? checkIn(m) : (setChosen(m), setStep("confirm")))}
              >
                <p className="text-2xl font-semibold">{m.guestName}</p>
                <p className="text-xl text-muted-foreground">{t.unit}: {m.unitName} · {fmtDate(m.arrival)}{m.departure ? ` → ${fmtDate(m.departure)}` : ""}</p>
                {m.state === "CHECKED_IN" && <p className="text-lg text-emerald-700 mt-1">{t.already} {t.showQr} →</p>}
                {m.state === "EARLY" && <p className="text-lg text-amber-700 mt-1">{t.early} {fmtDate(m.arrival)}</p>}
              </button>
            ))}
            <div className="text-center">
              <button className="text-xl text-muted-foreground inline-flex items-center gap-2" onClick={() => setStep("phone")}>
                <ArrowLeft className="h-5 w-5" /> {t.back}
              </button>
            </div>
          </div>
        )}

        {step === "confirm" && chosen && (
          <div className="w-full max-w-3xl space-y-6">
            <h2 className="text-3xl font-semibold text-center">{t.confirmTitle}</h2>
            <div className="rounded-2xl border-2 bg-card p-8 space-y-3">
              <p className="text-4xl font-bold">{chosen.guestName}</p>
              <p className="text-2xl"><span className="text-muted-foreground">{t.unit}:</span> {chosen.unitName}</p>
              <p className="text-2xl">
                <span className="text-muted-foreground">{t.arrival}:</span> {fmtDate(chosen.arrival)}
                {chosen.departure && <> · <span className="text-muted-foreground">{t.departure}:</span> {fmtDate(chosen.departure)}</>}
              </p>
            </div>
            {chosen.map && <MapView pin={chosen.map} label={t.map} />}
            <div className="grid sm:grid-cols-2 gap-4">
              <button className={`${bigBtn} border-2 bg-card`} onClick={reset} disabled={busy}>{t.no}</button>
              <button
                className={`${bigBtn} bg-primary text-primary-foreground flex items-center justify-center gap-3`}
                onClick={() => checkIn(chosen)}
                disabled={busy}
              >
                {busy ? <><Loader2 className="h-7 w-7 animate-spin" /> {t.checking}</> : <><Check className="h-7 w-7" /> {t.yes}</>}
              </button>
            </div>
          </div>
        )}

        {step === "done" && done && (
          <div className="w-full max-w-4xl grid md:grid-cols-[1fr_auto] gap-8 items-start">
            <div className="space-y-4">
              <div className="h-20 w-20 rounded-full bg-emerald-100 flex items-center justify-center">
                <Check className="h-12 w-12 text-emerald-600" />
              </div>
              <h2 className="text-5xl font-bold">{t.doneTitle}, {done.guestName.split(" ")[0]}!</h2>
              <p className="text-2xl">{done.alreadyCheckedIn ? t.already : t.doneSub}</p>
              <p className="text-2xl"><span className="text-muted-foreground">{t.unit}:</span> <b>{done.unitName}</b></p>
              {done.departure && <p className="text-xl"><span className="text-muted-foreground">{t.departure}:</span> {fmtDate(done.departure)}</p>}
              {done.map && <MapView pin={done.map} label={t.map} />}
            </div>
            <div className="text-center space-y-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={done.qr} alt="QR" className="h-72 w-72 rounded-2xl bg-white p-3 border mx-auto" />
              <p className="text-lg max-w-72">{t.scan}</p>
            </div>
            <div className="md:col-span-2 flex items-center justify-between gap-4">
              <span className="text-muted-foreground text-lg">{t.restartIn} {countdown} {t.seconds}</span>
              <button className={`${bigBtn} bg-primary text-primary-foreground`} onClick={reset}>{t.finish}</button>
            </div>
          </div>
        )}

        {step === "error" && error && (
          <div className="text-center space-y-6 max-w-2xl">
            <p className="text-3xl font-semibold">{errorText(t, error)}</p>
            {error === "NOT_FOUND" && <p className="text-xl text-muted-foreground">{t.otherCountry}</p>}
            <p className="text-xl text-muted-foreground">{t.askReception}</p>
            <div className="flex justify-center gap-4">
              {error !== "NOT_PAIRED" && (
                <button className={`${bigBtn} bg-primary text-primary-foreground`} onClick={() => { setError(null); setStep("phone"); }}>
                  {t.tryAgain}
                </button>
              )}
              <button className={`${bigBtn} border-2 bg-card`} onClick={reset}>{t.finish}</button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
