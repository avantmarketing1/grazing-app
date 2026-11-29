import type {
  AnimalTreatmentRecord,
  CattleClass,
  CattleMob,
  GrazingFarm,
  LivestockTransaction,
  PaddockZone,
  PastureTreatmentRecord,
} from "../types";

export const CATTLE_CLASS_META: Record<CattleClass, { label: string; defaultDse: number; defaultKg: number }> = {
  breeders_dry: { label: "Dry Cows / Breeders", defaultDse: 8, defaultKg: 500 },
  cows_with_calves: { label: "Cows & Calves", defaultDse: 15, defaultKg: 580 },
  heifers: { label: "Heifers (Growing)", defaultDse: 7, defaultKg: 340 },
  steers_growers: { label: "Steers / Growers", defaultDse: 8, defaultKg: 400 },
  weaners: { label: "Weaners", defaultDse: 5, defaultKg: 230 },
  bulls: { label: "Bulls", defaultDse: 12, defaultKg: 750 },
  trade_mixed: { label: "Mixed / Trade Cattle", defaultDse: 9, defaultKg: 420 },
};

export const MAP_ZONE_META = {
  paddock: { label: "Grazing Paddock / Cell", color: "#2f6b4f", desc: "Rotational grazing cell tracked for rest days & DSE/ha" },
  risk_hazard: { label: "LPA Element 1 Risk / Hazard", color: "#dc2626", desc: "Old dip, rubbish tip, chemical shed, or spray drift exclusion" },
  riparian_buffer: { label: "Riparian / Big Scrub Buffer", color: "#0f766e", desc: "Fenced creek corridor or native rainforest exclusion zone" },
  yards_water: { label: "Yards / Water / Laneway", color: "#2563eb", desc: "Cattle yards, handling facilities, water troughs or laneway" },
} as const;

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysIso(dateIso: string, days: number): string {
  if (!dateIso) return todayIso();
  const d = new Date(`${dateIso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return todayIso();
  d.setUTCDate(d.getUTCDate() + Math.max(0, Math.round(days)));
  return d.toISOString().slice(0, 10);
}

export function daysBetween(startIso: string, endIso: string = todayIso()): number {
  const a = new Date(`${startIso.slice(0, 10)}T00:00:00Z`).getTime();
  const b = new Date(`${endIso.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86400000));
}

export function isFutureDate(iso: string | null | undefined, refDate = todayIso()): boolean {
  if (!iso) return false;
  return iso.slice(0, 10) > refDate;
}

/** Geodesic polygon area (m²), perimeter (m), and centroid for lat/lng rings */
export function computePolygonMetrics(coords: Array<[number, number]>): {
  areaM2: number;
  perimeterM: number;
  centroid: [number, number];
} {
  if (coords.length < 3) return { areaM2: 0, perimeterM: 0, centroid: [0, 0] };
  const avgLat = coords.reduce((s, c) => s + c[0], 0) / coords.length;
  const avgLng = coords.reduce((s, c) => s + c[1], 0) / coords.length;
  const mPerDegLat = 111132.92 - 559.82 * Math.cos((2 * avgLat * Math.PI) / 180);
  const mPerDegLng = 111412.84 * Math.cos((avgLat * Math.PI) / 180);

  const pts = coords.map(([lat, lng]) => [(lng - avgLng) * mPerDegLng, (lat - avgLat) * mPerDegLat]);
  let area = 0;
  let perim = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    area += x1 * y2 - x2 * y1;
    perim += Math.hypot(x2 - x1, y2 - y1);
  }
  return {
    areaM2: Math.round(Math.abs(area) / 2),
    perimeterM: Math.round(perim),
    centroid: [Number(avgLat.toFixed(6)), Number(avgLng.toFixed(6))],
  };
}

export interface PaddockLiveStatus {
  paddock: PaddockZone;
  areaHa: number;
  activeMobs: CattleMob[];
  totalHead: number;
  totalDse: number;
  dsePerHa: number;
  daysGrazing: number;
  daysRested: number | null;
  lastGrazedOut: string | null;
  activeChemicalHold: PastureTreatmentRecord | null;
  status: "grazing" | "ready" | "recovering" | "chemical_hold" | "non_grazing";
  statusLabel: string;
  mapColor: string;
}

