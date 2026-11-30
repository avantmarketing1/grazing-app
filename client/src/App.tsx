import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Cloud,
  CloudOff,
  DatabaseBackup,
  DollarSign,
  Download,
  ExternalLink,
  FolderPlus,
  HeartHandshake,
  LayoutDashboard,
  Loader2,
  LogOut,
  Map as MapIcon,
  Moon,
  RefreshCw,
  Sun,
  Syringe,
  Trash2,
  Truck,
  Users,
  Wheat,
} from "lucide-react";
import { api, clearClientSession, saveClientSession } from "./api";
import { AuthGate, EntitlementGate } from "./components/AuthGate";
import { BiosecurityWelfareView, BusinessAndRainfallView } from "./components/BiosecurityWelfareAndBusinessViews";
import { DashboardView } from "./components/DashboardView";
import { DispatchAndNlisView } from "./components/DispatchAndNlisView";
import { GrazingChartView } from "./components/GrazingChartView";
import { GrazingMapView } from "./components/GrazingMapView";
import { HerdAndMobsView } from "./components/HerdAndMobsView";
import { AnimalTreatmentsView, FeedAndPastureView } from "./components/TreatmentsAndFeedViews";
import { evaluateLpaAuditReadiness, makeStarterFarm } from "./engine/lpaEngine";
import { useTheme } from "./hooks/useTheme";
import type { AppTab, GrazingFarm, LandownerPropertySeed, LandownerUser, UserEntitlement } from "./types";
import { offlineStore } from "./utils/offlineStore";
import { exportFarmJsonBackup, exportLpaAuditBinderPdf } from "./utils/pdfExport";

const NAV_TABS: Array<{ key: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: "dashboard", label: "Dashboard & LPA", icon: LayoutDashboard },
  { key: "map", label: "Grazing Map (E1)", icon: MapIcon },
  { key: "grazing_chart", label: "Grazing Chart", icon: Calendar },
  { key: "herd", label: "Herd & NLIS", icon: Users },
  { key: "treatments", label: "Treatments (E2)", icon: Syringe },
  { key: "feed_pasture", label: "Feed & Pasture (E3)", icon: Wheat },
  { key: "dispatch_nlis", label: "Dispatch & NLIS (E4-5)", icon: Truck },
  { key: "biosecurity_welfare", label: "Biosec & Welfare (E6-7)", icon: HeartHandshake },
  { key: "business", label: "Business & Rain", icon: DollarSign },
];

