"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Database, Loader2, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fmtDate, fmtDateTime } from "@/lib/format";
import {
  getDanplannerMasterData,
  refreshDanplannerArrivals,
  type DanplannerMasterData,
  type MasterDataLink,
} from "@/lib/booking/master-data-actions";
import type { RawBookingRow } from "@/lib/booking/types";

// Indstillinger → Booking: everything Danplanner sent on the last fetch, with
// the CampSense stay each booking is linked to. Rows expand to every raw field.

type Tab = "guests" | "arrivals" | "units";

const STATUS_LABEL: Record<string, string> = { PENDING: "Reserveret", ACTIVE: "Tjekket ind", COMPLETED: "Tjekket ud" };

function LinkBadge({ link }: { link?: MasterDataLink }) {
  if (!link) return <span className="text-xs text-muted-foreground">Ikke i CampSense</span>;
  const label = link.cancelled ? "Annulleret" : STATUS_LABEL[link.status] ?? link.status;
  return (
    <Link href={`/admin/bookings/${link.sessionId}`} className="text-xs text-primary underline underline-offset-2 whitespace-nowrap">
      {label} · {link.unit}
    </Link>
  );
}

function RawDetails({ raw, typed }: { raw?: RawBookingRow; typed: Record<string, unknown> }) {
  return (
    <div className="grid gap-3 md:grid-cols-2 text-xs">
      <div>
        <p className="font-medium mb-1">Felter CampSense bruger</p>
        <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-0.5">
          {Object.entries(typed)
            .filter(([k]) => k !== "raw")
            .map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="font-mono break-all">{v === null || v === undefined || v === "" ? "—" : String(v)}</dd>
              </div>
            ))}
        </dl>
      </div>
      {raw && (
        <div>
          <p className="font-medium mb-1">Alt Danplanner sendte</p>
          <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-0.5">
            {Object.entries(raw.attributes).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted-foreground">data-{k}</dt>
                <dd className="font-mono break-all">{v || "—"}</dd>
              </div>
            ))}
            {raw.cells.map((c, i) => (
              <div key={`c${i}`} className="contents">
                <dt className="text-muted-foreground">kolonne {i + 1}</dt>
                <dd className="break-all">{c || "—"}</dd>
              </div>
            ))}
            {raw.links.map((l, i) => (
              <div key={`l${i}`} className="contents">
                <dt className="text-muted-foreground">link {i + 1}</dt>
                <dd className="font-mono break-all">{l}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}

function matches(q: string, ...values: (string | null | undefined)[]): boolean {
  if (!q) return true;
  const needle = q.toLocaleLowerCase("da");
  return values.some((v) => v && v.toLocaleLowerCase("da").includes(needle));
}

export function DanplannerDataPanel() {
  const [data, setData] = useState<DanplannerMasterData | null>(null);
  const [tab, setTab] = useState<Tab>("guests");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const load = () => startTransition(async () => {
    try {
      setData(await getDanplannerMasterData());
    } catch {
      toast.error("Danplanner-data kunne ikke hentes");
    }
  });
  useEffect(load, []);

  const refreshArrivals = () => startTransition(async () => {
    const res = await refreshDanplannerArrivals();
    if (res.ok) toast.success(res.message);
    else toast.error(res.message);
    setData(await getDanplannerMasterData());
  });

  const guests = useMemo(
    () => (data?.guests?.rows ?? []).filter((b) =>
      matches(q, b.customerName, b.guestNames, b.unitName, b.bookingNumber, b.externalBookingId, b.phone, b.email, b.country)),
    [data, q],
  );
  const arrivals = useMemo(
    () => (data?.arrivals?.rows ?? []).filter((a) =>
      matches(q, a.guestName, a.unitName, a.productName, a.bookingNumber, a.bookingId, a.phone, a.country)),
    [data, q],
  );
  const units = useMemo(
    () => (data?.units ?? []).filter((u) => matches(q, u.name, u.externalId, u.resourceType)),
    [data, q],
  );

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "guests", label: "Gæster (på pladsen / ankommer i dag)", count: data?.guests?.rows.length ?? 0 },
    { id: "arrivals", label: "Ankomster (7 dage)", count: data?.arrivals?.rows.length ?? 0 },
    { id: "units", label: "Enheder", count: data?.units.length ?? 0 },
  ];
  const snapshot = tab === "guests" ? data?.guests : tab === "arrivals" ? data?.arrivals : null;

  return (
    <div className="rounded-xl border border-border/60 bg-card shadow-sm">
      <div className="px-5 py-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold flex items-center gap-2">
            <Database className="h-4 w-4 text-muted-foreground" />
            Danplanner-data
          </h2>
          <p className="text-xs text-muted-foreground mt-1">
            Alt hvad Danplanner sendte ved seneste hentning — klik på en række for at se alle felter.
          </p>
        </div>
        <div className="flex gap-2">
          {tab === "arrivals" && (
            <Button variant="outline" size="sm" onClick={refreshArrivals} disabled={pending}>
              <RefreshCw className={`h-4 w-4 mr-1.5 ${pending ? "animate-spin" : ""}`} /> Hent ankomster nu
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={load} disabled={pending}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      <div className="p-5 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => { setTab(t.id); setOpen(null); }}
              className={`text-[13px] font-medium px-3 py-1.5 rounded-lg border transition ${
                tab === t.id ? "bg-foreground text-background border-foreground" : "bg-card text-muted-foreground border-border hover:border-foreground/20"
              }`}
            >
              {t.label} <span className="opacity-70">({t.count})</span>
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Søg navn, enhed, booking nr., telefon…" className="pl-9" />
        </div>

        {snapshot !== undefined && tab !== "units" && (
          <p className="text-xs text-muted-foreground">
            {snapshot
              ? <>Hentet {fmtDateTime(snapshot.fetchedAt)}{snapshot.from && snapshot.to ? ` · ${fmtDate(snapshot.from)} – ${fmtDate(snapshot.to)}` : ""}</>
              : "Endnu ikke hentet — data gemmes ved næste synkronisering."}
            {snapshot?.error && <span className="text-red-600"> · Seneste hentning fejlede: {snapshot.error}</span>}
          </p>
        )}

        <div className="overflow-x-auto rounded-lg border border-border/60">
          {tab === "guests" && (
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="w-6" /><th className="text-left px-2 py-2">Nr.</th><th className="text-left px-2">Enhed</th>
                  <th className="text-left px-2">Gæst</th><th className="text-left px-2">Land</th><th className="text-left px-2">Telefon</th>
                  <th className="text-left px-2">E-mail</th><th className="text-left px-2">Ankomst</th><th className="text-left px-2">Afrejse</th>
                  <th className="text-left px-2">CampSense</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {guests.map((b) => {
                  const key = `g${b.externalBookingId}`;
                  const isOpen = open === key;
                  return (
                    <FragmentRow key={key} isOpen={isOpen} onToggle={() => setOpen(isOpen ? null : key)} colSpan={10}
                      cells={[
                        b.bookingNumber, b.unitName, b.customerName || b.guestNames, b.country, b.phone, b.email,
                        fmtDate(b.checkIn), fmtDate(b.checkOut),
                      ]}
                      link={data?.links[`danplanner:${b.externalBookingId}`]}
                      details={<RawDetails raw={b.raw} typed={b as unknown as Record<string, unknown>} />}
                    />
                  );
                })}
                {guests.length === 0 && <EmptyRow colSpan={10} />}
              </tbody>
            </table>
          )}

          {tab === "arrivals" && (
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="w-6" /><th className="text-left px-2 py-2">Nr.</th><th className="text-left px-2">Enhed</th>
                  <th className="text-left px-2">Produkt</th><th className="text-left px-2">Gæst</th><th className="text-left px-2">Land</th>
                  <th className="text-left px-2">Telefon</th><th className="text-left px-2">Ankomst</th><th className="text-left px-2">Afrejse</th>
                  <th className="text-left px-2">CampSense</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {arrivals.map((a, i) => {
                  const key = `a${a.bookingId ?? i}-${a.bookingProductId ?? i}`;
                  const isOpen = open === key;
                  return (
                    <FragmentRow key={key} isOpen={isOpen} onToggle={() => setOpen(isOpen ? null : key)} colSpan={10}
                      cells={[
                        a.bookingNumber ?? "", a.unitName, a.productName, a.guestName, a.country, a.phone,
                        a.arrival ? fmtDate(a.arrival) : "—", a.departure ? fmtDate(a.departure) : "—",
                      ]}
                      link={a.bookingId ? data?.links[`danplanner:${a.bookingId}`] : undefined}
                      details={<RawDetails raw={a.raw} typed={a as unknown as Record<string, unknown>} />}
                    />
                  );
                })}
                {arrivals.length === 0 && <EmptyRow colSpan={10} />}
              </tbody>
            </table>
          )}

          {tab === "units" && (
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th className="text-left px-3 py-2">Enhed i CampSense</th><th className="text-left px-3">Type</th>
                  <th className="text-left px-3">Danplanner ressource-id</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {units.map((u) => (
                  <tr key={u.id}>
                    <td className="px-3 py-1.5"><Link href={`/admin/units/${u.id}`} className="hover:underline">{u.name}</Link></td>
                    <td className="px-3 text-muted-foreground">{u.resourceType ?? u.type}</td>
                    <td className="px-3 font-mono text-xs">{u.externalId ?? <span className="text-amber-600">ikke koblet</span>}</td>
                  </tr>
                ))}
                {units.length === 0 && <EmptyRow colSpan={3} />}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

function FragmentRow({ isOpen, onToggle, cells, link, details, colSpan }: {
  isOpen: boolean;
  onToggle: () => void;
  cells: (string | null | undefined)[];
  link?: MasterDataLink;
  details: React.ReactNode;
  colSpan: number;
}) {
  return (
    <>
      <tr className="hover:bg-muted/30 cursor-pointer" onClick={onToggle}>
        <td className="pl-2 text-muted-foreground">{isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</td>
        {cells.map((c, i) => (
          <td key={i} className="px-2 py-1.5 whitespace-nowrap max-w-[16rem] truncate">{c || "—"}</td>
        ))}
        <td className="px-2" onClick={(e) => e.stopPropagation()}><LinkBadge link={link} /></td>
      </tr>
      {isOpen && (
        <tr className="bg-muted/20">
          <td colSpan={colSpan} className="px-4 py-3">{details}</td>
        </tr>
      )}
    </>
  );
}

function EmptyRow({ colSpan }: { colSpan: number }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-3 py-6 text-center text-sm text-muted-foreground">Ingen rækker</td>
    </tr>
  );
}