export function getPaddockLiveStatus(farm: GrazingFarm, paddock: PaddockZone, refDate = todayIso()): PaddockLiveStatus {
  const areaHa = paddock.areaM2 / 10000;
  if (paddock.zoneType !== "paddock") {
    const meta = MAP_ZONE_META[paddock.zoneType];
    return {
      paddock,
      areaHa,
      activeMobs: [],
      totalHead: 0,
      totalDse: 0,
      dsePerHa: 0,
      daysGrazing: 0,
      daysRested: null,
      lastGrazedOut: null,
      activeChemicalHold: null,
      status: "non_grazing",
      statusLabel: meta.label,
      mapColor: meta.color,
    };
  }

  // Check Element 3 active pasture chemical grazing WHP / EAFI hold
  const activeChemicalHold =
    farm.pastureTreatments.find(
      (pt) =>
        pt.paddockId === paddock.id &&
        (isFutureDate(pt.safeToGrazeDate, refDate) || isFutureDate(pt.eafiClearDate, refDate)),
    ) ?? null;

  const activeMobs = farm.mobs.filter((m) => m.currentPaddockId === paddock.id && m.headCount > 0);
  const totalHead = activeMobs.reduce((s, m) => s + m.headCount, 0);
  const totalDse = activeMobs.reduce((s, m) => s + m.headCount * m.dsePerHead, 0);
  const dsePerHa = areaHa > 0 ? totalDse / areaHa : 0;

  const earliestIn = activeMobs
    .map((m) => m.enteredCurrentPaddockDate)
    .filter(Boolean)
    .sort()[0];
  const daysGrazing = earliestIn ? Math.max(1, daysBetween(earliestIn, refDate)) : 0;

  // Past completed grazing moves on this paddock
  const pastMoves = farm.grazingMoves
    .filter((gm) => gm.paddockId === paddock.id && gm.dateOut)
    .sort((a, b) => (b.dateOut || "").localeCompare(a.dateOut || ""));
  const lastGrazedOut = pastMoves[0]?.dateOut ?? null;
  const daysRested = activeMobs.length > 0 ? 0 : lastGrazedOut ? daysBetween(lastGrazedOut, refDate) : null;

  if (activeChemicalHold) {
    return {
      paddock,
      areaHa,
      activeMobs,
      totalHead,
      totalDse,
      dsePerHa,
      daysGrazing,
      daysRested,
      lastGrazedOut,
      activeChemicalHold,
      status: "chemical_hold",
      statusLabel: `WHP Hold until ${activeChemicalHold.safeToGrazeDate}`,
      mapColor: "#dc2626",
    };
  }

  if (activeMobs.length > 0) {
    return {
      paddock,
      areaHa,
      activeMobs,
      totalHead,
      totalDse,
      dsePerHa,
      daysGrazing,
      daysRested: 0,
      lastGrazedOut,
      activeChemicalHold: null,
      status: "grazing",
      statusLabel: `Grazing (${totalHead} hd · Day ${daysGrazing})`,
      mapColor: "#2563eb",
    };
  }

  if (daysRested !== null && daysRested < paddock.targetRestDays) {
    return {
      paddock,
      areaHa,
      activeMobs: [],
      totalHead: 0,
      totalDse: 0,
      dsePerHa: 0,
      daysGrazing: 0,
      daysRested,
      lastGrazedOut,
      activeChemicalHold: null,
      status: "recovering",
      statusLabel: `Rest ${daysRested}/${paddock.targetRestDays}d`,
      mapColor: "#d97706",
    };
  }

  return {
    paddock,
    areaHa,
    activeMobs: [],
    totalHead: 0,
    totalDse: 0,
    dsePerHa: 0,
    daysGrazing: 0,
    daysRested,
    lastGrazedOut,
    activeChemicalHold: null,
    status: "ready",
    statusLabel: daysRested !== null ? `Ready (${daysRested}d rest)` : "Ready to Graze",
    mapColor: "#16a34a",
  };
}

export function getActiveTreatmentHolds(farm: GrazingFarm, refDate = todayIso()): AnimalTreatmentRecord[] {
  return farm.treatments.filter((t) => isFutureDate(t.whpClearDate, refDate) || isFutureDate(t.esiClearDate, refDate));
}

