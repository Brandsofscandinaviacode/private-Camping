"use client";

import { useState, useTransition } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { exportServicePurchasesCSV } from "@/lib/service-actions";
import { fmtDate, siteDayKey } from "@/lib/format";

type Summary = Extract<Awaited<ReturnType<typeof exportServicePurchasesCSV>>, { ok: true }> & { from: string; to: string };

const kr = (n: number) => `${n.toLocaleString("da-DK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} DKK`;

/** "2026-12" shifted by whole months → its first and last day. */
function monthRange(month: string, shift = 0): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const day = (d: Date) => d.toISOString().slice(0, 10);
  return { from: day(new Date(Date.UTC(y, m - 1 + shift, 1))), to: day(new Date(Date.UTC(y, m + shift, 0))) };
}

/** Økonomi → Eksport: laundry, shower and service-credit purchases for a period. */
export function ServiceExport({ onDownload }: { onDownload: (csv: string, filename: string) => void }) {
  const today = siteDayKey(new Date())!;
  const [period, setPeriod] = useState(() => monthRange(today.slice(0, 7)));
  const [result, setResult] = useState<Summary | null>(null);
  const [pending, startTransition] = useTransition();

  const presets = [
    { label: "Denne måned", range: monthRange(today.slice(0, 7)) },
    { label: "Sidste måned", range: monthRange(today.slice(0, 7), -1) },
    { label: "I år", range: { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` } },
  ];

  const run = () => startTransition(async () => {
    setResult(null);
    try {
      const r = await exportServicePurchasesCSV(period.from, period.to);
      if (!r.ok) { toast.error(r.message); return; }
      setResult({ ...r, ...period });
      if (r.count > 0) onDownload(r.csv, `services_${period.from}_${period.to}.csv`);
    } catch {
      toast.error("Eksporten fejlede — prøv igen");
    }
  });

  return (
    <div className="mt-5 pt-5 border-t border-border/60">
      <h3 className="text-sm font-medium">Køb på services</h3>
      <p className="text-xs text-muted-foreground mt-0.5">
        Vask, tørring, bad og servicekredit — hvert køb og hver refusion med tidspunkt, beløb, betalingsform og QuickPay-nummer.
      </p>
      <div className="flex flex-wrap items-end gap-3 mt-3">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Fra
          <Input type="date" value={period.from} max={period.to} onChange={(e) => setPeriod((p) => ({ ...p, from: e.target.value }))} className="w-40" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Til og med
          <Input type="date" value={period.to} min={period.from} onChange={(e) => setPeriod((p) => ({ ...p, to: e.target.value }))} className="w-40" />
        </label>
        <div className="flex flex-wrap gap-1">
          {presets.map((p) => (
            <Button key={p.label} type="button" variant="ghost" size="sm" onClick={() => setPeriod(p.range)}>{p.label}</Button>
          ))}
        </div>
        <Button variant="outline" size="sm" disabled={pending || !period.from || !period.to} onClick={run}>
          {pending ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Download className="h-3.5 w-3.5 mr-1.5" />}
          Køb på services (CSV)
        </Button>
      </div>

      {result && (
        <div className="mt-4 rounded-lg border border-border/60 bg-muted/30 p-4 text-sm" role="status">
          {result.count === 0 ? (
            <p className="text-muted-foreground">Ingen køb fra {fmtDate(`${result.from}T12:00:00Z`)} til {fmtDate(`${result.to}T12:00:00Z`)}.</p>
          ) : (
            <>
              <p className="font-medium">
                {fmtDate(`${result.from}T12:00:00Z`)} – {fmtDate(`${result.to}T12:00:00Z`)} · {result.count} {result.count === 1 ? "linje" : "linjer"}
              </p>
              <table className="mt-2 w-full max-w-md">
                <tbody>
                  {result.methods.map((m) => (
                    <tr key={m.method}>
                      <td className="py-0.5">{m.method}</td>
                      <td className="py-0.5 text-right text-muted-foreground tabular-nums">{m.count} stk.</td>
                      <td className="py-0.5 pl-4 text-right tabular-nums">{kr(m.amount)}</td>
                    </tr>
                  ))}
                  <tr className="border-t border-border font-medium">
                    <td className="pt-1.5" colSpan={2}>Modtaget i kasse og QuickPay</td>
                    <td className="pt-1.5 pl-4 text-right tabular-nums">{kr(result.received)}</td>
                  </tr>
                </tbody>
              </table>
            </>
          )}
        </div>
      )}
    </div>
  );
}
