import React, { useMemo, useState } from "react";
import { Calendar, CheckCircle2, ChevronLeft, ChevronRight, Plus, Sprout, Trash2, TrendingUp, X } from "lucide-react";
import { addDaysIso, daysBetween, getPaddockLiveStatus, todayIso } from "../engine/lpaEngine";
import type { GrazingFarm, GrazingMove, PlannedGrazingMove } from "../types";

interface Props {
  farm: GrazingFarm;
  onUpdateFarm: (updater: (f: GrazingFarm) => GrazingFarm) => void;
  onFlash: (msg: string) => void;
}

const SEASON_PRESETS = [
  { label: "Summer Wet Flush (NR NSW)", growthKgHaDay: 65, restDays: 30 },
  { label: "Autumn Transition", growthKgHaDay: 35, restDays: 45 },
  { label: "Dry Winter / Spring", growthKgHaDay: 15, restDays: 65 },
];

export function GrazingChartView({ farm, onUpdateFarm, onFlash }: Props) {
  const [windowOffsetDays, setWindowOffsetDays] = useState(-14); // Start 2 weeks before today
  const totalDays = 84; // 12-week rolling horizon
  const windowStart = useMemo(() => addDaysIso(todayIso(), windowOffsetDays), [windowOffsetDays]);
  const windowEnd = useMemo(() => addDaysIso(windowStart, totalDays - 1), [windowStart]);
  const today = todayIso();

  // Feed budget parameters
  const [avgCover, setAvgCover] = useState("2700");
  const [targetResidual, setTargetResidual] = useState("1600");
  const [growthRate, setGrowthRate] = useState("35");

  // Plan Future Move form
  const [showPlanForm, setShowPlanForm] = useState(false);
  const grazingPaddocks = useMemo(() => farm.paddocks.filter((p) => p.zoneType === "paddock"), [farm.paddocks]);
  const [planForm, setPlanForm] = useState({
    mobId: farm.mobs[0]?.id || "",
    paddockId: grazingPaddocks[0]?.id || "",
    plannedIn: addDaysIso(today, 3),
    plannedOut: addDaysIso(today, 6),
    notes: "",
  });

  const mobMap = useMemo(() => new Map(farm.mobs.map((m) => [m.id, m])), [farm.mobs]);
  const plannedMoves = farm.plannedMoves ?? [];

  // Build week ticks across the 84-day Gantt timeline
  const weekMarkers = useMemo(() => {
    const out: Array<{ label: string; pct: number }> = [];
    for (let d = 0; d < totalDays; d += 7) {
      const iso = addDaysIso(windowStart, d);
      const dt = new Date(`${iso}T00:00:00Z`);
      const label = dt.toLocaleDateString("en-AU", { day: "numeric", month: "short", timeZone: "UTC" });
      out.push({ label, pct: (d / totalDays) * 100 });
    }
    return out;
  }, [windowStart]);

  const toBarSpan = (startIso: string, endIso: string): { leftPct: number; widthPct: number } | null => {
    if (endIso < windowStart || startIso > windowEnd) return null;
    const clampedStart = startIso < windowStart ? windowStart : startIso;
    const clampedEnd = endIso > windowEnd ? windowEnd : endIso;
    const leftDays = daysBetween(windowStart, clampedStart);
    const spanDays = Math.max(1, daysBetween(clampedStart, clampedEnd) + 1);
    return {
      leftPct: (leftDays / totalDays) * 100,
      widthPct: Math.max(1.4, (spanDays / totalDays) * 100),
    };
  };

  const todayPct = useMemo(() => {
    if (today < windowStart || today > windowEnd) return null;
    return (daysBetween(windowStart, today) / totalDays) * 100;
  }, [windowStart, windowEnd, today]);

  // Seasonal Feed Budget Calculations
  const totalGrazableHa = useMemo(
    () => grazingPaddocks.reduce((s, p) => s + p.areaM2 / 10000, 0),
    [grazingPaddocks],
  );
  const totalDse = useMemo(
    () => farm.mobs.reduce((s, m) => s + m.headCount * m.dsePerHead, 0),
    [farm.mobs],
  );
  const totalHead = useMemo(() => farm.mobs.reduce((s, m) => s + m.headCount, 0), [farm.mobs]);
  const dailyHerdDemandKg = totalDse * 1.1; // ~1.1 kg DM / DSE / day
  const dailyPastureGrowthKg = totalGrazableHa * Math.max(0, Number(growthRate || 0));
  const netDailyBalanceKg = dailyPastureGrowthKg - dailyHerdDemandKg;
  const availableStandingKg = totalGrazableHa * Math.max(0, Number(avgCover || 0) - Number(targetResidual || 0));
  const daysOfFeedAhead =
    dailyHerdDemandKg <= 0
      ? 999
      : netDailyBalanceKg >= 0
        ? Math.min(365, Math.round(availableStandingKg / dailyHerdDemandKg) + 60)
        : Math.max(0, Math.round(availableStandingKg / Math.abs(netDailyBalanceKg)));
  const sustainableDse = dailyPastureGrowthKg > 0 ? Math.round(dailyPastureGrowthKg / 1.1) : 0;

  const addPlannedMove = (e: React.FormEvent) => {
    e.preventDefault();
    if (!planForm.mobId || !planForm.paddockId) return;
    const item: PlannedGrazingMove = {
      id: `pln_${crypto.randomUUID().slice(0, 8)}`,
      mobId: planForm.mobId,
      paddockId: planForm.paddockId,
      plannedIn: planForm.plannedIn,
      plannedOut: planForm.plannedOut >= planForm.plannedIn ? planForm.plannedOut : addDaysIso(planForm.plannedIn, 3),
      notes: planForm.notes.trim(),
    };
    onUpdateFarm((f) => ({ ...f, plannedMoves: [...(f.plannedMoves ?? []), item] }));
    setShowPlanForm(false);
    onFlash("Scheduled planned grazing move on Grazing Chart.");
  };

  const executePlannedMove = (pm: PlannedGrazingMove) => {
    const mob = mobMap.get(pm.mobId);
    const pad = farm.paddocks.find((p) => p.id === pm.paddockId);
    if (!mob || !pad) return;
    const moveDate = todayIso();
    onUpdateFarm((f) => {
      const updatedMoves = f.grazingMoves.map((gm) => {
        if (gm.mobId === mob.id && !gm.dateOut) {
          const prevPad = f.paddocks.find((p) => p.id === gm.paddockId);
          const prevHa = prevPad ? Math.max(0.01, prevPad.areaM2 / 10000) : 1;
          const dIn = Math.max(1, daysBetween(gm.dateIn, moveDate));
          const sdh = Math.round((gm.headCount * gm.dsePerHead * dIn) / prevHa);
          return { ...gm, dateOut: moveDate, stockDaysPerHa: sdh };
        }
        return gm;
      });
      const newMove: GrazingMove = {
        id: `move_${crypto.randomUUID().slice(0, 8)}`,
        mobId: mob.id,
        paddockId: pad.id,
        dateIn: moveDate,
        dateOut: null,
        headCount: mob.headCount,
        dsePerHead: mob.dsePerHead,
        preCoverKgDmHa: pad.currentCoverKgDmHa ?? Number(avgCover || 2700),
        postCoverKgDmHa: null,
        stockDaysPerHa: 0,
        notes: pm.notes || "Executed from Holistic Grazing Chart",
      };
      return {
        ...f,
        mobs: f.mobs.map((m) => (m.id === mob.id ? { ...m, currentPaddockId: pad.id, enteredCurrentPaddockDate: moveDate } : m)),
        grazingMoves: [newMove, ...updatedMoves],
        plannedMoves: (f.plannedMoves ?? []).filter((x) => x.id !== pm.id),
      };
    });
    onFlash(`Moved ${mob.name} into ${pad.name} from Grazing Chart!`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-[#c8892f] dark:text-[#e2a94c]">
            Holistic Planned Grazing · Feed Budget
          </div>
          <h2 className="text-2xl font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Grazing Chart &amp; Seasonal Feed Budget</h2>
          <p className="text-sm text-[#6e6a60] dark:text-[#9eb0a3]">
            Visualise actual vs planned paddock moves, recovery rest windows, Element 3 chemical WHP locks, and daily pasture demand vs growth.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setWindowOffsetDays((v) => v - 28)} className="ftf-btn ftf-btn-outline !py-1.5 !px-3 !text-xs">
            <ChevronLeft className="w-4 h-4" /> -4 wks
          </button>
          <button type="button" onClick={() => setWindowOffsetDays(-14)} className="ftf-btn ftf-btn-outline !py-1.5 !px-3 !text-xs">
            Today
          </button>
          <button type="button" onClick={() => setWindowOffsetDays((v) => v + 28)} className="ftf-btn ftf-btn-outline !py-1.5 !px-3 !text-xs">
            +4 wks <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={grazingPaddocks.length === 0 || farm.mobs.length === 0}
            onClick={() => setShowPlanForm((v) => !v)}
            className="ftf-btn ftf-btn-primary !py-1.5 !px-3.5 !text-xs disabled:opacity-45"
          >
            <Plus className="w-3.5 h-3.5" /> Plan Future Move
          </button>
        </div>
      </div>

      {showPlanForm ? (
        <form onSubmit={addPlannedMove} className="ftf-card p-4 space-y-3 border-2 border-[#c8892f]/40 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[#c8892f]" /> Schedule Planned Paddock Move
            </h3>
            <button type="button" onClick={() => setShowPlanForm(false)}><X className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div>
              <label className="block text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Mob</label>
              <select className="ftf-input !text-xs" value={planForm.mobId} onChange={(e) => setPlanForm({ ...planForm, mobId: e.target.value })}>
                {farm.mobs.map((m) => (
                  <option key={m.id} value={m.id}>{m.name} ({m.headCount} hd)</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Target Paddock</label>
              <select className="ftf-input !text-xs" value={planForm.paddockId} onChange={(e) => setPlanForm({ ...planForm, paddockId: e.target.value })}>
                {grazingPaddocks.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({(p.areaM2 / 10000).toFixed(2)} ha)</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Planned In</label>
              <input type="date" required className="ftf-input !text-xs" value={planForm.plannedIn} onChange={(e) => setPlanForm({ ...planForm, plannedIn: e.target.value })} />
            </div>
            <div>
              <label className="block text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Planned Out</label>
              <input type="date" required className="ftf-input !text-xs" value={planForm.plannedOut} onChange={(e) => setPlanForm({ ...planForm, plannedOut: e.target.value })} />
            </div>
            <div className="flex items-end">
              <button type="submit" className="ftf-btn ftf-btn-primary w-full !py-2 !text-xs">Add to Chart</button>
            </div>
          </div>
        </form>
      ) : null}

      {/* Gantt Grazing Chart */}
      <div className="ftf-card overflow-hidden">
        <div className="p-4 border-b border-[#ece3d1] dark:border-[#26382f] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] text-sm">
            12-Week Rotational Timeline ({windowStart} → {windowEnd})
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#5e5a52] dark:text-[#b6c6ba]">
            <span className="inline-flex items-center gap-1"><span className="w-3 h-2.5 rounded bg-blue-600" /> Actual Grazing</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-2.5 rounded border border-dashed border-[#c8892f] bg-[#c8892f]/25" /> Planned Move</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-2.5 rounded bg-emerald-500/20 border border-emerald-500/40" /> Recovery Rest</span>
            <span className="inline-flex items-center gap-1"><span className="w-3 h-2.5 rounded bg-red-600/80" /> Chemical WHP Lock</span>
          </div>
        </div>

        {grazingPaddocks.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#6e6a60] dark:text-[#9eb0a3]">
            Draw at least one grazing paddock on the <strong>Grazing Map</strong> to populate your Holistic Grazing Chart.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[820px]">
              {/* Header Dates Row */}
              <div className="grid grid-cols-12 border-b border-[#ece3d1] dark:border-[#26382f] bg-[#f5efe3] dark:bg-[#1a2821] text-[11px] font-semibold text-[#1f3a2e] dark:text-[#c7d9cc]">
                <div className="col-span-3 p-2.5 border-r border-[#e4dac5] dark:border-[#26382f]">Paddock / Area / Status</div>
                <div className="col-span-9 relative h-9">
                  {weekMarkers.map((wm, idx) => (
                    <div
                      key={idx}
                      style={{ left: `${wm.pct}%` }}
                      className="absolute top-0 bottom-0 border-l border-[#e0d6c2] dark:border-[#2a3e34] pl-1.5 flex items-center text-[10px]"
                    >
                      {wm.label}
                    </div>
                  ))}
                </div>
              </div>

              {/* Paddock Rows */}
              <div className="divide-y divide-[#eee6d8] dark:divide-[#24362d]">
                {grazingPaddocks.map((pad) => {
                  const st = getPaddockLiveStatus(farm, pad);
                  const padMoves = farm.grazingMoves.filter((gm) => gm.paddockId === pad.id);
                  const padPlans = plannedMoves.filter((pm) => pm.paddockId === pad.id);
                  const padSprays = farm.pastureTreatments.filter((pt) => pt.paddockId === pad.id);
                  const totalSdh = padMoves.reduce((s, gm) => s + (gm.stockDaysPerHa || 0), 0);

                  return (
                    <div key={pad.id} className="grid grid-cols-12 items-center hover:bg-[#fbf8f2] dark:hover:bg-[#1a2821]/50">
                      <div className="col-span-3 p-2.5 border-r border-[#ece3d1] dark:border-[#26382f] text-xs">
                        <div className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: st.mapColor }} />
                          <span className="truncate">{pad.name}</span>
                        </div>
                        <div className="text-[10px] text-[#6e6a60] dark:text-[#9eb0a3] flex items-center justify-between mt-0.5">
                          <span>{st.areaHa.toFixed(2)} ha · {st.statusLabel}</span>
                          <span className="font-mono-code font-semibold text-[#c8892f]">{totalSdh} SDH</span>
                        </div>
                      </div>

                      <div className="col-span-9 relative h-12">
                        {/* Weekly gridlines */}
                        {weekMarkers.map((wm, idx) => (
                          <div
                            key={idx}
                            style={{ left: `${wm.pct}%` }}
                            className="absolute top-0 bottom-0 border-l border-[#f1eadc] dark:border-[#1f3028] pointer-events-none"
                          />
                        ))}

                        {/* Today vertical line */}
                        {todayPct !== null ? (
                          <div
                            style={{ left: `${todayPct}%` }}
                            className="absolute top-0 bottom-0 w-0.5 bg-[#c8892f] z-20 pointer-events-none"
                            title={`Today (${today})`}
                          />
                        ) : null}

                        {/* Recovery rest shading after last grazed out */}
                        {st.lastGrazedOut ? (() => {
                          const restEnd = addDaysIso(st.lastGrazedOut, pad.targetRestDays);
                          const span = toBarSpan(st.lastGrazedOut, restEnd);
                          if (!span) return null;
                          return (
                            <div
                              style={{ left: `${span.leftPct}%`, width: `${span.widthPct}%` }}
                              className="absolute top-2 bottom-2 rounded bg-emerald-500/15 dark:bg-emerald-500/20 border border-emerald-500/30 z-0"
                              title={`Recovery rest window (${pad.targetRestDays}d until ${restEnd})`}
                            />
                          );
                        })() : null}

                        {/* Element 3 Chemical WHP Lockout bars */}
                        {padSprays.map((sp) => {
                          const span = toBarSpan(sp.date, sp.safeToGrazeDate);
                          if (!span) return null;
                          return (
                            <div
                              key={sp.id}
                              style={{ left: `${span.leftPct}%`, width: `${span.widthPct}%` }}
                              className="absolute top-1.5 bottom-1.5 rounded bg-red-600/85 text-white text-[10px] font-bold px-1.5 flex items-center overflow-hidden whitespace-nowrap z-10"
                              title={`WHP Lock: ${sp.productName} (${sp.date} → ${sp.safeToGrazeDate})`}
                            >
                              WHP: {sp.productName}
                            </div>
                          );
                        })}

                        {/* Actual Grazing Move bars */}
                        {padMoves.map((gm) => {
                          const endIso = gm.dateOut || today;
                          const span = toBarSpan(gm.dateIn, endIso);
                          if (!span) return null;
                          const mob = mobMap.get(gm.mobId);
                          return (
                            <div
                              key={gm.id}
                              style={{ left: `${span.leftPct}%`, width: `${span.widthPct}%` }}
                              className="absolute top-2 bottom-2 rounded bg-blue-600 text-white text-[10px] font-semibold px-1.5 flex items-center overflow-hidden whitespace-nowrap shadow-sm z-10"
                              title={`${mob?.name || "Mob"} (${gm.headCount} hd): ${gm.dateIn} → ${gm.dateOut || "Now"}`}
                            >
                              {mob?.name || "Mob"} ({gm.headCount})
                            </div>
                          );
                        })}

                        {/* Planned Future Move bars */}
                        {padPlans.map((pm) => {
                          const span = toBarSpan(pm.plannedIn, pm.plannedOut);
                          if (!span) return null;
                          const mob = mobMap.get(pm.mobId);
                          return (
                            <div
                              key={pm.id}
                              style={{ left: `${span.leftPct}%`, width: `${span.widthPct}%` }}
                              className="absolute top-2 bottom-2 rounded border-2 border-dashed border-[#c8892f] bg-[#c8892f]/20 text-[#1f3a2e] dark:text-[#f8deb0] text-[10px] font-bold px-1.5 flex items-center overflow-hidden whitespace-nowrap z-10"
                              title={`Planned: ${mob?.name || "Mob"} (${pm.plannedIn} → ${pm.plannedOut})`}
                            >
                              Plan: {mob?.name || "Mob"}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Upcoming Planned Moves Queue */}
      {plannedMoves.length > 0 ? (
        <div className="ftf-card p-4 space-y-2.5">
          <h3 className="font-semibold text-sm text-[#1f3a2e] dark:text-[#eef3ec]">Scheduled Planned Moves ({plannedMoves.length})</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {plannedMoves.map((pm) => {
              const mob = mobMap.get(pm.mobId);
              const pad = farm.paddocks.find((p) => p.id === pm.paddockId);
              return (
                <div key={pm.id} className="rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#e3d7be] dark:border-[#2a3e34] p-3 text-xs flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">
                      {mob?.name || "Mob"} → {pad?.name || "Paddock"}
                    </div>
                    <div className="font-mono-code text-[11px] text-[#c8892f] dark:text-[#e2a94c]">
                      {pm.plannedIn} → {pm.plannedOut}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => executePlannedMove(pm)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-700 text-white font-semibold hover:bg-emerald-800"
                      title="Execute this move today"
                    >
                      <CheckCircle2 className="w-3 h-3" /> Move Now
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateFarm((f) => ({ ...f, plannedMoves: (f.plannedMoves ?? []).filter((x) => x.id !== pm.id) }))}
                      className="text-neutral-400 hover:text-red-600 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Seasonal Feed Budget & Carrying Capacity Calculator */}
      <div className="ftf-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-lg text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#c8892f]" /> Seasonal Feed Budget &amp; Carrying Capacity
            </h3>
            <p className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">
              Balance pasture dry matter supply against herd demand ({Math.round(totalDse)} DSE across {totalGrazableHa.toFixed(1)} grazable ha).
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {SEASON_PRESETS.map((pr) => (
              <button
                key={pr.label}
                type="button"
                onClick={() => setGrowthRate(String(pr.growthKgHaDay))}
                className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#f5efe3] dark:bg-[#1a2821] text-[#1f3a2e] dark:text-[#c7d9cc] border border-[#dfd5c2] dark:border-[#2d4237] hover:border-[#c8892f]"
              >
                {pr.label} ({pr.growthKgHaDay} kg/ha/d)
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-[#4c4840] dark:text-[#b6c6ba] mb-1">Avg Farm Cover (kg DM/ha)</label>
            <input type="number" className="ftf-input" value={avgCover} onChange={(e) => setAvgCover(e.target.value)} />
          </div>
          <div>
            <label className="block font-semibold text-[#4c4840] dark:text-[#b6c6ba] mb-1">Target Residual Armour (kg DM/ha)</label>
            <input type="number" className="ftf-input" value={targetResidual} onChange={(e) => setTargetResidual(e.target.value)} />
          </div>
          <div>
            <label className="block font-semibold text-[#4c4840] dark:text-[#b6c6ba] mb-1">Pasture Growth Rate (kg DM/ha/day)</label>
            <input type="number" className="ftf-input" value={growthRate} onChange={(e) => setGrowthRate(e.target.value)} />
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#ebe2d0] dark:border-[#2a3e34] p-3.5">
            <div className="text-[#6e6a60] dark:text-[#9eb0a3]">Herd Daily Demand</div>
            <div className="text-xl font-display font-bold text-[#1f3a2e] dark:text-[#eef3ec] mt-0.5">
              {Math.round(dailyHerdDemandKg).toLocaleString()} kg DM/d
            </div>
            <div className="text-[11px] text-[#7c7669] dark:text-[#84998b]">{totalHead} hd · {Math.round(totalDse)} DSE</div>
          </div>

          <div className="rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#ebe2d0] dark:border-[#2a3e34] p-3.5">
            <div className="text-[#6e6a60] dark:text-[#9eb0a3]">Daily Pasture Growth</div>
            <div className="text-xl font-display font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
              {Math.round(dailyPastureGrowthKg).toLocaleString()} kg DM/d
            </div>
            <div className="text-[11px] text-[#7c7669] dark:text-[#84998b]">
              Balance: {netDailyBalanceKg >= 0 ? "+" : ""}{Math.round(netDailyBalanceKg).toLocaleString()} kg/d
            </div>
          </div>

          <div className="rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#ebe2d0] dark:border-[#2a3e34] p-3.5">
            <div className="text-[#6e6a60] dark:text-[#9eb0a3]">Feed Wedge Ahead</div>
            <div className="text-xl font-display font-bold text-[#c8892f] dark:text-[#e2a94c] mt-0.5">
              {daysOfFeedAhead >= 365 ? "Surplus (365+d)" : `${daysOfFeedAhead} days`}
            </div>
            <div className="text-[11px] text-[#7c7669] dark:text-[#84998b]">
              {Math.round(availableStandingKg).toLocaleString()} kg standing above residual
            </div>
          </div>

          <div className="rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#ebe2d0] dark:border-[#2a3e34] p-3.5">
            <div className="text-[#6e6a60] dark:text-[#9eb0a3] flex items-center gap-1">
              <Sprout className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" /> Sustainable Capacity
            </div>
            <div className="text-xl font-display font-bold text-[#1f3a2e] dark:text-[#eef3ec] mt-0.5">
              {sustainableDse.toLocaleString()} DSE
            </div>
            <div className="text-[11px] text-[#7c7669] dark:text-[#84998b]">
              ≈ {Math.round(sustainableDse / 10)} adult cattle at current growth
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