export function getMobTreatmentHolds(farm: GrazingFarm, mobId: string | null, refDate = todayIso()): AnimalTreatmentRecord[] {
  if (!mobId) return [];
  return getActiveTreatmentHolds(farm, refDate).filter((t) => t.mobId === mobId);
}

export function getPendingNlisTransfers(farm: GrazingFarm): LivestockTransaction[] {
  return farm.transactions.filter((tx) => tx.nlisStatus === "pending");
}

export interface LpaElementStatus {
  elementNumber: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  title: string;
  shortTitle: string;
  status: "ready" | "attention" | "action_needed";
  scorePct: number;
  summary: string;
  tab: "map" | "treatments" | "feed_pasture" | "dispatch_nlis" | "biosecurity_welfare";
}

export interface LpaAuditSummary {
  overallScorePct: number;
  elements: LpaElementStatus[];
  activeAnimalHolds: AnimalTreatmentRecord[];
  activePastureHolds: PastureTreatmentRecord[];
  pendingNlis: LivestockTransaction[];
  totalGrazableHa: number;
  totalHead: number;
  totalDse: number;
  farmStockingRateDseHa: number;
  totalSalesNetAud: number;
  totalExpensesAud: number;
  grossMarginAud: number;
  rainfall12mMm: number;
}

