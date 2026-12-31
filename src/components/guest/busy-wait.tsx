import { fmtTime } from "@/lib/format";
import { type Locale } from "@/lib/guest-translations";

const labels = {
  da: { freeIn: "Ledig om", freeAt: "Ca. kl.", machine: "Siden skifter selv, når maskinen er ledig.", shower: "Siden skifter selv, når badet er ledigt." },
  en: { freeIn: "Available in", freeAt: "At about", machine: "This page updates by itself when the machine is available.", shower: "This page updates by itself when the shower is available." },
  de: { freeIn: "Frei in", freeAt: "Gegen", machine: "Die Seite aktualisiert sich, sobald die Maschine frei ist.", shower: "Die Seite aktualisiert sich, sobald die Dusche frei ist." },
} as const;

export function formatDuration(min: number, locale: Locale): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  const hLabel = locale === "de" ? "Std" : locale === "en" ? "h" : "t";
  return m === 0 ? `${h} ${hLabel}` : `${h} ${hLabel} ${m} min`;
}

/** Shown instead of the purchase while someone else is using it. */
export function BusyWait({ locale, what, minutesLeft, freeAt }: {
  locale: Locale;
  what: "machine" | "shower";
  /** 0 when the end isn't known. */
  minutesLeft: number;
  freeAt: string | null;
}) {
  const l = labels[locale];
  return (
    <div className="text-center py-3" role="status">
      {minutesLeft > 0 && (
        <>
          <p className="text-sm text-muted-foreground">{l.freeIn}</p>
          <p className="text-4xl font-bold tabular-nums mt-1">{formatDuration(minutesLeft, locale)}</p>
          <p className="text-sm text-muted-foreground mt-1">{l.freeAt} {fmtTime(freeAt)}</p>
        </>
      )}
      <p className="text-xs text-muted-foreground mt-4">{l[what]}</p>
    </div>
  );
}
