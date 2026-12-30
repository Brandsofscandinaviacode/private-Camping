"use client";

import { useState, useTransition, useEffect } from "react";
import Link from "next/link";
import {
  Download, Loader2, TrendingUp, Zap, Droplets, AlertCircle, FileSpreadsheet,
  ChevronDown, ChevronRight, ChevronLeft, BarChart3, WashingMachine, Calendar, Cloud,
} from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from "recharts";
import { Button } from "@/components/ui/button";
import {
  exportSessionsCSV, exportInvoicesCSV, getTotalConsumptionHistory,
  syncInvoicesToAccounting, syncSessionsToAccounting, type MonthlyEconomySummary,
} from "@/lib/actions";
import { KpiGrid, Kpi, Section } from "@/components/admin/admin-ui";
import { ServiceExport } from "@/components/admin/service-export";
import { fmtDate, siteDayKey } from "@/lib/format";

const monthNames: Record<string, string> = {
  "01": "Januar", "02": "Februar", "03": "Marts", "04": "April", "05": "Maj", "06": "Juni",
  "07": "Juli", "08": "August", "09": "September", "10": "Oktober", "11": "November", "12": "December",
};
function formatMonth(month: string) {
  const [year, m] = month.split("-");
  return `${monthNames[m] || m} ${year}`;
}
function fmt(n: number) {
  return n.toLocaleString("da-DK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

interface EconomyDashboardProps {
  data: {
    months: MonthlyEconomySummary[];
    unpaidSessions: { id: number; unitName: string; guestName: string; total: number; checkOut: string }[];
    unpaidInvoices: { id: number; unitName: string; total: number; periodEnd: string }[];
    laundryTotals: { total: number; count: number; paid: number };
  };
  accountingEnabled?: boolean;
}

export function EconomyDashboard({ data, accountingEnabled }: EconomyDashboardProps) {
  const { months, unpaidSessions, unpaidInvoices } = data;
  const [isPending, startTransition] = useTransition();
  const [exportType, setExportType] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [expandedMonth, setExpandedMonth] = useState<string | null>(months.length > 0 ? months[0].month : null);
  const [selectedMonth, setSelectedMonth] = useState<string>("all");

  const filteredMonths = selectedMonth === "all" ? months : months.filter((m) => m.month === selectedMonth);
  const totals = filteredMonths.reduce(
    (acc, m) => ({
      revenue: acc.revenue + m.totalRevenue, paid: acc.paid + m.totalPaid, unpaid: acc.unpaid + m.totalUnpaid,
      kwh: acc.kwh + m.totalKwhUsed, water: acc.water + m.totalWaterUsed,
      laundry: acc.laundry + m.totalLaundry, laundryCount: acc.laundryCount + m.laundryCount,
      showers: acc.showers + m.totalShowers, showerCount: acc.showerCount + m.showerCount,
    }),
    { revenue: 0, paid: 0, unpaid: 0, kwh: 0, water: 0, laundry: 0, laundryCount: 0, showers: 0, showerCount: 0 }
  );

  const monthIndex = months.findIndex((m) => m.month === selectedMonth);
  function prevMonth() {
    if (selectedMonth === "all" && months.length > 0) setSelectedMonth(months[0].month);
    else if (monthIndex < months.length - 1) setSelectedMonth(months[monthIndex + 1].month);
  }
  function nextMonth() {
    if (monthIndex > 0) setSelectedMonth(months[monthIndex - 1].month);
    else if (monthIndex === 0) setSelectedMonth("all");
  }

  function downloadCSV(content: string, filename: string) {
    const blob = new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  }
  function handleExport(type: "sessions" | "sessions_unpaid" | "invoices") {
    setExportType(type);
    startTransition(async () => {
      try {
        const today = siteDayKey(new Date());
        if (type === "sessions") downloadCSV(await exportSessionsCSV("all"), `ophold_alle_${today}.csv`);
        else if (type === "sessions_unpaid") downloadCSV(await exportSessionsCSV("unpaid"), `ophold_ubetalte_${today}.csv`);
        else downloadCSV(await exportInvoicesCSV(), `fakturaer_${today}.csv`);
      } catch (e) { console.error("Export error:", e); } finally { setExportType(null); }
    });
  }

  return (
    <div className="space-y-6">
      {/* Month selector */}
      {months.length > 0 && (
        <div className="flex items-center justify-center gap-2">
          <Button variant="ghost" size="icon-sm" onClick={prevMonth} disabled={selectedMonth !== "all" && monthIndex >= months.length - 1}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <button onClick={() => setSelectedMonth("all")}
            className={`px-4 py-1.5 rounded-lg text-sm font-medium transition-all ${selectedMonth === "all" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground hover:bg-muted"}`}>
            Alle
          </button>
          <div className="flex items-center gap-1 bg-muted/80 rounded-xl px-1 py-0.5 border border-border/40">
            <Calendar className="h-3.5 w-3.5 text-muted-foreground ml-2" />
            <select value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)}
              className="bg-transparent text-sm font-medium py-1.5 px-2 pr-6 appearance-none cursor-pointer focus:outline-none">
              <option value="all">Alle måneder</option>
              {months.map((m) => <option key={m.month} value={m.month}>{formatMonth(m.month)}</option>)}
            </select>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={nextMonth} disabled={selectedMonth === "all"}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}
      {selectedMonth !== "all" && (
        <p className="text-sm text-muted-foreground text-center -mb-2">
          Viser data for <span className="font-semibold text-foreground">{formatMonth(selectedMonth)}</span>
        </p>
      )}

      {/* Summary KPIs */}
      <KpiGrid cols={5}>
        <Kpi label={selectedMonth === "all" ? "Total omsætning" : "Omsætning"} icon={TrendingUp} tint="primary"
          value={fmt(totals.revenue)} unit="DKK" />
        <Kpi label="Udestående" icon={AlertCircle} tint="red" value={fmt(totals.unpaid)} unit="DKK"
          valueClass={totals.unpaid > 0 ? "text-red-600" : ""} />
        <Kpi label="Total el-forbrug" icon={Zap} tint="amber" value={fmt(totals.kwh)} unit="kWh" />
        <Kpi label="Total vandforbrug" icon={Droplets} tint="blue" value={totals.water.toFixed(0)} unit="L" />
        <Kpi label="Vask og bad" icon={WashingMachine} tint="violet" value={fmt(totals.laundry + totals.showers)} unit="DKK"
          meta={`${totals.laundryCount} vaske · ${totals.showerCount} bade`} />
      </KpiGrid>

      {/* Unpaid items */}
      {(unpaidSessions.length > 0 || unpaidInvoices.length > 0) && (
        <Section title={<><AlertCircle className="h-4 w-4 text-red-500" />Udestående betalinger</>}>
          {unpaidSessions.length > 0 && (
            <div className="mb-4">
              <h3 className="text-sm font-medium text-muted-foreground mb-2">Ophold ({unpaidSessions.length})</h3>
              <div className="space-y-1">
                {unpaidSessions.map((s) => (
                  <Link key={s.id} href={`/admin/bookings/${s.id}`} className="flex items-center justify-between py-2 px-3 rounded-lg hover:bg-muted/50 transition-colors text-sm">
                    <div><span className="font-medium">{s.guestName}</span><span className="text-muted-foreground ml-2">{s.unitName}</span>{s.checkOut && <span className="text-muted-foreground ml-2">({fmtDate(`${s.checkOut}T12:00:00Z`)})</span>}</div>
                    <span className="font-semibold text-red-600 tabular-nums">{fmt(s.total)} DKK</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
          {unpaidInvoices.length > 0 && (
            <div>
              <h3 className="text-sm font-medium text-muted-foreground mb-2">Fakturaer ({unpaidInvoices.length})</h3>
              <div className="space-y-1">
                {unpaidInvoices.map((inv) => (
                  <div key={inv.id} className="flex items-center justify-between py-2 px-3 rounded-lg text-sm">
                    <div><span className="font-medium">{inv.unitName}</span><span className="text-muted-foreground ml-2">Faktura #{inv.id}</span><span className="text-muted-foreground ml-2">({fmtDate(`${inv.periodEnd}T12:00:00Z`)})</span></div>
                    <span className="font-semibold text-red-600 tabular-nums">{fmt(inv.total)} DKK</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Section>
      )}

      {/* Monthly breakdown */}
      <Section title="Månedsoversigt" bodyClassName="">
        {months.length === 0 ? (
          <div className="p-5 text-sm text-muted-foreground">Ingen data endnu</div>
        ) : (
          months.map((m) => {
            const isExpanded = expandedMonth === m.month;
            return (
              <div key={m.month} className="border-b border-border/60 last:border-0">
                <button className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-muted/30 transition-colors"
                  onClick={() => setExpandedMonth(isExpanded ? null : m.month)}>
                  <div className="flex items-center gap-4">
                    {isExpanded ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                    <span className="font-medium">{formatMonth(m.month)}</span>
                    <span className="text-sm text-muted-foreground">{m.sessionsCount} ophold, {m.invoicesCount} fakturaer</span>
                  </div>
                  <div className="flex items-center gap-4 text-sm">
                    {m.totalUnpaid > 0 && <span className="text-red-600 tabular-nums">{fmt(m.totalUnpaid)} ubetalt</span>}
                    <span className="font-semibold tabular-nums">{fmt(m.totalRevenue)} DKK</span>
                  </div>
                </button>
                {isExpanded && (
                  <div className="px-5 pb-4 pl-13 grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
                    <Stat label="Omsætning" value={`${fmt(m.totalRevenue)} DKK`} />
                    <Stat label="Betalt" value={`${fmt(m.totalPaid)} DKK`} valueClass="text-emerald-600" />
                    <Stat label="Udestående" value={`${fmt(m.totalUnpaid)} DKK`} valueClass="text-red-600" />
                    <Stat label="El-forbrug" value={`${fmt(m.totalKwhUsed)} kWh`} />
                    <Stat label="El-indtægt" value={`${fmt(m.totalElectricity)} DKK`} />
                    <Stat label="Vandforbrug" value={`${m.totalWaterUsed.toFixed(0)} L`} />
                    {m.laundryCount > 0 && <Stat label="Vask" value={`${fmt(m.totalLaundry)} DKK (${m.laundryCount} vaske)`} />}
                    {m.showerCount > 0 && <Stat label="Bad" value={`${fmt(m.totalShowers)} DKK (${m.showerCount} bade)`} />}
                    {m.servicesRevenue !== 0 && <Stat label="Services i omsætningen" value={`${fmt(m.servicesRevenue)} DKK`} />}
                    {m.servicesOnBill > 0 && <Stat label="Services på regning (i ophold/faktura)" value={`${fmt(m.servicesOnBill)} DKK`} />}
                    {m.servicesUnverified > 0 && (
                      <Stat label="Services uden registreret betaling" value={`${fmt(m.servicesUnverified)} DKK`} valueClass="text-amber-600" />
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </Section>

      <TotalConsumptionChart />

      {/* Export */}
      <Section title={<><FileSpreadsheet className="h-4 w-4" />Eksport</>}>
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" size="sm" disabled={isPending} onClick={() => handleExport("sessions")}>
            {exportType === "sessions" ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Download className="h-3.5 w-3.5 mr-1.5" />}Alle ophold (CSV)
          </Button>
          <Button variant="outline" size="sm" disabled={isPending} onClick={() => handleExport("sessions_unpaid")}>
            {exportType === "sessions_unpaid" ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Download className="h-3.5 w-3.5 mr-1.5" />}Ubetalte ophold (CSV)
          </Button>
          <Button variant="outline" size="sm" disabled={isPending} onClick={() => handleExport("invoices")}>
            {exportType === "invoices" ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Download className="h-3.5 w-3.5 mr-1.5" />}Fakturaer (CSV)
          </Button>
          {accountingEnabled && (
            <Button variant="outline" size="sm" disabled={syncing} onClick={async () => {
              setSyncing(true); setSyncMsg(null);
              try {
                const [invRes, sessRes] = await Promise.all([syncInvoicesToAccounting(), syncSessionsToAccounting()]);
                const total = invRes.synced + sessRes.synced;
                const errors = invRes.errors.length + sessRes.errors.length;
                setSyncMsg(total === 0 && errors === 0 ? "Intet at synkronisere — alt er opdateret" : `${total} synkroniseret${errors > 0 ? `, ${errors} fejl` : ""}`);
              } catch (e) { setSyncMsg(e instanceof Error ? e.message : "Fejl ved synkronisering"); } finally { setSyncing(false); }
            }}>
              {syncing ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Cloud className="h-3.5 w-3.5 mr-1.5" />}Synk til bogføring
            </Button>
          )}
          {syncMsg && <p className="w-full text-xs text-muted-foreground mt-1">{syncMsg}</p>}
        </div>
        <ServiceExport onDownload={downloadCSV} />
      </Section>
    </div>
  );
}

function Stat({ label, value, valueClass = "" }: { label: string; value: string; valueClass?: string }) {
  return (
    <div>
      <span className="text-muted-foreground">{label}</span>
      <div className={`font-medium tabular-nums ${valueClass}`}>{value}</div>
    </div>
  );
}

// ── Total Consumption Chart ──
const weekMonthNames: Record<string, string> = {
  "01": "Jan", "02": "Feb", "03": "Mar", "04": "Apr", "05": "Maj", "06": "Jun",
  "07": "Jul", "08": "Aug", "09": "Sep", "10": "Okt", "11": "Nov", "12": "Dec",
};
function formatPeriodLabel(key: string, period: "week" | "month") {
  if (period === "month") { const [year, m] = key.split("-"); return `${weekMonthNames[m] || m} ${year.slice(2)}`; }
  const [, m, d] = key.split("-"); return `${Number(d)}/${Number(m)}`;
}

function TotalConsumptionChart() {
  const [period, setPeriod] = useState<"week" | "month">("week");
  const [data, setData] = useState<{ period: string; el: number; water: number }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    getTotalConsumptionHistory(period).then(setData).catch(() => setData([])).finally(() => setLoading(false));
  }, [period]);

  return (
    <Section
      title={<><BarChart3 className="h-4 w-4" />Samlet forbrug</>}
      actions={
        <div className="flex gap-1">
          {(["week", "month"] as const).map((p) => (
            <button key={p} onClick={() => setPeriod(p)}
              className={`px-3 py-1 text-xs rounded-full transition-colors ${period === p ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/80"}`}>
              {p === "week" ? "Uge" : "Måned"}
            </button>
          ))}
        </div>
      }
    >
      {loading ? (
        <div className="flex items-center justify-center h-64 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /></div>
      ) : data.length === 0 ? (
        <div className="flex items-center justify-center h-64 text-sm text-muted-foreground">Ikke nok data til graf endnu.</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div>
            <h3 className="text-sm font-medium text-muted-foreground mb-3 flex items-center gap-1.5"><Zap className="h-3.5 w-3.5" />Elforbrug (kWh)</h3>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={data}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                <XAxis dataKey="period" tickFormatter={(v) => formatPeriodLabel(v, period)} tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                <YAxis tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                <Tooltip formatter={(value) => [`${Number(value).toFixed(1)} kWh`, "El"]} labelFormatter={(v) => formatPeriodLabel(v as string, period)} />
                <Bar dataKey="el" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div>
            <h3 className="text-sm font-medium text-muted-foreground mb-3 flex items-center gap-1.5"><Droplets className="h-3.5 w-3.5" />Vandforbrug (liter)</h3>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={data}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                <XAxis dataKey="period" tickFormatter={(v) => formatPeriodLabel(v, period)} tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                <YAxis tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                <Tooltip formatter={(value) => [`${Number(value)} L`, "Vand"]} labelFormatter={(v) => formatPeriodLabel(v as string, period)} />
                <Bar dataKey="water" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </Section>
  );
}