export function evaluateLpaAuditReadiness(farm: GrazingFarm, refDate = todayIso()): LpaAuditSummary {
  const activeAnimalHolds = getActiveTreatmentHolds(farm, refDate);
  const activePastureHolds = farm.pastureTreatments.filter(
    (pt) => isFutureDate(pt.safeToGrazeDate, refDate) || isFutureDate(pt.eafiClearDate, refDate),
  );
  const pendingNlis = getPendingNlisTransfers(farm);

  const grazingPaddocks = farm.paddocks.filter((p) => p.zoneType === "paddock");
  const totalGrazableHa = grazingPaddocks.reduce((s, p) => s + p.areaM2 / 10000, 0);
  const totalHead = farm.mobs.reduce((s, m) => s + m.headCount, 0);
  const totalDse = farm.mobs.reduce((s, m) => s + m.headCount * m.dsePerHead, 0);
  const farmStockingRateDseHa = totalGrazableHa > 0 ? totalDse / totalGrazableHa : 0;

  // Element 1: Property Risk Assessment
  const hasPic = farm.pic.trim().length >= 6;
  const hasMap = farm.paddocks.length > 0;
  const hasRiskReg = farm.propertyRisks.length > 0;
  const openHighRisks = farm.propertyRisks.filter((r) => r.status === "action_required" && r.riskLevel === "high").length;
  const el1Score = (hasPic ? 35 : 0) + (hasMap ? 30 : 0) + (hasRiskReg ? 35 : 0) - (openHighRisks > 0 ? 20 : 0);

  // Element 2: Safe & Responsible Animal Treatments
  const hasChemCabinet = farm.vetChemicals.length > 0;
  const allLocked = farm.vetChemicals.every((c) => c.lockedStorageVerified);
  const el2Score = (hasChemCabinet ? 50 : 30) + (allLocked ? 30 : 0) + (farm.treatments.length > 0 ? 20 : 15);

  // Element 3: Stock Foods, Fodder, Grain & Pasture Treatments
  const ramIssues = farm.stockFoods.filter((f) => !f.ramFreeVerified).length;
  const el3Score = ramIssues > 0 ? 40 : farm.stockFoods.length > 0 || farm.pastureTreatments.length > 0 ? 100 : 80;

  // Element 4: Preparation for Dispatch
  const badDispatch = farm.dispatches.filter((d) => !d.fitToLoadChecked || !d.whpEsiClearVerified).length;
  const el4Score = badDispatch > 0 ? 45 : farm.dispatches.length > 0 ? 100 : 85;

  // Element 5: Livestock Transactions & NLIS Movements
  const overdueNlis = pendingNlis.filter((t) => daysBetween(t.date, refDate) >= 2).length;
  const el5Score = overdueNlis > 0 ? 35 : pendingNlis.length > 0 ? 70 : hasPic ? 100 : 65;

  // Element 6: Biosecurity
  const bp = farm.biosecurityPlan;
  const bpRecent = bp.lastReviewedDate ? daysBetween(bp.lastReviewedDate, refDate) <= 365 : false;
  const el6Score =
    (bpRecent ? 40 : 10) +
    (bp.farmEntrySignage ? 20 : 0) +
    (bp.incomingHealthDeclarationRequired ? 20 : 0) +
    (farm.visitorLogs.length > 0 ? 20 : 10);

  // Element 7: Animal Welfare
  const wp = farm.welfarePlan;
  const wpRecent = wp.lastReviewedDate ? daysBetween(wp.lastReviewedDate, refDate) <= 365 : false;
  const hasTraining = farm.trainingRecords.length > 0;
  const el7Score = (wp.standardsCopyHeld ? 30 : 0) + (wpRecent ? 30 : 10) + (hasTraining ? 40 : 0);

  const toStatus = (score: number): "ready" | "attention" | "action_needed" =>
    score >= 85 ? "ready" : score >= 60 ? "attention" : "action_needed";

  const elements: LpaElementStatus[] = [
    {
      elementNumber: 1,
      title: "Element 1 · Property Risk Assessment",
      shortTitle: "Property Risk",
      status: toStatus(el1Score),
      scorePct: Math.max(0, Math.min(100, el1Score)),
      summary: !hasPic
        ? "Enter your 8-character PIC & draw your property map."
        : openHighRisks > 0
          ? `${openHighRisks} high-risk hazard(s) need control.`
          : `${farm.propertyRisks.length} risk item(s) documented & mapped.`,
      tab: "map",
    },
    {
      elementNumber: 2,
      title: "Element 2 · Safe & Responsible Animal Treatments",
      shortTitle: "Animal Treatments",
      status: toStatus(el2Score),
      scorePct: Math.max(0, Math.min(100, el2Score)),
      summary:
        activeAnimalHolds.length > 0
          ? `${activeAnimalHolds.length} active WHP/ESI hold(s) tracked.`
          : `${farm.vetChemicals.length} chemical(s) in cabinet · ${farm.treatments.length} treatment log(s).`,
      tab: "treatments",
    },
    {
      elementNumber: 3,
      title: "Element 3 · Stock Foods, Fodder & Pasture Treatments",
      shortTitle: "Feed & Pasture",
      status: toStatus(el3Score),
      scorePct: Math.max(0, Math.min(100, el3Score)),
      summary:
        ramIssues > 0
          ? `${ramIssues} stock food record(s) missing RAM-free check!`
          : activePastureHolds.length > 0
            ? `${activePastureHolds.length} paddock(s) locked on grazing WHP.`
            : `${farm.stockFoods.length} CVD/RAM feed log(s) · ${farm.pastureTreatments.length} spray log(s).`,
      tab: "feed_pasture",
    },
    {
      elementNumber: 4,
      title: "Element 4 · Preparation for Dispatch (Fit-to-Load)",
      shortTitle: "Dispatch & eNVD",
      status: toStatus(el4Score),
      scorePct: Math.max(0, Math.min(100, el4Score)),
      summary:
        badDispatch > 0
          ? `${badDispatch} consignment(s) missing Fit-to-Load or WHP clearance.`
          : `${farm.dispatches.length} NVD dispatch consignment(s) verified Fit-to-Load.`,
      tab: "dispatch_nlis",
    },
    {
      elementNumber: 5,
      title: "Element 5 · Livestock Transactions & NLIS Movements",
      shortTitle: "NLIS Movements",
      status: toStatus(el5Score),
      scorePct: Math.max(0, Math.min(100, el5Score)),
      summary:
        overdueNlis > 0
          ? `${overdueNlis} NLIS transfer(s) overdue (>48 hrs)!`
          : pendingNlis.length > 0
            ? `${pendingNlis.length} NLIS transfer(s) pending (48h rule).`
            : `${farm.transactions.length} movement(s) logged & reconciled.`,
      tab: "dispatch_nlis",
    },
    {
      elementNumber: 6,
      title: "Element 6 · On-Farm Biosecurity",
      shortTitle: "Biosecurity",
      status: toStatus(el6Score),
      scorePct: Math.max(0, Math.min(100, el6Score)),
      summary: bpRecent
        ? `Biosecurity plan reviewed ${bp.lastReviewedDate} · ${farm.visitorLogs.length} visitor log(s).`
        : "Review & date your annual On-Farm Biosecurity Plan.",
      tab: "biosecurity_welfare",
    },
    {
      elementNumber: 7,
      title: "Element 7 · Animal Welfare & Training",
      shortTitle: "Animal Welfare",
      status: toStatus(el7Score),
      scorePct: Math.max(0, Math.min(100, el7Score)),
      summary: hasTraining
        ? `${farm.trainingRecords.length} training cert(s) · ${farm.husbandryEvents.length} husbandry log(s).`
        : "Add your LPA Learning / Animal Welfare training record.",
      tab: "biosecurity_welfare",
    },
  ];

  const overallScorePct = Math.round(elements.reduce((s, e) => s + e.scorePct, 0) / elements.length);

  // Financials
  const totalSalesNetAud = farm.transactions
    .filter((t) => t.type === "sale")
    .reduce((s, t) => s + (t.priceAud || 0) - (t.agentFeesAud || 0) - (t.leviesFreightAud || 0), 0);
  const purchaseCostsAud = farm.transactions
    .filter((t) => t.type === "purchase")
    .reduce((s, t) => s + (t.priceAud || 0) + (t.agentFeesAud || 0) + (t.leviesFreightAud || 0), 0);
  const opExpensesAud = farm.expenses.reduce((s, e) => s + e.amountAud, 0);
  const totalExpensesAud = purchaseCostsAud + opExpensesAud;
  const grossMarginAud = totalSalesNetAud - totalExpensesAud;

  const yearAgo = addDaysIso(refDate, -365);
  const rainfall12mMm = Math.round(
    farm.rainfallLogs.filter((r) => r.date >= yearAgo).reduce((s, r) => s + r.mm, 0),
  );

  return {
    overallScorePct,
    elements,
    activeAnimalHolds,
    activePastureHolds,
    pendingNlis,
    totalGrazableHa,
    totalHead,
    totalDse,
    farmStockingRateDseHa,
    totalSalesNetAud,
    totalExpensesAud,
    grossMarginAud,
    rainfall12mMm,
  };
}