export default function App() {
  const { isDark, toggleTheme } = useTheme();
  const [user, setUser] = useState<LandownerUser | null>(null);
  const [entitlement, setEntitlement] = useState<UserEntitlement | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [farms, setFarms] = useState<GrazingFarm[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const [tab, setTab] = useState<AppTab>("dashboard");
  const [syncState, setSyncState] = useState<"idle" | "saving" | "saved" | "offline">("idle");
  const [isOnline, setIsOnline] = useState<boolean>(() => (typeof navigator !== "undefined" ? navigator.onLine : true));
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const farmsRef = useRef<GrazingFarm[]>(farms);
  farmsRef.current = farms;

  const flash = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3800);
  }, []);

  const flushOfflineQueue = useCallback(
    async (u: LandownerUser, currentFarms: GrazingFarm[]) => {
      const dirtyIds = await offlineStore.getDirtyFarmIds(u.id);
      if (dirtyIds.length === 0) {
        setPendingSyncCount(0);
        return;
      }
      setSyncState("saving");
      let synced = 0;
      for (const fid of dirtyIds) {
        const target = currentFarms.find((f) => f.id === fid);
        if (!target) {
          await offlineStore.clearFarmDirty(u.id, fid);
          continue;
        }
        try {
          const res = await api.saveFarm(target);
          if (res.gateToken && !target.gateToken) {
            setFarms((prev) => prev.map((x) => (x.id === fid ? { ...x, gateToken: res.gateToken } : x)));
          }
          await offlineStore.clearFarmDirty(u.id, fid);
          synced++;
        } catch {
          setSyncState("offline");
          break;
        }
      }
      const remaining = await offlineStore.getDirtyFarmIds(u.id);
      setPendingSyncCount(remaining.length);
      if (remaining.length === 0) {
        setSyncState("saved");
        if (synced > 0) flash(`Synced ${synced} offline yard change(s) to cloud!`);
      }
    },
    [flash],
  );

  const loadFarmsForUser = useCallback(
    async (u: LandownerUser, propertySeed?: LandownerPropertySeed | null) => {
      await offlineStore.saveUser(u);
      const cachedFarms = await offlineStore.loadFarms(u.id);
      const dirtyIds = await offlineStore.getDirtyFarmIds(u.id);
      setPendingSyncCount(dirtyIds.length);

      try {
        const res = await api.listFarms();
        if (res.farms.length > 0) {
          // Preserve any locally-dirty farms that haven't pushed yet
          const dirtySet = new Set(dirtyIds);
          const merged = res.farms.map((remote) => {
            const local = cachedFarms?.find((c) => c.id === remote.id);
            const base = makeStarterFarm(u.name);
            if (local && dirtySet.has(remote.id)) {
              return { ...base, ...local, gateToken: remote.gateToken || local.gateToken, visitorLogs: remote.visitorLogs || local.visitorLogs };
            }
            return { ...base, ...remote };
          });
          setFarms(merged);
          setActiveId(merged[0].id);
          await offlineStore.saveFarms(u.id, merged);
          if (dirtyIds.length > 0) {
            flushOfflineQueue(u, merged);
          }
        } else {
          const baseStarter = cachedFarms?.[0] ?? makeStarterFarm(u.name);
          const starter: GrazingFarm =
            propertySeed && propertySeed.lat != null && propertySeed.lng != null
              ? {
                  ...baseStarter,
                  centerLat: propertySeed.lat,
                  centerLng: propertySeed.lng,
                  address: propertySeed.address || baseStarter.address,
                  lotDp: propertySeed.lotDp || baseStarter.lotDp,
                  propertyBoundaryRings:
                    propertySeed.boundaryRings?.length > 0 ? propertySeed.boundaryRings : baseStarter.propertyBoundaryRings,
                  mappedCreeks:
                    propertySeed.mappedCreeks?.length > 0 ? propertySeed.mappedCreeks : baseStarter.mappedCreeks,
                }
              : baseStarter;
          const saved = await api.saveFarm(starter).catch(() => null);
          const ready = saved?.gateToken ? { ...starter, gateToken: saved.gateToken } : starter;
          setFarms([ready]);
          setActiveId(ready.id);
          await offlineStore.saveFarms(u.id, [ready]);
        }
      } catch {
        // Offline Yard Mode fallback — load full farm snapshot from IndexedDB!
        if (cachedFarms && cachedFarms.length > 0) {
          setFarms(cachedFarms);
          setActiveId(cachedFarms[0].id);
          setSyncState("offline");
        } else {
          const starter = makeStarterFarm(u.name);
          setFarms([starter]);
          setActiveId(starter.id);
          setSyncState("offline");
        }
      }
    },
    [flushOfflineQueue],
  );

  // Track browser online/offline transitions & auto-sync yard queue on reconnect
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      if (user) {
        flushOfflineQueue(user, farmsRef.current);
      }
    };
    const onOffline = () => {
      setIsOnline(false);
      setSyncState("offline");
      flash("Offline Yard Mode active — changes save locally and auto-sync in reception.");
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [user, flushOfflineQueue, flash]);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.me();
        if (res.authenticated && res.user) {
          if (res.token) saveClientSession(res.token, res.user);
          setUser(res.user);
          setEntitlement(res.entitlement ?? null);
          if (!res.entitlement || res.entitlement.allowed) {
            await loadFarmsForUser(res.user, res.property ?? null);
          }
        } else {
          clearClientSession();
          setUser(null);
          setEntitlement(null);
        }
      } catch {
        // Network error while offline in the yards? Restore cached user & farms from IndexedDB!
        if (!navigator.onLine) {
          const cachedUser = await offlineStore.loadUser();
          if (cachedUser) {
            setUser(cachedUser);
            await loadFarmsForUser(cachedUser);
          }
        }
      } finally {
        setAuthLoading(false);
      }
    })();
  }, [loadFarmsForUser]);

  const activeFarm = useMemo(
    () => farms.find((f) => f.id === activeId) ?? farms[0] ?? null,
    [farms, activeId],
  );

  const audit = useMemo(
    () => (activeFarm ? evaluateLpaAuditReadiness(activeFarm) : null),
    [activeFarm],
  );

  const updateFarm = useCallback(
    (updater: (f: GrazingFarm) => GrazingFarm) => {
      setFarms((prev) => {
        const target = prev.find((x) => x.id === activeId) ?? prev[0];
        if (!target) return prev;
        const nextFarm = { ...updater(target), updatedAt: new Date().toISOString() };
        const nextAll = prev.map((x) => (x.id === nextFarm.id ? nextFarm : x));

        if (user) {
          // Immediately persist to IndexedDB so zero data is lost even if browser closes offline in the yards
          offlineStore.saveFarms(user.id, nextAll);
          offlineStore.markFarmDirty(user.id, nextFarm.id).then((d) => setPendingSyncCount(d.length));
        }

        if (!navigator.onLine) {
          setSyncState("offline");
        } else {
          setSyncState("saving");
          if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
          saveTimerRef.current = setTimeout(async () => {
            try {
              const res = await api.saveFarm(nextFarm);
              if (res.gateToken && !nextFarm.gateToken) {
                setFarms((cur) => cur.map((x) => (x.id === nextFarm.id ? { ...x, gateToken: res.gateToken } : x)));
              }
              if (user) {
                const rem = await offlineStore.clearFarmDirty(user.id, nextFarm.id);
                setPendingSyncCount(rem.length);
              }
              setSyncState("saved");
            } catch {
              setSyncState("offline");
            }
          }, 700);
        }
        return nextAll;
      });
    },
    [activeId, user],
  );

  const handleNewFarm = async () => {
    if (!user) return;
    const nf = makeStarterFarm(user.name);
    nf.name = `Property ${farms.length + 1}`;
    const next = [nf, ...farms];
    setFarms(next);
    setActiveId(nf.id);
    await offlineStore.saveFarms(user.id, next);
    try {
      const res = await api.saveFarm(nf);
      if (res.gateToken) {
        setFarms((cur) => cur.map((x) => (x.id === nf.id ? { ...x, gateToken: res.gateToken } : x)));
      }
    } catch {
      const rem = await offlineStore.markFarmDirty(user.id, nf.id);
      setPendingSyncCount(rem.length);
    }
    flash(`Created "${nf.name}"`);
  };

  const handleDeleteFarm = async () => {
    if (!user || !activeFarm || farms.length <= 1) return;
    const label = activeFarm.pic ? `${activeFarm.name} (PIC ${activeFarm.pic})` : activeFarm.name;
    if (!window.confirm(`Delete property "${label}" and all its paddocks, herd records, and gate logs? This cannot be undone.`)) {
      return;
    }
    const targetId = activeFarm.id;
    const remaining = farms.filter((f) => f.id !== targetId);
    setFarms(remaining);
    setActiveId(remaining[0]?.id ?? "");
    await offlineStore.saveFarms(user.id, remaining);
    const remDirty = await offlineStore.clearFarmDirty(user.id, targetId);
    setPendingSyncCount(remDirty.length);
    try {
      await api.deleteFarm(targetId);
      flash(`Deleted "${activeFarm.name}".`);
    } catch {
      flash(`Removed "${activeFarm.name}" locally — reconnect to complete cloud deletion.`);
    }
  };

  const handleExportPdf = async () => {
    if (!activeFarm || !audit || exportingPdf) return;
    setExportingPdf(true);
    try {
      await exportLpaAuditBinderPdf(activeFarm, audit);
      flash("Downloaded LPA Audit Binder PDF with Satellite Property Map!");
    } catch (err) {
      flash(`PDF error: ${(err as Error).message}`);
    } finally {
      setExportingPdf(false);
    }
  };

  const handleLogout = async () => {
    await api.logout();
    setUser(null);
    setEntitlement(null);
    setFarms([]);
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#fbf8f2] dark:bg-[#0d1411] text-[#1f3a2e] dark:text-[#e8eee6] gap-2 text-sm font-medium">
        <Loader2 className="w-5 h-5 animate-spin text-[#c8892f]" /> Checking Field to Forest Landowner Account…
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        isDark={isDark}
        onToggleTheme={toggleTheme}
        onAuthenticated={async (u, ent, prop) => {
          setUser(u);
          setEntitlement(ent ?? null);
          if (!ent || ent.allowed) {
            await loadFarmsForUser(u, prop ?? null);
          }
        }}
      />
    );
  }

  if (entitlement && (!entitlement.emailVerified || !entitlement.onboardingComplete || !entitlement.allowed)) {
    return (
      <EntitlementGate
        user={user}
        entitlement={entitlement}
        onRefresh={async () => {
          const res = await api.me();
          if (res.authenticated && res.user) {
            setEntitlement(res.entitlement ?? null);
            if (!res.entitlement || res.entitlement.allowed) {
              await loadFarmsForUser(res.user, res.property ?? null);
            }
          }
        }}
        onLogout={handleLogout}
      />
    );
  }

  if (!activeFarm || !audit) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#fbf8f2] dark:bg-[#0d1411] text-[#1f3a2e] dark:text-[#e8eee6] gap-2 text-sm font-medium">
        <Loader2 className="w-5 h-5 animate-spin text-[#c8892f]" /> Loading your property…
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#fbf8f2] dark:bg-[#0d1411]">
      {/* Unified Top Header */}
      <header className="sticky top-0 z-30 bg-[#1f3a2e] dark:bg-[#111c17] text-[#fbf8f2] border-b border-white/10 dark:border-[#24362d] shadow-sm">
        <div className="max-w-[1540px] mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img src="/grazing/app/icon.svg" alt="" className="w-8 h-8 rounded-xl" />
            <div>
              <div className="font-display font-semibold text-base leading-tight">Grazing &amp; LPA OS</div>
              <div className="text-[11px] text-[#b9cbbd]">Field to Forest Farm · LPA Standards &amp; Rotational Grazing</div>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            {/* Live Offline-First Yard Mode Indicator */}
            {!isOnline || syncState === "offline" || pendingSyncCount > 0 ? (
              <button
                type="button"
                onClick={() => user && flushOfflineQueue(user, farms)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/40 font-semibold"
                title="Offline Yard Mode: saved in IndexedDB — click to sync now when in signal"
              >
                {!isOnline ? <CloudOff className="w-3.5 h-3.5" /> : <RefreshCw className="w-3.5 h-3.5" />}
                {!isOnline ? "Yard Offline" : "Sync Pending"}
                {pendingSyncCount > 0 ? ` (${pendingSyncCount})` : ""}
              </button>
            ) : (
              <span className="hidden lg:inline-flex items-center gap-1 text-[#c5d6c8]">
                <Cloud className="w-3.5 h-3.5" />
                {syncState === "saving" ? "Saving…" : "Synced"}
              </span>
            )}

            <button
              type="button"
              disabled={exportingPdf}
              onClick={handleExportPdf}
              className="ftf-btn ftf-btn-ochre !py-1.5 !px-3.5 !text-xs disabled:opacity-45"
            >
              {exportingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              {exportingPdf ? "Building PDF…" : "LPA Audit PDF"}
            </button>
            <button
              type="button"
              onClick={() => exportFarmJsonBackup(activeFarm)}
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-[#fbf8f2] font-medium"
              title="Download full JSON backup of all farm & LPA records"
            >
              <DatabaseBackup className="w-3.5 h-3.5" /> Backup
            </button>
            <a
              href="https://fieldtoforestfarm.com.au/permaculture/app"
              className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-[#fbf8f2] font-medium"
              title="Same unified Field to Forest login"
            >
              Canopy <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="https://fieldtoforestfarm.com.au/rainforest/app"
              className="hidden xl:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-[#fbf8f2] font-medium"
              title="Same unified Field to Forest login"
            >
              Regen <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="/billing?next=/grazing/app"
              className="hidden lg:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-[#e2b46b] font-medium"
              title="Manage your Field to Forest Ecosystem Membership"
            >
              Membership
            </a>
            <button
              type="button"
              onClick={toggleTheme}
              className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-[#e2b46b] transition"
              title={isDark ? "Switch to light mode" : "Switch to dark mode"}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-[#e7b4b4]"
              title={`Sign out (${user.email})`}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Module Navigation Bar */}
        <div className="border-t border-white/10 bg-[#182f25] dark:bg-[#0e1813]">
          <div className="max-w-[1540px] mx-auto px-3 py-1.5 flex items-center gap-1 overflow-x-auto text-xs font-semibold">
            {NAV_TABS.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`px-3 py-1.5 rounded-full inline-flex items-center gap-1.5 whitespace-nowrap transition ${
                  tab === key
                    ? "bg-[#fbf8f2] text-[#1f3a2e] dark:bg-[#2f684e] dark:text-white"
                    : "text-[#dce6de] hover:bg-white/10"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {entitlement?.tier === "trial" && entitlement.allowed ? (
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-1.5 text-center text-xs text-[#1f3a2e] dark:text-[#f5efe3] flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          <span>
            <strong>30-Day Free Trial</strong> · {entitlement.trialDaysLeft ?? 1}{" "}
            {(entitlement.trialDaysLeft ?? 1) === 1 ? "day" : "days"} left across all 3 Field to Forest apps
          </span>
          <a href="/billing?next=/grazing/app" className="font-bold text-[#c8892f] dark:text-[#e2a94c] underline underline-offset-2">
            Upgrade ($20 AUD/mo) →
          </a>
        </div>
      ) : null}

      {/* Property / PIC / LPA Identification Bar */}
      <div className="bg-[#f5efe3] dark:bg-[#131e19] border-b border-[#e4dac5] dark:border-[#24362d]">
        <div className="max-w-[1540px] mx-auto px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={activeFarm.id}
              onChange={(e) => setActiveId(e.target.value)}
              className="rounded-lg border border-[#d5cab4] dark:border-[#2f453a] bg-white dark:bg-[#1a2821] px-2.5 py-1.5 font-semibold text-[#1f3a2e] dark:text-[#eef3ec]"
            >
              {farms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            <input
              value={activeFarm.name}
              onChange={(e) => updateFarm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Property Name"
              className="rounded-lg border border-[#d5cab4] dark:border-[#2f453a] bg-white dark:bg-[#1a2821] px-2.5 py-1.5 font-medium text-[#22211d] dark:text-[#eef3ec] w-40"
            />
            <input
              value={activeFarm.pic}
              onChange={(e) => updateFarm((f) => ({ ...f, pic: e.target.value.toUpperCase() }))}
              placeholder="PIC (e.g. NJ248012)"
              className="rounded-lg border border-[#d5cab4] dark:border-[#2f453a] bg-white dark:bg-[#1a2821] px-2.5 py-1.5 font-mono-code uppercase text-[#22211d] dark:text-[#eef3ec] w-36"
            />
            <input
              value={activeFarm.lpaNumber}
              onChange={(e) => updateFarm((f) => ({ ...f, lpaNumber: e.target.value }))}
              placeholder="LPA Accreditation #"
              className="rounded-lg border border-[#d5cab4] dark:border-[#2f453a] bg-white dark:bg-[#1a2821] px-2.5 py-1.5 font-mono-code text-[#22211d] dark:text-[#eef3ec] w-36"
            />
            <input
              value={activeFarm.address}
              onChange={(e) => updateFarm((f) => ({ ...f, address: e.target.value }))}
              placeholder="Farm Address (e.g. 123 Road, Town NSW)"
              title="Property street / road address (shown on Gate Sign-In Form & LPA Audit PDF)"
              className="rounded-lg border border-[#d5cab4] dark:border-[#2f453a] bg-white dark:bg-[#1a2821] px-2.5 py-1.5 text-[#22211d] dark:text-[#eef3ec] w-56 sm:w-64"
            />
            <button
              type="button"
              onClick={handleNewFarm}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#d5cab4] dark:border-[#2f453a] bg-white dark:bg-[#1a2821] hover:bg-[#fbf8f2] dark:hover:bg-[#23352c] font-semibold text-[#1f3a2e] dark:text-[#dce7de]"
              title="Add another property / PIC"
            >
              <FolderPlus className="w-3.5 h-3.5" /> + PIC
            </button>
            {farms.length > 1 ? (
              <button
                type="button"
                onClick={handleDeleteFarm}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/60 font-semibold text-red-700 dark:text-red-300"
                title={`Delete currently selected property "${activeFarm.name}"`}
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete PIC
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[#1f3a2e] dark:text-[#dce7de] font-semibold">
            <span>LPA {audit.overallScorePct}%</span>
            <span className="opacity-50">·</span>
            <span>{audit.totalHead} head</span>
            <span className="opacity-50">·</span>
            <span>{audit.totalGrazableHa.toFixed(1)} ha</span>
            <span className="opacity-50">·</span>
            <span className="text-[#ab711f] dark:text-[#e2a94c]">{audit.farmStockingRateDseHa.toFixed(1)} DSE/ha</span>
          </div>
        </div>
      </div>

      {/* Main Workspace */}
      <main className="flex-1 max-w-[1540px] w-full mx-auto p-4">
        {tab === "dashboard" ? (
          <DashboardView
            farm={activeFarm}
            audit={audit}
            exportingPdf={exportingPdf}
            onNavigate={setTab}
            onExportAuditPdf={handleExportPdf}
          />
        ) : null}
        {tab === "map" ? <GrazingMapView farm={activeFarm} onUpdateFarm={updateFarm} onFlash={flash} /> : null}
        {tab === "grazing_chart" ? <GrazingChartView farm={activeFarm} onUpdateFarm={updateFarm} onFlash={flash} /> : null}
        {tab === "herd" ? <HerdAndMobsView farm={activeFarm} onUpdateFarm={updateFarm} onFlash={flash} /> : null}
        {tab === "treatments" ? <AnimalTreatmentsView farm={activeFarm} onUpdateFarm={updateFarm} onFlash={flash} /> : null}
        {tab === "feed_pasture" ? <FeedAndPastureView farm={activeFarm} onUpdateFarm={updateFarm} onFlash={flash} /> : null}
        {tab === "dispatch_nlis" ? <DispatchAndNlisView farm={activeFarm} onUpdateFarm={updateFarm} onFlash={flash} /> : null}
        {tab === "biosecurity_welfare" ? <BiosecurityWelfareView farm={activeFarm} onUpdateFarm={updateFarm} onFlash={flash} /> : null}
        {tab === "business" ? (
          <BusinessAndRainfallView farm={activeFarm} audit={audit} isDark={isDark} onUpdateFarm={updateFarm} onFlash={flash} />
        ) : null}
      </main>

      {toast ? (
        <div className="fixed bottom-5 right-5 z-50 bg-[#1f3a2e] dark:bg-[#162b21] text-[#fbf8f2] px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-2 text-xs font-semibold border border-[#c8892f]/40">
          <CheckCircle2 className="w-4 h-4 text-[#e2b46b]" />
          {toast}
        </div>
      ) : null}
    </div>
  );
}
