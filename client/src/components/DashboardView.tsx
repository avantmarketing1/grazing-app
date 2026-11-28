import React from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  CloudRain,
  DollarSign,
  Download,
  Loader2,
  Map as MapIcon,
  ShieldCheck,
  Sprout,
  Syringe,
  Truck,
} from "lucide-react";
import { getPaddockLiveStatus, type LpaAuditSummary } from "../engine/lpaEngine";
import type { AppTab, GrazingFarm } from "../types";

interface Props {
  farm: GrazingFarm;
  audit: LpaAuditSummary;
  exportingPdf: boolean;
  onNavigate: (tab: AppTab) => void;
  onExportAuditPdf: () => void;
}

export function DashboardView({ farm, audit, exportingPdf, onNavigate, onExportAuditPdf }: Props) {
  const grazingPaddocks = farm.paddocks
    .filter((p) => p.zoneType === "paddock")
    .map((p) => getPaddockLiveStatus(farm, p));

  const readyPaddocks = grazingPaddocks.filter((p) => p.status === "ready");
  const activePaddocks = grazingPaddocks.filter((p) => p.status === "grazing");

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="ftf-card p-5 md:p-6 bg-gradient-to-r from-[#1f3a2e] to-[#2c4e3e] dark:from-[#152820] dark:to-[#1e3d2f] text-[#fbf8f2] flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-[#1f3a2e] dark:border-[#2c4d3e]">
        <div>
          <div className="text-xs font-semibold uppercase tracking-widest text-[#e2b46b]">
            LPA Standards (June 2024) · Rotational Grazing &amp; Cattle Business OS
          </div>
          <h1 className="text-2xl md:text-3xl font-semibold mt-0.5">{farm.name}</h1>
          <p className="text-sm text-[#d6e1d7] mt-1">
            PIC: <strong className="font-mono-code text-white">{farm.pic || "Not set yet"}</strong> · LPA:{" "}
            <strong className="font-mono-code text-white">{farm.lpaNumber || "—"}</strong> ·{" "}
            {audit.totalGrazableHa.toFixed(1)} ha grazable · {audit.totalHead} head ({audit.farmStockingRateDseHa.toFixed(1)} DSE/ha)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={exportingPdf} onClick={onExportAuditPdf} className="ftf-btn ftf-btn-ochre disabled:opacity-50">
            {exportingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            {exportingPdf ? "Building Audit PDF…" : "Export LPA Audit Binder PDF"}
          </button>
          <button type="button" onClick={() => onNavigate("map")} className="ftf-btn bg-white/15 text-white hover:bg-white/25">
            <MapIcon className="w-4 h-4" /> Grazing Map
          </button>
        </div>
      </div>

      {/* Live Critical Compliance Alerts (WHP / ESI / NLIS 48h) */}
      {(audit.activeAnimalHolds.length > 0 || audit.activePastureHolds.length > 0 || audit.pendingNlis.length > 0) ? (
        <div className="space-y-2">
          {audit.activeAnimalHolds.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onNavigate("treatments")}
              className="w-full text-left rounded-xl border border-red-300 dark:border-red-500/50 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs sm:text-sm text-red-900 dark:text-red-200 flex items-center justify-between gap-2"
            >
              <span className="flex items-center gap-2">
                <Syringe className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />
                <strong>ACTIVE WHP/ESI HOLD (Element 2):</strong> {t.animalTagOrDesc} ({t.headCount} hd) treated with{" "}
                <strong>{t.productName}</strong> — WHP clear {t.whpClearDate} · ESI clear {t.esiClearDate}
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          ))}
          {audit.activePastureHolds.map((pt) => (
            <button
              key={pt.id}
              type="button"
              onClick={() => onNavigate("feed_pasture")}
              className="w-full text-left rounded-xl border border-red-300 dark:border-red-500/50 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs sm:text-sm text-red-900 dark:text-red-200 flex items-center justify-between gap-2"
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />
                <strong>PADDOCK GRAZING LOCK (Element 3):</strong> {pt.paddockName} treated with <strong>{pt.productName}</strong> —
                Safe to graze: {pt.safeToGrazeDate}
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          ))}
          {audit.pendingNlis.map((tx) => (
            <button
              key={tx.id}
              type="button"
              onClick={() => onNavigate("dispatch_nlis")}
              className="w-full text-left rounded-xl border border-amber-300 dark:border-amber-500/50 bg-amber-50 dark:bg-amber-500/15 px-4 py-3 text-xs sm:text-sm text-amber-950 dark:text-amber-200 flex items-center justify-between gap-2"
            >
              <span className="flex items-center gap-2">
                <Truck className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <strong>NLIS TRANSFER PENDING (Element 5 · 48hr Rule):</strong> {tx.type.replace("_", " ")} on {tx.date} —{" "}
                {tx.headCount} head ({tx.counterpartyName || tx.counterpartyPic})
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          ))}
        </div>
      ) : null}

      {/* Farm KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="ftf-card p-4">
          <div className="text-xs text-[#6e6a60] dark:text-[#9eb0a3] flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" /> LPA Readiness
          </div>
          <div className="text-2xl font-display font-bold text-[#1f3a2e] dark:text-[#eef3ec] mt-1">{audit.overallScorePct}%</div>
          <div className="text-[11px] text-[#7c7669] dark:text-[#84998b]">All 7 June 2024 elements</div>
        </div>

        <div className="ftf-card p-4">
          <div className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">Total Herd</div>
          <div className="text-2xl font-display font-bold text-[#1f3a2e] dark:text-[#eef3ec] mt-1">{audit.totalHead} hd</div>
          <div className="text-[11px] text-[#7c7669] dark:text-[#84998b]">
            {farm.mobs.length} mob(s) · {Math.round(audit.totalDse)} DSE
          </div>
        </div>

        <div className="ftf-card p-4">
          <div className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">Stocking Rate</div>
          <div className="text-2xl font-display font-bold text-[#c8892f] dark:text-[#e2a94c] mt-1">
            {audit.farmStockingRateDseHa.toFixed(1)}
          </div>
          <div className="text-[11px] text-[#7c7669] dark:text-[#84998b]">DSE / grazable ha</div>
        </div>

        <div className="ftf-card p-4">
          <div className="text-xs text-[#6e6a60] dark:text-[#9eb0a3] flex items-center gap-1">
            <Sprout className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" /> Paddocks Ready
          </div>
          <div className="text-2xl font-display font-bold text-[#1f3a2e] dark:text-[#eef3ec] mt-1">
            {readyPaddocks.length} / {grazingPaddocks.length}
          </div>
          <div className="text-[11px] text-[#7c7669] dark:text-[#84998b]">{activePaddocks.length} grazing now</div>
        </div>

        <div className="ftf-card p-4">
          <div className="text-xs text-[#6e6a60] dark:text-[#9eb0a3] flex items-center gap-1">
            <CloudRain className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" /> 12m Rainfall
          </div>
          <div className="text-2xl font-display font-bold text-[#1f3a2e] dark:text-[#eef3ec] mt-1">{audit.rainfall12mMm} mm</div>
          <div className="text-[11px] text-[#7c7669] dark:text-[#84998b]">{farm.rainfallLogs.length} gauge log(s)</div>
        </div>

        <div className="ftf-card p-4">
          <div className="text-xs text-[#6e6a60] dark:text-[#9eb0a3] flex items-center gap-1">
            <DollarSign className="w-3.5 h-3.5 text-[#c8892f]" /> Net Margin
          </div>
          <div
            className={`text-2xl font-display font-bold mt-1 ${
              audit.grossMarginAud < 0 ? "text-red-700 dark:text-red-400" : "text-[#1f3a2e] dark:text-[#eef3ec]"
            }`}
          >
            ${Math.round(audit.grossMarginAud).toLocaleString()}
          </div>
          <div className="text-[11px] text-[#7c7669] dark:text-[#84998b]">Sales − Purchases/Ops</div>
        </div>
      </div>

      {/* 7-Element LPA Standards (June 2024) Audit Readiness Scorecard */}
      <div className="ftf-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">
              LPA Standards (June 2024) — 7-Element Audit Readiness
            </h2>
            <p className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">
              Keep records for at least 3 years (7 years recommended by Integrity Systems Company). Tap any element to update records.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#f5efe3] dark:bg-[#1e3128] text-[#1f3a2e] dark:text-[#a8d8ba]">
            Overall Score: {audit.overallScorePct}%
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {audit.elements.map((el) => (
            <button
              key={el.elementNumber}
              type="button"
              onClick={() => onNavigate(el.tab)}
              className="text-left rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#e6decb] dark:border-[#2a3e34] hover:border-[#c8892f] p-3.5 space-y-2 transition"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#c8892f] dark:text-[#e2a94c]">
                  Element {el.elementNumber}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    el.status === "ready"
                      ? "bg-emerald-100 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-300"
                      : el.status === "attention"
                        ? "bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300"
                        : "bg-red-100 dark:bg-red-500/20 text-red-900 dark:text-red-300"
                  }`}
                >
                  {el.status === "ready" ? <CheckCircle2 className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                  {el.scorePct}%
                </span>
              </div>
              <div className="font-semibold text-sm text-[#1f3a2e] dark:text-[#eef3ec]">{el.shortTitle}</div>
              <div className="text-xs text-[#5e5a52] dark:text-[#b6c6ba] leading-relaxed">{el.summary}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Live Rotational Grazing Snapshot */}
      <div className="ftf-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Live Paddock Rotation Snapshot</h3>
          <button type="button" onClick={() => onNavigate("map")} className="text-xs font-semibold text-[#c8892f] dark:text-[#e2a94c] hover:underline">
            Open Interactive Grazing Map →
          </button>
        </div>
        {grazingPaddocks.length === 0 ? (
          <p className="text-xs text-[#6e6a60] dark:text-[#9eb0a3] bg-[#fbf8f2] dark:bg-[#1a2821] rounded-xl p-4">
            No paddocks drawn yet. Open the <strong>Grazing Map</strong> to outline your paddocks, water troughs, riparian buffers, and LPA risk zones.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {grazingPaddocks.map((st) => (
              <div key={st.paddock.id} className="rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#ebe2d0] dark:border-[#2a3e34] p-3 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm text-[#1f3a2e] dark:text-[#eef3ec]">{st.paddock.name}</strong>
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: st.mapColor }} />
                </div>
                <div className="text-[#6e6a60] dark:text-[#9eb0a3]">
                  {st.areaHa.toFixed(2)} ha · {st.paddock.pastureType || "Pasture"}
                </div>
                <div className="font-semibold" style={{ color: st.mapColor }}>
                  {st.statusLabel}
                </div>
                {st.activeMobs.length > 0 ? (
                  <div className="text-[11px] text-[#4f4b43] dark:text-[#c4cfc5]">
                    {st.activeMobs.map((m) => m.name).join(", ")} · {st.dsePerHa.toFixed(1)} DSE/ha
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