/** Merge multi-section Lot/DP polygons (e.g. split by a Crown road easement) into one outer boundary */
export function mergeSeveredParcelRings(rawRings: Array<Array<[number, number]>>): Array<[number, number]> {
  const cleaned = rawRings
    .map((ring) => {
      const pts = ring.slice();
      if (pts.length > 1) {
        const first = pts[0];
        const last = pts[pts.length - 1];
        if (Math.abs(first[0] - last[0]) < 1e-8 && Math.abs(first[1] - last[1]) < 1e-8) pts.pop();
      }
      if (pts.length < 3) return null;
      let area2 = 0;
      for (let i = 0; i < pts.length; i++) {
        const [y1, x1] = pts[i];
        const [y2, x2] = pts[(i + 1) % pts.length];
        area2 += x1 * y2 - x2 * y1;
      }
      if (area2 < 0) pts.reverse();
      return pts;
    })
    .filter((r): r is Array<[number, number]> => Boolean(r && r.length >= 3));

  if (cleaned.length === 0) return [];
  if (cleaned.length === 1) return [...cleaned[0], cleaned[0][0]];

  type TaggedPt = { poly: number; idx: number; lat: number; lng: number };
  const allPts: TaggedPt[] = [];
  cleaned.forEach((ring, poly) => ring.forEach(([lat, lng], idx) => allPts.push({ poly, idx, lat, lng })));
  allPts.sort((a, b) => (a.lng !== b.lng ? a.lng - b.lng : a.lat - b.lat));
  const cross = (o: TaggedPt, a: TaggedPt, b: TaggedPt) =>
    (a.lng - o.lng) * (b.lat - o.lat) - (a.lat - o.lat) * (b.lng - o.lng);

  const lower: TaggedPt[] = [];
  for (const p of allPts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: TaggedPt[] = [];
  for (let i = allPts.length - 1; i >= 0; i--) {
    const p = allPts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
  if (hull.length < 3) return [...cleaned[0], cleaned[0][0]];

  const hullIdxByPoly = new Map<number, Set<number>>();
  for (const h of hull) {
    let set = hullIdxByPoly.get(h.poly);
    if (!set) {
      set = new Set<number>();
      hullIdxByPoly.set(h.poly, set);
    }
    set.add(h.idx);
  }

  const merged: Array<[number, number]> = [];
  const pushPt = (pt: [number, number]) => {
    const prev = merged[merged.length - 1];
    if (!prev || Math.abs(prev[0] - pt[0]) > 1e-8 || Math.abs(prev[1] - pt[1]) > 1e-8) merged.push(pt);
  };

  for (let k = 0; k < hull.length; k++) {
    const cur = hull[k];
    const nxt = hull[(k + 1) % hull.length];
    pushPt([cur.lat, cur.lng]);
    if (cur.poly === nxt.poly) {
      const ring = cleaned[cur.poly];
      const polyHullSet = hullIdxByPoly.get(cur.poly);
      const n = ring.length;
      const walk: Array<[number, number]> = [];
      let idx = (cur.idx + 1) % n;
      let validArc = true;
      for (let steps = 0; steps < n; steps++) {
        if (idx === nxt.idx) break;
        if (polyHullSet?.has(idx)) {
          validArc = false;
          break;
        }
        walk.push(ring[idx]);
        idx = (idx + 1) % n;
      }
      if (validArc) {
        for (const pt of walk) pushPt(pt);
      }
    }
  }

  if (merged.length < 3) {
    const fallback = hull.map((h) => [h.lat, h.lng] as [number, number]);
    return [...fallback, fallback[0]];
  }
  return [...merged, merged[0]];
}

export function makeStarterFarm(ownerName: string): GrazingFarm {
  const today = todayIso();
  return {
    id: `farm_${crypto.randomUUID().slice(0, 10)}`,
    name: "My Grazing Property",
    pic: "",
    lpaNumber: "",
    lpaExpiryDate: "",
    lotDp: "",
    lga: "Lismore City",
    address: "",
    ownerName,
    centerLat: -28.765,
    centerLng: 153.285,
    paddocks: [],
    mobs: [],
    animals: [],
    grazingMoves: [],
    propertyRisks: [
      {
        id: `risk_${crypto.randomUUID().slice(0, 8)}`,
        title: "Chemical Storage Shed & Fuel Area",
        category: "persistent_chemical",
        riskLevel: "low",
        linkedZoneId: null,
        locationDesc: "Machinery shed (locked & fenced from livestock)",
        controlMeasure: "All veterinary & ag chemicals stored in locked cabinet inside stock-proof shed.",
        status: "controlled",
        lastReviewedDate: today,
      },
    ],
    vetChemicals: [],
    treatments: [],
    pastureTreatments: [],
    stockFoods: [],
    dispatches: [],
    transactions: [],
    biosecurityPlan: {
      lastReviewedDate: today,
      farmEntrySignage: true,
      visitorCleanDownRequired: true,
      incomingStockIsolationDays: 14,
      incomingHealthDeclarationRequired: true,
      boundaryFencesCheckedDate: today,
      feralAnimalControlNotes: "Monitor wild dogs, foxes & feral pigs; coordinate with Local Land Services.",
      weedHygieneNotes: "Inspect contractor machinery & imported hay for giant Parramatta grass, fireweed & lantana.",
      emergencyDiseaseContact: "EAD Watch Hotline: 1800 675 888",
    },
    visitorLogs: [],
    welfarePlan: {
      standardsCopyHeld: true,
      lastReviewedDate: today,
      lowStressHandlingProtocol: true,
      shadeAndWaterPlan: "Clean reticulated troughs checked daily; native silvopasture shade belts across ridges.",
      euthanasiaProtocol: "Humane destruction per Australian Animal Welfare Standards & Guidelines for Cattle by competent operator or veterinarian.",
      vetClinicContact: "Local District Veterinarian / LLS",
    },
    trainingRecords: [],
    husbandryEvents: [],
    expenses: [],
    rainfallLogs: [],
    updatedAt: new Date().toISOString(),
  };
}
