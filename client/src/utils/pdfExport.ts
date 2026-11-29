import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { getPaddockLiveStatus, mergeSeveredParcelRings, type LpaAuditSummary } from "../engine/lpaEngine";
import type { GrazingFarm } from "../types";

const FOREST: [number, number, number] = [31, 58, 46];
const OCHRE: [number, number, number] = [200, 137, 47];
const CREAM: [number, number, number] = [251, 248, 242];
const MUTED: [number, number, number] = [105, 100, 90];

function safeFilename(name: string): string {
  return (name || "lpa-audit-binder")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function lngToWorldX(lng: number, z: number): number {
  return ((lng + 180) / 360) * 256 * Math.pow(2, z);
}

function latToWorldY(lat: number, z: number): number {
  const sin = Math.sin((lat * Math.PI) / 180);
  const y = 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI);
  return y * 256 * Math.pow(2, z);
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = (hex || "#2f6b4f").replace("#", "");
  if (clean.length !== 6) return `rgba(47, 107, 79, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const tileCache = new Map<string, Promise<HTMLImageElement | null>>();
function loadTile(z: number, x: number, y: number): Promise<HTMLImageElement | null> {
  const key = `${z}/${x}/${y}`;
  const cached = tileCache.get(key);
  if (cached) return cached;
  const p = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = setTimeout(() => resolve(null), 7000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = `/grazing/app/api/map-tile/${z}/${x}/${y}`;
  });
  tileCache.set(key, p);
  return p;
}

function chooseNiceScaleMetres(rawMetres: number): number {
  const steps = [10, 20, 25, 50, 100, 150, 200, 250, 500, 1000, 2000, 5000];
  for (const s of steps) {
    if (s >= rawMetres) return s;
  }
  return 5000;
}

async function renderFarmSatelliteMapDataUrl(farm: GrazingFarm, widthPx: number, heightPx: number): Promise<string | null> {
  const validZones = farm.paddocks.filter((p) => p.coords.length >= 3);
  const rawBoundaryRings = (farm.propertyBoundaryRings ?? []).filter((r) => r.length >= 3);
  const boundaryRings = rawBoundaryRings.length > 1 ? [mergeSeveredParcelRings(rawBoundaryRings)] : rawBoundaryRings;
  if (validZones.length === 0 && boundaryRings.length === 0) return null;

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const z of validZones) {
    for (const [lat, lng] of z.coords) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }
  }
  for (const ring of boundaryRings) {
    for (const [lat, lng] of ring) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }
  }

  const latSpan = Math.max(0.0005, maxLat - minLat);
  const lngSpan = Math.max(0.0005, maxLng - minLng);
  minLat -= latSpan * 0.25;
  maxLat += latSpan * 0.25;
  minLng -= lngSpan * 0.25;
  maxLng += lngSpan * 0.25;

  let zoom = 18;
  for (let z = 18; z >= 12; z--) {
    const pxW = lngToWorldX(maxLng, z) - lngToWorldX(minLng, z);
    const pxH = latToWorldY(minLat, z) - latToWorldY(maxLat, z);
    if (pxW <= widthPx * 0.92 && pxH <= heightPx * 0.92) {
      zoom = z;
      break;
    }
    zoom = z;
  }

  const centerLat = (minLat + maxLat) / 2;
  const centerLng = (minLng + maxLng) / 2;
  const centerWX = lngToWorldX(centerLng, zoom);
  const centerWY = latToWorldY(centerLat, zoom);
  const originWX = centerWX - widthPx / 2;
  const originWY = centerWY - heightPx / 2;

  const canvas = document.createElement("canvas");
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#1a2f25";
  ctx.fillRect(0, 0, widthPx, heightPx);

  const minTX = Math.floor(originWX / 256);
  const maxTX = Math.floor((originWX + widthPx) / 256);
  const minTY = Math.floor(originWY / 256);
  const maxTY = Math.floor((originWY + heightPx) / 256);
  const maxIndex = Math.pow(2, zoom) - 1;

  const tileTasks: Array<{ tx: number; ty: number; promise: Promise<HTMLImageElement | null> }> = [];
  for (let tx = minTX; tx <= maxTX; tx++) {
    for (let ty = minTY; ty <= maxTY; ty++) {
      if (tx < 0 || ty < 0 || tx > maxIndex || ty > maxIndex) continue;
      tileTasks.push({ tx, ty, promise: loadTile(zoom, tx, ty) });
    }
  }
  const imgs = await Promise.all(tileTasks.map((t) => t.promise));
  for (let i = 0; i < tileTasks.length; i++) {
    const img = imgs[i];
    if (!img) continue;
    const drawX = Math.round(tileTasks[i].tx * 256 - originWX);
    const drawY = Math.round(tileTasks[i].ty * 256 - originWY);
    ctx.drawImage(img, drawX, drawY, 256, 256);
  }

  // Draw NSW Spatial Property Boundary rings (amber dashed) & Mapped Creeks (sky blue)
  for (const ring of boundaryRings) {
    const pts = ring.map(([lat, lng]) => [lngToWorldX(lng, zoom) - originWX, latToWorldY(lat, zoom) - originWY] as [number, number]);
    ctx.beginPath();
    pts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    ctx.setLineDash([10, 7]);
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const creek of farm.mappedCreeks ?? []) {
    if (creek.coords.length < 2) continue;
    const pts = creek.coords.map(([lat, lng]) => [lngToWorldX(lng, zoom) - originWX, latToWorldY(lat, zoom) - originWY] as [number, number]);
    ctx.beginPath();
    pts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.strokeStyle = creek.perenniality === "Perennial" ? "#0284c7" : "#38bdf8";
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  // Draw paddocks & LPA risk zones
  for (const p of validZones) {
    const st = getPaddockLiveStatus(farm, p);
    const pts = p.coords.map(([lat, lng]) => [lngToWorldX(lng, zoom) - originWX, latToWorldY(lat, zoom) - originWY] as [number, number]);

    ctx.beginPath();
    pts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();

    ctx.fillStyle = hexToRgba(st.mapColor, 0.3);
    ctx.fill();

    ctx.lineJoin = "round";
    ctx.setLineDash([]);
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 4;
    ctx.stroke();

    if (p.zoneType === "risk_hazard") ctx.setLineDash([8, 6]);
    ctx.strokeStyle = st.mapColor;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Pill labels
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  for (const p of validZones) {
    const st = getPaddockLiveStatus(farm, p);
    const cx = lngToWorldX(p.centroid[1], zoom) - originWX;
    const cy = latToWorldY(p.centroid[0], zoom) - originWY;
    if (cx < 20 || cx > widthPx - 20 || cy < 14 || cy > heightPx - 14) continue;

    const label =
      p.zoneType === "risk_hazard"
        ? `RISK: ${p.name}`
        : `${p.name} · ${st.areaHa.toFixed(1)} ha`;

    ctx.font = "700 13px Inter, Arial, sans-serif";
    const textW = ctx.measureText(label).width;
    const padX = 8;
    const boxW = textW + padX * 2;
    const boxH = 22;

    ctx.fillStyle = p.zoneType === "risk_hazard" ? "rgba(153, 27, 27, 0.92)" : "rgba(21, 40, 31, 0.88)";
    ctx.strokeStyle = p.zoneType === "risk_hazard" ? "rgba(252,165,165,0.9)" : "rgba(226, 180, 107, 0.9)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(cx - boxW / 2, cy - boxH / 2, boxW, boxH, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#fbf8f2";
    ctx.fillText(label, cx, cy + 0.5);
  }

  // North Arrow (top-right)
  const naX = widthPx - 36;
  const naY = 36;
  ctx.fillStyle = "rgba(21, 40, 31, 0.85)";
  ctx.beginPath();
  ctx.arc(naX, naY, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(226, 180, 107, 0.9)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "#fbf8f2";
  ctx.beginPath();
  ctx.moveTo(naX, naY - 12);
  ctx.lineTo(naX + 5.5, naY + 6);
  ctx.lineTo(naX, naY + 2);
  ctx.lineTo(naX - 5.5, naY + 6);
  ctx.closePath();
  ctx.fill();
  ctx.font = "700 9px Inter, Arial, sans-serif";
  ctx.fillStyle = "#e2b46b";
  ctx.fillText("N", naX, naY + 13);

  // Metric Scale Bar (bottom-left)
  const metresPerPx = (156543.03392 * Math.cos((centerLat * Math.PI) / 180)) / Math.pow(2, zoom);
  const niceM = chooseNiceScaleMetres(metresPerPx * 110);
  const barPx = Math.max(45, Math.min(200, Math.round(niceM / metresPerPx)));
  const sbX = 16;
  const sbY = heightPx - 28;
  ctx.fillStyle = "rgba(21, 40, 31, 0.85)";
  ctx.beginPath();
  ctx.roundRect(sbX - 8, sbY - 16, barPx + 16, 30, 6);
  ctx.fill();
  ctx.strokeStyle = "#fbf8f2";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(sbX, sbY + 4);
  ctx.lineTo(sbX, sbY + 8);
  ctx.lineTo(sbX + barPx, sbY + 8);
  ctx.lineTo(sbX + barPx, sbY + 4);
  ctx.stroke();
  ctx.font = "700 11px Inter, Arial, sans-serif";
  ctx.fillStyle = "#fbf8f2";
  ctx.textAlign = "left";
  ctx.fillText(niceM >= 1000 ? `${niceM / 1000} km` : `${niceM} m`, sbX, sbY - 4);

  // Attribution
  ctx.textAlign = "right";
  ctx.font = "500 10px Inter, Arial, sans-serif";
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.fillText("Imagery © Esri World Imagery · Field to Forest Grazing & LPA OS", widthPx - 12, heightPx - 10);

  return canvas.toDataURL("image/jpeg", 0.9);
}

export async function exportLpaAuditBinderPdf(farm: GrazingFarm, audit: LpaAuditSummary) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;

  // Header Banner
  doc.setFillColor(...FOREST);
  doc.rect(0, 0, pageW, 38, "F");
  doc.setFillColor(...OCHRE);
  doc.rect(0, 38, pageW, 2, "F");

  doc.setTextColor(226, 180, 107);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text("FIELD TO FOREST FARM · AUSTRALIAN LPA STANDARDS (JUNE 2024) AUDIT BINDER", margin, 11);

  doc.setTextColor(251, 248, 242);
  doc.setFontSize(19);
  doc.text(farm.name || "Cattle Grazing Property", margin, 21);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(
    `PIC: ${farm.pic || "Not specified"}  |  LPA #: ${farm.lpaNumber || "—"}  |  Owner: ${farm.ownerName || "—"}  |  Generated: ${new Date().toISOString().slice(0, 10)}`,
    margin,
    29,
  );
  doc.text(`Location: ${farm.address || farm.lga}  |  Lot/DP: ${farm.lotDp || "—"}`, margin, 34);

  let y = 46;

  // KPI strip
  const boxW = (pageW - margin * 2 - 9) / 4;
  const kpis = [
    ["LPA READINESS", `${audit.overallScorePct}%`, "7 June 2024 Elements"],
    ["HERD & DSE", `${audit.totalHead} head`, `${Math.round(audit.totalDse)} DSE (${audit.farmStockingRateDseHa.toFixed(1)}/ha)`],
    ["GRAZABLE AREA", `${audit.totalGrazableHa.toFixed(2)} ha`, `${farm.paddocks.length} mapped zones`],
    ["ACTIVE HOLDS", `${audit.activeAnimalHolds.length + audit.activePastureHolds.length}`, `${audit.pendingNlis.length} NLIS pending`],
  ];
  kpis.forEach(([lbl, val, sub], i) => {
    const x = margin + i * (boxW + 3);
    doc.setFillColor(...CREAM);
    doc.setDrawColor(224, 214, 195);
    doc.roundedRect(x, y, boxW, 20, 2.5, 2.5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(...MUTED);
    doc.text(lbl, x + 3, y + 5.5);
    doc.setFontSize(12);
    doc.setTextColor(...FOREST);
    doc.text(val, x + 3, y + 12.5);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(...MUTED);
    doc.text(sub, x + 3, y + 17.5);
  });
  y += 25;

  // Embedded Property Grazing & Element 1 Risk Satellite Map
  const mapUrl = await renderFarmSatelliteMapDataUrl(farm, 1100, 520);
  if (mapUrl) {
    const mapW = pageW - margin * 2;
    const mapH = Math.round(mapW * (520 / 1100));
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...FOREST);
    doc.text("Property Rotational Paddock & LPA Element 1 Risk Satellite Map", margin, y + 3);
    y += 5;
    doc.setDrawColor(...FOREST);
    doc.setLineWidth(0.4);
    doc.addImage(mapUrl, "JPEG", margin, y, mapW, mapH);
    doc.rect(margin, y, mapW, mapH);
    y += mapH + 5;
  }

  // 7-Element Readiness Summary Table
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [["LPA Element (June 2024)", "Readiness", "Current Audit Evidence Summary"]],
    body: audit.elements.map((e) => [e.title, `${e.scorePct}%`, e.summary]),
    headStyles: { fillColor: FOREST, textColor: [251, 248, 242], fontSize: 8.5 },
    bodyStyles: { fontSize: 8, textColor: [34, 33, 29] },
    alternateRowStyles: { fillColor: CREAM },
  });

  // Page 2: Elements 1, 2, 3
  doc.addPage();
  let y2 = 18;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(...FOREST);
  doc.text("Element 1 · Property Risk Assessment Register", margin, y2);
  autoTable(doc, {
    startY: y2 + 3,
    margin: { left: margin, right: margin },
    head: [["Risk / Hazard", "Category", "Level", "Location", "Control Measure", "Reviewed"]],
    body:
      farm.propertyRisks.length > 0
        ? farm.propertyRisks.map((r) => [r.title, r.category.replace(/_/g, " "), r.riskLevel.toUpperCase(), r.locationDesc, r.controlMeasure, r.lastReviewedDate])
        : [["No property risks logged", "—", "—", "—", "—", "—"]],
    headStyles: { fillColor: FOREST, fontSize: 8 },
    bodyStyles: { fontSize: 7.5 },
    alternateRowStyles: { fillColor: CREAM },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y2 = (doc as any).lastAutoTable.finalY + 9;
  doc.setFontSize(12);
  doc.setTextColor(...FOREST);
  doc.text("Element 2 · Safe & Responsible Animal Treatments (WHP & ESI)", margin, y2);
  autoTable(doc, {
    startY: y2 + 3,
    margin: { left: margin, right: margin },
    head: [["Date", "Mob / NLIS", "Head", "Product & Batch", "Dose", "WHP Clear", "ESI Clear", "By"]],
    body:
      farm.treatments.length > 0
        ? farm.treatments.map((t) => [t.date, t.animalTagOrDesc, String(t.headCount), `${t.productName} (${t.batchNumber})`, t.doseRate, t.whpClearDate, t.esiClearDate, t.administeredBy])
        : [["No treatments logged", "—", "—", "—", "—", "—", "—", "—"]],
    headStyles: { fillColor: FOREST, fontSize: 8 },
    bodyStyles: { fontSize: 7.5 },
    alternateRowStyles: { fillColor: CREAM },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y2 = (doc as any).lastAutoTable.finalY + 9;
  doc.setFontSize(12);
  doc.setTextColor(...FOREST);
  doc.text("Element 3 · Pasture Chemicals & Stock Foods (CVD / RAM-Free)", margin, y2);
  autoTable(doc, {
    startY: y2 + 3,
    margin: { left: margin, right: margin },
    head: [["Date", "Type", "Paddock / Supplier", "Product & Details", "Safe Graze / CVD Ref", "RAM / Status"]],
    body:
      farm.pastureTreatments.length + farm.stockFoods.length > 0
        ? [
            ...farm.pastureTreatments.map((pt) => [pt.date, "Pasture Spray", pt.paddockName, `${pt.productName} (${pt.ratePerHa})`, `Graze: ${pt.safeToGrazeDate}`, `EAFI: ${pt.eafiClearDate}`]),
            ...farm.stockFoods.map((sf) => [sf.datePurchased, "Stock Food", sf.supplier, sf.productDesc, `CVD: ${sf.cvdReference || "—"}`, sf.ramFreeVerified ? "RAM-Free Verified" : "UNVERIFIED"]),
          ]
        : [["No pasture sprays or purchased stock foods logged", "—", "—", "—", "—", "—"]],
    headStyles: { fillColor: FOREST, fontSize: 8 },
    bodyStyles: { fontSize: 7.5 },
    alternateRowStyles: { fillColor: CREAM },
  });

  // Page 3: Elements 4, 5, 6, 7
  doc.addPage();
  let y3 = 18;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(...FOREST);
  doc.text("Elements 4 & 5 · Dispatches (Fit-to-Load / NVD) & NLIS Movements", margin, y3);
  autoTable(doc, {
    startY: y3 + 3,
    margin: { left: margin, right: margin },
    head: [["Date", "Type", "Head", "Stock & Counterparty", "NVD / PIC", "NLIS / Fit-to-Load"]],
    body:
      farm.transactions.length + farm.dispatches.length > 0
        ? [
            ...farm.dispatches.map((d) => [d.date, "Dispatch", String(d.headCount), `${d.livestockDesc} → ${d.destinationName}`, `${d.nvdSerial} / ${d.destinationPic}`, d.fitToLoadChecked ? "Fit & WHP Clear" : "Flagged"]),
            ...farm.transactions.map((t) => [t.date, t.type.toUpperCase(), String(t.headCount), `${t.description} (${t.counterpartyName})`, `${t.nvdSerial} / ${t.counterpartyPic}`, `NLIS: ${t.nlisStatus}`]),
          ]
        : [["No dispatches or movements logged", "—", "—", "—", "—", "—"]],
    headStyles: { fillColor: FOREST, fontSize: 8 },
    bodyStyles: { fontSize: 7.5 },
    alternateRowStyles: { fillColor: CREAM },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y3 = (doc as any).lastAutoTable.finalY + 9;
  doc.setFontSize(12);
  doc.setTextColor(...FOREST);
  doc.text("Elements 6 & 7 · Biosecurity Plan, Animal Welfare & Training", margin, y3);
  autoTable(doc, {
    startY: y3 + 3,
    margin: { left: margin, right: margin },
    head: [["Compliance Item", "Details / Record"]],
    body: [
      ["Biosecurity Plan Reviewed", `${farm.biosecurityPlan.lastReviewedDate || "Not dated"} · Entry Signage: ${farm.biosecurityPlan.farmEntrySignage ? "Yes" : "No"} · Isolation: ${farm.biosecurityPlan.incomingStockIsolationDays} days`],
      ["Feral / Weed & Emergency", `${farm.biosecurityPlan.feralAnimalControlNotes} · ${farm.biosecurityPlan.emergencyDiseaseContact}`],
      ["Visitor Log Entries", `${farm.visitorLogs.length} visitor/contractor sign-in record(s)`],
      ["Animal Welfare Plan", `Standards Held: ${farm.welfarePlan.standardsCopyHeld ? "Yes" : "No"} · Reviewed: ${farm.welfarePlan.lastReviewedDate || "—"} · Vet: ${farm.welfarePlan.vetClinicContact}`],
      ["Staff Training Certs", farm.trainingRecords.length > 0 ? farm.trainingRecords.map((t) => `${t.personName}: ${t.courseName} (${t.completedDate})`).join(" | ") : "No training records added yet"],
      ["Husbandry & Pain Relief", farm.husbandryEvents.length > 0 ? farm.husbandryEvents.slice(0, 6).map((h) => `${h.date} ${h.procedure.replace(/_/g, " ")} (${h.headCount} hd, ${h.painReliefUsed})`).join(" | ") : "No husbandry events logged"],
    ],
    headStyles: { fillColor: FOREST, fontSize: 8 },
    bodyStyles: { fontSize: 7.5 },
    alternateRowStyles: { fillColor: CREAM },
  });

  // Footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(
      `Field to Forest Grazing & LPA Compliance OS (fieldtoforestfarm.com.au/grazing/app) · PIC: ${farm.pic || "—"} · Retain records ≥ 7 years · Page ${i} of ${totalPages}`,
      margin,
      pageH - 7,
    );
  }

  doc.save(`${safeFilename(farm.name)}-lpa-audit-binder-${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function exportFarmJsonBackup(farm: GrazingFarm) {
  const blob = new Blob([JSON.stringify(farm, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${safeFilename(farm.name)}-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Printable, laminate-ready A4 Front-Gate Biosecurity QR Sign (LPA Element 6) */
export function exportBiosecurityGateSignPdf(farm: GrazingFarm, qrDataUrl: string, gateUrl: string) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 16;

  // Bold Biosecurity Header Banner
  doc.setFillColor(...FOREST);
  doc.rect(0, 0, pageW, 56, "F");
  doc.setFillColor(...OCHRE);
  doc.rect(0, 56, pageW, 4, "F");

  doc.setTextColor(226, 180, 107);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("STOP · FARM BIOSECURITY IN PLACE (LPA ELEMENT 6)", pageW / 2, 18, { align: "center" });

  doc.setTextColor(251, 248, 242);
  doc.setFontSize(26);
  doc.text(farm.name || "CATTLE PROPERTY", pageW / 2, 33, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(12);
  doc.text(
    `PIC: ${farm.pic || "—"}   |   ${farm.address || farm.lga || "Australia"}`,
    pageW / 2,
    46,
    { align: "center" },
  );

  // Big Scannable QR Code Frame
  const qrSize = 86;
  const qrX = (pageW - qrSize) / 2;
  const qrY = 72;
  doc.setFillColor(...CREAM);
  doc.setDrawColor(...FOREST);
  doc.setLineWidth(1.2);
  doc.roundedRect(qrX - 8, qrY - 8, qrSize + 16, qrSize + 28, 6, 6, "FD");
  doc.addImage(qrDataUrl, "PNG", qrX, qrY, qrSize, qrSize);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(...FOREST);
  doc.text("SCAN WITH PHONE CAMERA TO SIGN IN", pageW / 2, qrY + qrSize + 10, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...MUTED);
  doc.text("No app or login required — signs straight into this farm's LPA Visitor Register", pageW / 2, qrY + qrSize + 16, { align: "center" });

  // Visitor Entry Rules
  let y = qrY + qrSize + 32;
  doc.setFillColor(...CREAM);
  doc.setDrawColor(210, 200, 180);
  doc.setLineWidth(0.5);
  doc.roundedRect(margin, y, pageW - margin * 2, 54, 4, 4, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(...FOREST);
  doc.text("ALL VISITORS, CARRIERS & CONTRACTORS MUST:", margin + 6, y + 10);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10.5);
  doc.setTextColor(34, 33, 29);
  const rules = [
    "1. Scan the QR code above or contact the property manager before entering paddocks or yards.",
    "2. Ensure all vehicles, trailers, tyres, and boots are clean and free of soil, manure & weed seeds.",
    "3. Declare any visits to other livestock properties, saleyards, or abattoirs within the past 7 days.",
    "4. Keep all gates as found and follow directions for stock-proof & quarantine areas.",
  ];
  rules.forEach((line, idx) => {
    doc.text(line, margin + 6, y + 20 + idx * 8.5, { maxWidth: pageW - margin * 2 - 12 });
  });

  // Emergency Disease Hotline Bar
  const emY = pageH - 36;
  doc.setFillColor(153, 27, 27);
  doc.roundedRect(margin, emY, pageW - margin * 2, 18, 3, 3, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(
    `EMERGENCY ANIMAL DISEASE WATCH HOTLINE: 1800 675 888   (${farm.biosecurityPlan.emergencyDiseaseContact || "24/7"})`,
    pageW / 2,
    emY + 11,
    { align: "center" },
  );

  doc.setTextColor(...MUTED);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(`Direct link: ${gateUrl}`, pageW / 2, pageH - 10, { align: "center" });

  doc.save(`${safeFilename(farm.name)}-biosecurity-gate-qr-sign.pdf`);
}
