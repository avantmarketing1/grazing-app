import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, FlaskConical, Plus, ShieldCheck, Sprout, Syringe, Trash2, Wheat, X } from "lucide-react";
import { addDaysIso, isFutureDate, todayIso } from "../engine/lpaEngine";
import type {
  AnimalTreatmentRecord,
  GrazingFarm,
  PastureTreatmentRecord,
  StockFoodRecord,
  VetChemical,
} from "../types";

interface Props {
  farm: GrazingFarm;
  onUpdateFarm: (updater: (f: GrazingFarm) => GrazingFarm) => void;
  onFlash: (msg: string) => void;
}

// ============================================================================
// LPA ELEMENT 2: SAFE & RESPONSIBLE ANIMAL TREATMENTS
// ============================================================================
export function AnimalTreatmentsView({ farm, onUpdateFarm, onFlash }: Props) {
  const [showChemForm, setShowChemForm] = useState(false);
  const [showTxForm, setShowTxForm] = useState(false);

  const [chemForm, setChemForm] = useState({
    productName: "",
    activeIngredient: "",
    apvmaNumber: "",
    batchNumber: "",
    expiryDate: "",
    whpDays: "28",
    esiDays: "42",
    isHgp: false,
    storageLocation: "Locked Chemical Cabinet — Shed",
    lockedStorageVerified: true,
  });

  const [txForm, setTxForm] = useState({
    date: todayIso(),
    mobId: farm.mobs[0]?.id || "",
    animalTagOrDesc: farm.mobs[0]?.name || "",
    headCount: String(farm.mobs[0]?.headCount || 1),
    chemicalId: "",
    productName: "",
    batchNumber: "",
    expiryDate: "",
    doseRate: "1 mL / 10 kg",
    routeAndSite: "Pour-on along backline",
    administeredBy: farm.ownerName || "",
    whpDays: "28",
    esiDays: "42",
    isHgp: false,
    hgpEarPunchApplied: false,
    equipmentCalibrated: true,
    brokenNeedleIncident: false,
    notes: "",
  });

  const saveChem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chemForm.productName.trim()) return;
    const item: VetChemical = {
      id: `chem_${crypto.randomUUID().slice(0, 8)}`,
      productName: chemForm.productName.trim(),
      activeIngredient: chemForm.activeIngredient.trim(),
      apvmaNumber: chemForm.apvmaNumber.trim(),
      batchNumber: chemForm.batchNumber.trim(),
      expiryDate: chemForm.expiryDate,
      whpDays: Math.max(0, Number(chemForm.whpDays || 0)),
      esiDays: Math.max(0, Number(chemForm.esiDays || 0)),
      isHgp: chemForm.isHgp,
      storageLocation: chemForm.storageLocation.trim(),
      lockedStorageVerified: chemForm.lockedStorageVerified,
    };
    onUpdateFarm((f) => ({ ...f, vetChemicals: [item, ...f.vetChemicals] }));
    setShowChemForm(false);
    setChemForm({
      productName: "",
      activeIngredient: "",
      apvmaNumber: "",
      batchNumber: "",
      expiryDate: "",
      whpDays: "28",
      esiDays: "42",
      isHgp: false,
      storageLocation: "Locked Chemical Cabinet — Shed",
      lockedStorageVerified: true,
    });
    onFlash(`Added ${item.productName} to vet chemical inventory.`);
  };

  const saveTreatment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!txForm.productName.trim()) return;
    const whpDays = Math.max(0, Number(txForm.whpDays || 0));
    const esiDays = Math.max(0, Number(txForm.esiDays || 0));
    const rec: AnimalTreatmentRecord = {
      id: `tx_${crypto.randomUUID().slice(0, 8)}`,
      date: txForm.date,
      mobId: txForm.mobId || null,
      animalTagOrDesc: txForm.animalTagOrDesc.trim() || "Cattle",
      headCount: Math.max(1, Number(txForm.headCount || 1)),
      chemicalId: txForm.chemicalId || null,
      productName: txForm.productName.trim(),
      batchNumber: txForm.batchNumber.trim(),
      expiryDate: txForm.expiryDate,
      doseRate: txForm.doseRate.trim(),
      routeAndSite: txForm.routeAndSite.trim(),
      administeredBy: txForm.administeredBy.trim(),
      whpDays,
      esiDays,
      whpClearDate: addDaysIso(txForm.date, whpDays),
      esiClearDate: addDaysIso(txForm.date, esiDays),
      isHgp: txForm.isHgp,
      hgpEarPunchApplied: txForm.hgpEarPunchApplied,
      equipmentCalibrated: txForm.equipmentCalibrated,
      brokenNeedleIncident: txForm.brokenNeedleIncident,
      notes: txForm.notes.trim(),
    };
    onUpdateFarm((f) => ({
      ...f,
      treatments: [rec, ...f.treatments],
      mobs: rec.isHgp && rec.mobId ? f.mobs.map((m) => (m.id === rec.mobId ? { ...m, hgpTreated: true } : m)) : f.mobs,
    }));
    setShowTxForm(false);
    onFlash(`Logged treatment (${rec.productName}) — WHP clear ${rec.whpClearDate}, ESI clear ${rec.esiClearDate}.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-[#c8892f] dark:text-[#e2a94c]">LPA Element 2 · June 2024 Standard</div>
          <h2 className="text-2xl font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Safe &amp; Responsible Animal Treatments</h2>
          <p className="text-sm text-[#6e6a60] dark:text-[#9eb0a3]">
            Record drenches, vaccines, pour-ons, antibiotics &amp; HGPs within 48 hours. Automatically computes WHP &amp; Export Slaughter Interval (ESI) expiry dates.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setShowChemForm((v) => !v)} className="ftf-btn ftf-btn-outline">
            <FlaskConical className="w-4 h-4" /> + Add Chemical to Cabinet
          </button>
          <button type="button" onClick={() => setShowTxForm((v) => !v)} className="ftf-btn ftf-btn-primary">
            <Syringe className="w-4 h-4" /> + Log Animal Treatment
          </button>
        </div>
      </div>

      {showChemForm ? (
        <form onSubmit={saveChem} className="ftf-card p-5 space-y-4 border-2 border-[#c8892f]/40">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Add Veterinary Chemical / Stock Medicine</h3>
            <button type="button" onClick={() => setShowChemForm(false)}>
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Product Name *</label>
              <input required className="ftf-input" placeholder="e.g. Cydectin Pour-On, 5-in-1 Vaccine" value={chemForm.productName} onChange={(e) => setChemForm({ ...chemForm, productName: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Active Constituent</label>
              <input className="ftf-input" placeholder="e.g. Moxidectin 5 g/L" value={chemForm.activeIngredient} onChange={(e) => setChemForm({ ...chemForm, activeIngredient: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">APVMA # / Batch # *</label>
              <input required className="ftf-input" placeholder="Batch #123456" value={chemForm.batchNumber} onChange={(e) => setChemForm({ ...chemForm, batchNumber: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Expiry Date</label>
              <input type="date" className="ftf-input" value={chemForm.expiryDate} onChange={(e) => setChemForm({ ...chemForm, expiryDate: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Meat WHP (Days)</label>
              <input type="number" min="0" className="ftf-input" value={chemForm.whpDays} onChange={(e) => setChemForm({ ...chemForm, whpDays: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Export ESI (Days)</label>
              <input type="number" min="0" className="ftf-input" value={chemForm.esiDays} onChange={(e) => setChemForm({ ...chemForm, esiDays: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Storage Location</label>
              <input className="ftf-input" value={chemForm.storageLocation} onChange={(e) => setChemForm({ ...chemForm, storageLocation: e.target.value })} />
            </div>
            <div className="flex flex-col justify-end gap-1.5 pb-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={chemForm.lockedStorageVerified} onChange={(e) => setChemForm({ ...chemForm, lockedStorageVerified: e.target.checked })} className="accent-[#1f3a2e]" />
                Locked &amp; Labelled Storage
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={chemForm.isHgp} onChange={(e) => setChemForm({ ...chemForm, isHgp: e.target.checked })} className="accent-[#1f3a2e]" />
                Hormonal Growth Promotant (HGP)
              </label>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowChemForm(false)} className="ftf-btn ftf-btn-outline">Cancel</button>
            <button type="submit" className="ftf-btn ftf-btn-primary">Save Chemical</button>
          </div>
        </form>
      ) : null}

      {showTxForm ? (
        <form onSubmit={saveTreatment} className="ftf-card p-5 space-y-4 border-2 border-[#1f3a2e]/25 dark:border-[#3c604e]">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-2">
              <Syringe className="w-4 h-4 text-[#c8892f]" /> Record Animal Treatment (Auto WHP &amp; ESI)
            </h3>
            <button type="button" onClick={() => setShowTxForm(false)}>
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Treatment Date *</label>
              <input type="date" required className="ftf-input" value={txForm.date} onChange={(e) => setTxForm({ ...txForm, date: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Mob Treated</label>
              <select
                className="ftf-input"
                value={txForm.mobId}
                onChange={(e) => {
                  const m = farm.mobs.find((x) => x.id === e.target.value);
                  setTxForm({
                    ...txForm,
                    mobId: e.target.value,
                    animalTagOrDesc: m ? m.name : txForm.animalTagOrDesc,
                    headCount: m ? String(m.headCount) : txForm.headCount,
                  });
                }}
              >
                <option value="">— Individual / Custom —</option>
                {farm.mobs.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.headCount} hd)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Mob / NLIS Tag ID *</label>
              <input required className="ftf-input" value={txForm.animalTagOrDesc} onChange={(e) => setTxForm({ ...txForm, animalTagOrDesc: e.target.value })} placeholder="Mob name or NLIS tag" />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Head Treated *</label>
              <input type="number" min="1" required className="ftf-input" value={txForm.headCount} onChange={(e) => setTxForm({ ...txForm, headCount: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Pick From Chemical Cabinet</label>
              <select
                className="ftf-input"
                value={txForm.chemicalId}
                onChange={(e) => {
                  const ch = farm.vetChemicals.find((c) => c.id === e.target.value);
                  if (ch) {
                    setTxForm({
                      ...txForm,
                      chemicalId: ch.id,
                      productName: ch.productName,
                      batchNumber: ch.batchNumber,
                      expiryDate: ch.expiryDate,
                      whpDays: String(ch.whpDays),
                      esiDays: String(ch.esiDays),
                      isHgp: ch.isHgp,
                    });
                  } else {
                    setTxForm({ ...txForm, chemicalId: "" });
                  }
                }}
              >
                <option value="">— Enter manually —</option>
                {farm.vetChemicals.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.productName} (Batch {c.batchNumber})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Product Name *</label>
              <input required className="ftf-input" value={txForm.productName} onChange={(e) => setTxForm({ ...txForm, productName: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Batch Number *</label>
              <input required className="ftf-input" value={txForm.batchNumber} onChange={(e) => setTxForm({ ...txForm, batchNumber: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Dose Rate &amp; Route</label>
              <input className="ftf-input" value={txForm.doseRate} onChange={(e) => setTxForm({ ...txForm, doseRate: e.target.value })} placeholder="e.g. 2 mL sub-cut neck" />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">WHP (Days)</label>
              <input type="number" min="0" className="ftf-input" value={txForm.whpDays} onChange={(e) => setTxForm({ ...txForm, whpDays: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Export ESI (Days)</label>
              <input type="number" min="0" className="ftf-input" value={txForm.esiDays} onChange={(e) => setTxForm({ ...txForm, esiDays: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Administered By *</label>
              <input required className="ftf-input" value={txForm.administeredBy} onChange={(e) => setTxForm({ ...txForm, administeredBy: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Auto Clear Dates</label>
              <div className="rounded-lg bg-[#f5efe3] dark:bg-[#1a2821] px-2.5 py-2 font-mono-code text-[11px] font-semibold text-[#1f3a2e] dark:text-[#a8d8ba]">
                WHP: {addDaysIso(txForm.date, Number(txForm.whpDays || 0))} · ESI: {addDaysIso(txForm.date, Number(txForm.esiDays || 0))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={txForm.equipmentCalibrated} onChange={(e) => setTxForm({ ...txForm, equipmentCalibrated: e.target.checked })} className="accent-[#1f3a2e]" />
              Drench gun / applicator calibrated prior to use
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={txForm.isHgp} onChange={(e) => setTxForm({ ...txForm, isHgp: e.target.checked })} className="accent-[#1f3a2e]" />
              HGP Treatment
            </label>
            {txForm.isHgp ? (
              <label className="flex items-center gap-2 cursor-pointer text-amber-700 dark:text-amber-300 font-semibold">
                <input type="checkbox" checked={txForm.hgpEarPunchApplied} onChange={(e) => setTxForm({ ...txForm, hgpEarPunchApplied: e.target.checked })} className="accent-[#c8892f]" />
                Triangular HGP Ear Punch Applied
              </label>
            ) : null}
            <label className="flex items-center gap-2 cursor-pointer text-red-700 dark:text-red-300">
              <input type="checkbox" checked={txForm.brokenNeedleIncident} onChange={(e) => setTxForm({ ...txForm, brokenNeedleIncident: e.target.checked })} className="accent-red-600" />
              Broken Needle Incident (requires permanent ID &amp; disclosure)
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowTxForm(false)} className="ftf-btn ftf-btn-outline">Cancel</button>
            <button type="submit" className="ftf-btn ftf-btn-primary">Save Treatment Record</button>
          </div>
        </form>
      ) : null}

      {/* Treatment Register Table */}
      <div className="ftf-card overflow-x-auto">
        <div className="p-4 border-b border-[#ece3d1] dark:border-[#26382f] font-semibold text-[#1f3a2e] dark:text-[#eef3ec] text-sm">
          Animal Treatment Log ({farm.treatments.length})
        </div>
        <table className="w-full text-sm text-left">
          <thead className="bg-[#f5efe3] dark:bg-[#1a2821] text-[#1f3a2e] dark:text-[#c7d9cc] text-xs uppercase">
            <tr>
              <th className="p-3">Date</th>
              <th className="p-3">Mob / Tag</th>
              <th className="p-3">Product &amp; Batch</th>
              <th className="p-3">Dose &amp; Operator</th>
              <th className="p-3">WHP / ESI Clear</th>
              <th className="p-3">Status</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eee6d8] dark:divide-[#24362d]">
            {farm.treatments.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-6 text-center text-xs text-[#6e6a60] dark:text-[#9eb0a3]">
                  No animal treatments recorded yet.
                </td>
              </tr>
            ) : (
              farm.treatments.map((t) => {
                const hold = isFutureDate(t.whpClearDate) || isFutureDate(t.esiClearDate);
                return (
                  <tr key={t.id} className="hover:bg-[#fbf8f2] dark:hover:bg-[#1a2821]/70">
                    <td className="p-3 font-mono-code text-xs">{t.date}</td>
                    <td className="p-3">
                      <div className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">{t.animalTagOrDesc}</div>
                      <div className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">{t.headCount} head</div>
                    </td>
                    <td className="p-3 text-xs">
                      <div className="font-semibold">{t.productName}</div>
                      <div className="text-[#6e6a60] dark:text-[#9eb0a3] font-mono-code">Batch: {t.batchNumber || "—"}</div>
                    </td>
                    <td className="p-3 text-xs">
                      <div>{t.doseRate}</div>
                      <div className="text-[#6e6a60] dark:text-[#9eb0a3]">By: {t.administeredBy}</div>
                    </td>
                    <td className="p-3 font-mono-code text-xs">
                      <div>WHP: {t.whpClearDate} ({t.whpDays}d)</div>
                      <div>ESI: {t.esiClearDate} ({t.esiDays}d)</div>
                    </td>
                    <td className="p-3 text-xs">
                      {hold ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-500/20 text-red-900 dark:text-red-300 font-bold">
                          <AlertTriangle className="w-3 h-3" /> ON HOLD
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-300 font-semibold">
                          <CheckCircle2 className="w-3 h-3" /> Clear
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-right">
                      <button
                        type="button"
                        onClick={() => onUpdateFarm((f) => ({ ...f, treatments: f.treatments.filter((x) => x.id !== t.id) }))}
                        className="text-neutral-400 hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Chemical Cabinet */}
      <div className="ftf-card p-5 space-y-3">
        <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] text-sm">
          Veterinary Chemical &amp; Medicine Cabinet ({farm.vetChemicals.length})
        </h3>
        {farm.vetChemicals.length === 0 ? (
          <p className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">Add stocked drenches, vaccines &amp; vet products for fast 1-click treatment logging and audit expiry checks.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {farm.vetChemicals.map((c) => (
              <div key={c.id} className="rounded-xl bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#ebe2d0] dark:border-[#2a3e34] p-3 text-xs space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <strong className="text-[#1f3a2e] dark:text-[#eef3ec] text-sm">{c.productName}</strong>
                  <button
                    type="button"
                    onClick={() => onUpdateFarm((f) => ({ ...f, vetChemicals: f.vetChemicals.filter((x) => x.id !== c.id) }))}
                    className="text-neutral-400 hover:text-red-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="text-[#6e6a60] dark:text-[#9eb0a3]">{c.activeIngredient} · Batch {c.batchNumber}</div>
                <div className="font-mono-code font-semibold text-[#c8892f] dark:text-[#e2a94c]">
                  WHP {c.whpDays}d · ESI {c.esiDays}d {c.expiryDate ? `· Exp ${c.expiryDate}` : ""}
                </div>
                <div className="text-[11px] text-[#5e5a52] dark:text-[#b6c6ba]">
                  {c.storageLocation} {c.lockedStorageVerified ? "· 🔒 Locked" : ""}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// LPA ELEMENT 3: STOCK FOODS, FODDER CROPS, GRAIN & PASTURE TREATMENTS
// ============================================================================
export function FeedAndPastureView({ farm, onUpdateFarm, onFlash }: Props) {
  const [showSprayForm, setShowSprayForm] = useState(false);
  const [showFeedForm, setShowFeedForm] = useState(false);

  const [sprayForm, setSprayForm] = useState({
    date: todayIso(),
    paddockId: farm.paddocks.find((p) => p.zoneType === "paddock")?.id || "",
    paddockName: farm.paddocks.find((p) => p.zoneType === "paddock")?.name || "",
    productName: "",
    activeIngredient: "",
    batchNumber: "",
    ratePerHa: "",
    areaTreatedHa: "1.0",
    methodAndWeather: "Spot spray · Light SE breeze <10 km/h",
    operator: farm.ownerName || "",
    grazingWhpDays: "7",
    eafiDays: "14",
    notes: "",
  });

  const [feedForm, setFeedForm] = useState({
    datePurchased: todayIso(),
    dateFed: todayIso(),
    supplier: "",
    feedType: "hay_silage" as StockFoodRecord["feedType"],
    productDesc: "",
    quantity: "",
    cvdReference: "",
    ramFreeVerified: true,
    fedToMobId: farm.mobs[0]?.id || "",
    fedToDesc: farm.mobs[0]?.name || "All cattle",
    whpNotes: "No chemical WHP declared on CVD",
  });

  const saveSpray = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sprayForm.productName.trim()) return;
    const gDays = Math.max(0, Number(sprayForm.grazingWhpDays || 0));
    const eDays = Math.max(0, Number(sprayForm.eafiDays || 0));
    const pad = farm.paddocks.find((p) => p.id === sprayForm.paddockId);
    const rec: PastureTreatmentRecord = {
      id: `spr_${crypto.randomUUID().slice(0, 8)}`,
      date: sprayForm.date,
      paddockId: sprayForm.paddockId || null,
      paddockName: pad?.name || sprayForm.paddockName || "Paddock",
      productName: sprayForm.productName.trim(),
      activeIngredient: sprayForm.activeIngredient.trim(),
      batchNumber: sprayForm.batchNumber.trim(),
      ratePerHa: sprayForm.ratePerHa.trim(),
      areaTreatedHa: Number(sprayForm.areaTreatedHa || 0),
      methodAndWeather: sprayForm.methodAndWeather.trim(),
      operator: sprayForm.operator.trim(),
      grazingWhpDays: gDays,
      eafiDays: eDays,
      safeToGrazeDate: addDaysIso(sprayForm.date, gDays),
      eafiClearDate: addDaysIso(sprayForm.date, eDays),
      notes: sprayForm.notes.trim(),
    };
    onUpdateFarm((f) => ({ ...f, pastureTreatments: [rec, ...f.pastureTreatments] }));
    setShowSprayForm(false);
    onFlash(`Logged pasture treatment on ${rec.paddockName} — locked on map until ${rec.safeToGrazeDate}.`);
  };

  const saveFeed = (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedForm.productDesc.trim()) return;
    const rec: StockFoodRecord = {
      id: `fd_${crypto.randomUUID().slice(0, 8)}`,
      ...feedForm,
      fedToMobId: feedForm.fedToMobId || null,
    };
    onUpdateFarm((f) => ({ ...f, stockFoods: [rec, ...f.stockFoods] }));
    setShowFeedForm(false);
    onFlash("Saved stock food & CVD / RAM-free compliance record.");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-[#c8892f] dark:text-[#e2a94c]">LPA Element 3 · June 2024 Standard</div>
          <h2 className="text-2xl font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Stock Foods, Fodder, Grain &amp; Pasture Treatments</h2>
          <p className="text-sm text-[#6e6a60] dark:text-[#9eb0a3]">
            Log pasture sprays (auto-locks paddocks on your Grazing Map during WHP/EAFI) and purchased feed Commodity Vendor Declarations (CVDs) + RAM-free checks.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setShowFeedForm((v) => !v)} className="ftf-btn ftf-btn-outline">
            <Wheat className="w-4 h-4" /> + Log Stock Food / CVD
          </button>
          <button type="button" onClick={() => setShowSprayForm((v) => !v)} className="ftf-btn ftf-btn-primary">
            <Sprout className="w-4 h-4" /> + Log Pasture Chemical
          </button>
        </div>
      </div>

      {/* Ruminant Feed Ban (RAM) Reminder Banner */}
      <div className="rounded-xl bg-[#f5efe3] dark:bg-[#1a2821] border border-[#e3d7be] dark:border-[#2a3e34] p-3.5 text-xs text-[#4f4b43] dark:text-[#c4cfc5] flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-[#1f3a2e] dark:text-[#7ec39a] shrink-0 mt-0.5" />
        <span>
          <strong>Australian Ruminant Feed Ban (LPA Element 3):</strong> Never feed Restricted Animal Material (RAM — meat &amp; bone meal, poultry litter, or animal-derived meals) to cattle. Always verify RAM-free declarations &amp; Commodity Vendor Declarations (CVDs) on purchased hay, grain, pellets, and lick blocks.
        </span>
      </div>

      {showSprayForm ? (
        <form onSubmit={saveSpray} className="ftf-card p-5 space-y-4 border-2 border-[#1f3a2e]/25 dark:border-[#3c604e]">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Log Pasture / Fodder Crop Chemical Application</h3>
            <button type="button" onClick={() => setShowSprayForm(false)}><X className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Date Applied *</label>
              <input type="date" required className="ftf-input" value={sprayForm.date} onChange={(e) => setSprayForm({ ...sprayForm, date: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Paddock (Auto-locks on Map)</label>
              <select
                className="ftf-input"
                value={sprayForm.paddockId}
                onChange={(e) => {
                  const p = farm.paddocks.find((x) => x.id === e.target.value);
                  setSprayForm({
                    ...sprayForm,
                    paddockId: e.target.value,
                    paddockName: p?.name || "",
                    areaTreatedHa: p ? (p.areaM2 / 10000).toFixed(2) : sprayForm.areaTreatedHa,
                  });
                }}
              >
                <option value="">— Other / General —</option>
                {farm.paddocks.filter((p) => p.zoneType === "paddock").map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({(p.areaM2 / 10000).toFixed(2)} ha)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Chemical / Product *</label>
              <input required className="ftf-input" placeholder="e.g. Grazon Extra, Glyphosate" value={sprayForm.productName} onChange={(e) => setSprayForm({ ...sprayForm, productName: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Batch # / Rate</label>
              <input className="ftf-input" placeholder="Batch # & rate/ha" value={sprayForm.ratePerHa} onChange={(e) => setSprayForm({ ...sprayForm, ratePerHa: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Grazing WHP (Days) *</label>
              <input type="number" min="0" required className="ftf-input" value={sprayForm.grazingWhpDays} onChange={(e) => setSprayForm({ ...sprayForm, grazingWhpDays: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Export Feed Interval (EAFI Days)</label>
              <input type="number" min="0" className="ftf-input" value={sprayForm.eafiDays} onChange={(e) => setSprayForm({ ...sprayForm, eafiDays: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Method &amp; Wind / Weather</label>
              <input className="ftf-input" value={sprayForm.methodAndWeather} onChange={(e) => setSprayForm({ ...sprayForm, methodAndWeather: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Operator</label>
              <input className="ftf-input" value={sprayForm.operator} onChange={(e) => setSprayForm({ ...sprayForm, operator: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowSprayForm(false)} className="ftf-btn ftf-btn-outline">Cancel</button>
            <button type="submit" className="ftf-btn ftf-btn-primary">Save Pasture Treatment</button>
          </div>
        </form>
      ) : null}

      {showFeedForm ? (
        <form onSubmit={saveFeed} className="ftf-card p-5 space-y-4 border-2 border-[#c8892f]/40">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Log Purchased Stock Food, Hay, Grain or Supplements (CVD &amp; RAM)</h3>
            <button type="button" onClick={() => setShowFeedForm(false)}><X className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Purchase Date</label>
              <input type="date" className="ftf-input" value={feedForm.datePurchased} onChange={(e) => setFeedForm({ ...feedForm, datePurchased: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Supplier *</label>
              <input required className="ftf-input" placeholder="e.g. Casino Rural / Local Hay" value={feedForm.supplier} onChange={(e) => setFeedForm({ ...feedForm, supplier: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Feed Category</label>
              <select className="ftf-input" value={feedForm.feedType} onChange={(e) => setFeedForm({ ...feedForm, feedType: e.target.value as StockFoodRecord["feedType"] })}>
                <option value="hay_silage">Hay / Silage</option>
                <option value="grain_pellets">Grain / Pellets</option>
                <option value="lick_block_mineral">Mineral Lick / Loose Lick</option>
                <option value="molasses_liquid">Molasses / Liquid Supp</option>
                <option value="byproduct_other">By-Product / Other</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Product &amp; Qty *</label>
              <input required className="ftf-input" placeholder="e.g. 24 round bales Rhodes hay" value={feedForm.productDesc} onChange={(e) => setFeedForm({ ...feedForm, productDesc: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">CVD / Invoice Ref</label>
              <input className="ftf-input" placeholder="CVD # or Tax Invoice #" value={feedForm.cvdReference} onChange={(e) => setFeedForm({ ...feedForm, cvdReference: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Date Fed</label>
              <input type="date" className="ftf-input" value={feedForm.dateFed} onChange={(e) => setFeedForm({ ...feedForm, dateFed: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Fed To (Mob)</label>
              <input className="ftf-input" value={feedForm.fedToDesc} onChange={(e) => setFeedForm({ ...feedForm, fedToDesc: e.target.value })} />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 font-semibold text-emerald-800 dark:text-emerald-300 cursor-pointer">
                <input type="checkbox" checked={feedForm.ramFreeVerified} onChange={(e) => setFeedForm({ ...feedForm, ramFreeVerified: e.target.checked })} className="accent-[#1f3a2e]" />
                RAM-Free Verified (No Animal Material)
              </label>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowFeedForm(false)} className="ftf-btn ftf-btn-outline">Cancel</button>
            <button type="submit" className="ftf-btn ftf-btn-primary">Save Stock Food Record</button>
          </div>
        </form>
      ) : null}

      {/* Pasture Chemical Log */}
      <div className="ftf-card overflow-x-auto">
        <div className="p-4 border-b border-[#ece3d1] dark:border-[#26382f] font-semibold text-[#1f3a2e] dark:text-[#eef3ec] text-sm">
          Pasture &amp; Crop Chemical Applications ({farm.pastureTreatments.length})
        </div>
        <table className="w-full text-sm text-left">
          <thead className="bg-[#f5efe3] dark:bg-[#1a2821] text-[#1f3a2e] dark:text-[#c7d9cc] text-xs uppercase">
            <tr>
              <th className="p-3">Date</th>
              <th className="p-3">Paddock</th>
              <th className="p-3">Product &amp; Rate</th>
              <th className="p-3">Method / Weather</th>
              <th className="p-3">Safe to Graze / EAFI</th>
              <th className="p-3">Status</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eee6d8] dark:divide-[#24362d]">
            {farm.pastureTreatments.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-5 text-center text-xs text-[#6e6a60] dark:text-[#9eb0a3]">No pasture chemical applications logged.</td>
              </tr>
            ) : (
              farm.pastureTreatments.map((pt) => {
                const locked = isFutureDate(pt.safeToGrazeDate) || isFutureDate(pt.eafiClearDate);
                return (
                  <tr key={pt.id} className="hover:bg-[#fbf8f2] dark:hover:bg-[#1a2821]/70">
                    <td className="p-3 font-mono-code text-xs">{pt.date}</td>
                    <td className="p-3 font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">{pt.paddockName}</td>
                    <td className="p-3 text-xs">
                      <div className="font-semibold">{pt.productName}</div>
                      <div className="text-[#6e6a60] dark:text-[#9eb0a3]">{pt.ratePerHa}</div>
                    </td>
                    <td className="p-3 text-xs text-[#5e5a52] dark:text-[#b6c6ba]">{pt.methodAndWeather}</td>
                    <td className="p-3 font-mono-code text-xs">
                      <div>Graze: {pt.safeToGrazeDate}</div>
                      <div>EAFI: {pt.eafiClearDate}</div>
                    </td>
                    <td className="p-3 text-xs">
                      {locked ? (
                        <span className="px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-500/20 text-red-900 dark:text-red-300 font-bold">
                          LOCKED
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-300 font-semibold">
                          Safe
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-right">
                      <button type="button" onClick={() => onUpdateFarm((f) => ({ ...f, pastureTreatments: f.pastureTreatments.filter((x) => x.id !== pt.id) }))} className="text-neutral-400 hover:text-red-600">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Purchased Stock Foods & CVD Table */}
      <div className="ftf-card overflow-x-auto">
        <div className="p-4 border-b border-[#ece3d1] dark:border-[#26382f] font-semibold text-[#1f3a2e] dark:text-[#eef3ec] text-sm">
          Stock Food, Fodder &amp; CVD Register ({farm.stockFoods.length})
        </div>
        <table className="w-full text-sm text-left">
          <thead className="bg-[#f5efe3] dark:bg-[#1a2821] text-[#1f3a2e] dark:text-[#c7d9cc] text-xs uppercase">
            <tr>
              <th className="p-3">Purchased / Fed</th>
              <th className="p-3">Supplier</th>
              <th className="p-3">Product &amp; Qty</th>
              <th className="p-3">CVD Ref</th>
              <th className="p-3">Fed To</th>
              <th className="p-3">RAM Check</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eee6d8] dark:divide-[#24362d]">
            {farm.stockFoods.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-5 text-center text-xs text-[#6e6a60] dark:text-[#9eb0a3]">No purchased stock foods logged yet.</td>
              </tr>
            ) : (
              farm.stockFoods.map((sf) => (
                <tr key={sf.id} className="hover:bg-[#fbf8f2] dark:hover:bg-[#1a2821]/70">
                  <td className="p-3 font-mono-code text-xs">
                    <div>Buy: {sf.datePurchased}</div>
                    <div className="text-[#6e6a60] dark:text-[#9eb0a3]">Fed: {sf.dateFed}</div>
                  </td>
                  <td className="p-3 font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">{sf.supplier}</td>
                  <td className="p-3 text-xs">{sf.productDesc}</td>
                  <td className="p-3 font-mono-code text-xs">{sf.cvdReference || "—"}</td>
                  <td className="p-3 text-xs">{sf.fedToDesc}</td>
                  <td className="p-3 text-xs">
                    {sf.ramFreeVerified ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-300 font-semibold">
                        <CheckCircle2 className="w-3 h-3" /> RAM-Free
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-500/20 text-red-900 dark:text-red-300 font-bold">
                        <AlertTriangle className="w-3 h-3" /> Unverified
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-right">
                    <button type="button" onClick={() => onUpdateFarm((f) => ({ ...f, stockFoods: f.stockFoods.filter((x) => x.id !== sf.id) }))} className="text-neutral-400 hover:text-red-600">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
