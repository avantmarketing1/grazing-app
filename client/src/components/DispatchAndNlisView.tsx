import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCheck, FileText, Plus, Trash2, Truck, X } from "lucide-react";
import { daysBetween, getMobTreatmentHolds, todayIso } from "../engine/lpaEngine";
import type { DispatchRecord, GrazingFarm, LivestockTransaction } from "../types";

interface Props {
  farm: GrazingFarm;
  onUpdateFarm: (updater: (f: GrazingFarm) => GrazingFarm) => void;
  onFlash: (msg: string) => void;
}

export function DispatchAndNlisView({ farm, onUpdateFarm, onFlash }: Props) {
  const [showDispatchForm, setShowDispatchForm] = useState(false);
  const [showTxForm, setShowTxForm] = useState(false);

  const [dForm, setDForm] = useState({
    date: todayIso(),
    nvdSerial: "",
    mobId: farm.mobs[0]?.id || "",
    livestockDesc: farm.mobs[0]?.name || "",
    headCount: String(farm.mobs[0]?.headCount || 1),
    destinationName: "Casino Livestock Exchange / Abattoir",
    destinationPic: "",
    transporterName: "",
    truckRego: "",
    curfewStartTime: "18:00",
    waterOffTime: "06:00",
    loadingTime: "07:00",
    fitToLoadChecked: true,
    whpEsiClearVerified: true,
    bobbyCalfCompliant: true,
    assessedBy: farm.ownerName || "",
    notes: "",
  });

  const [txForm, setTxForm] = useState({
    date: todayIso(),
    type: "sale" as LivestockTransaction["type"],
    mobId: farm.mobs[0]?.id || "",
    description: "",
    headCount: "10",
    totalLiveweightKg: "",
    priceAud: "",
    agentFeesAud: "",
    leviesFreightAud: "",
    counterpartyName: "",
    counterpartyPic: "",
    nvdSerial: "",
    healthDeclarationRef: "",
    nlisStatus: "pending" as LivestockTransaction["nlisStatus"],
    nlisTransferDate: "",
    notes: "",
  });

  const selectedMobHolds = getMobTreatmentHolds(farm, dForm.mobId || null);

  const saveDispatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedMobHolds.length > 0) {
      if (
        !confirm(
          `WARNING (LPA Element 2 & 4): This mob has an active WHP/ESI hold (${selectedMobHolds[0].productName}, clear ${selectedMobHolds[0].esiClearDate}). Confirm you are declaring this on the eNVD?`,
        )
      ) {
        return;
      }
    }
    const rec: DispatchRecord = {
      id: `dsp_${crypto.randomUUID().slice(0, 8)}`,
      date: dForm.date,
      nvdSerial: dForm.nvdSerial.trim(),
      mobId: dForm.mobId || null,
      livestockDesc: dForm.livestockDesc.trim(),
      headCount: Math.max(1, Number(dForm.headCount || 1)),
      destinationName: dForm.destinationName.trim(),
      destinationPic: dForm.destinationPic.trim().toUpperCase(),
      transporterName: dForm.transporterName.trim(),
      truckRego: dForm.truckRego.trim().toUpperCase(),
      curfewStartTime: dForm.curfewStartTime,
      waterOffTime: dForm.waterOffTime,
      loadingTime: dForm.loadingTime,
      fitToLoadChecked: dForm.fitToLoadChecked,
      whpEsiClearVerified: selectedMobHolds.length === 0 && dForm.whpEsiClearVerified,
      bobbyCalfCompliant: dForm.bobbyCalfCompliant,
      assessedBy: dForm.assessedBy.trim(),
      notes: dForm.notes.trim(),
    };
    onUpdateFarm((f) => ({ ...f, dispatches: [rec, ...f.dispatches] }));
    setShowDispatchForm(false);
    onFlash(`Logged NVD dispatch ${rec.nvdSerial || rec.date} (${rec.headCount} head).`);
  };

  const saveTransaction = (e: React.FormEvent) => {
    e.preventDefault();
    const head = Math.max(1, Number(txForm.headCount || 1));
    const rec: LivestockTransaction = {
      id: `ltx_${crypto.randomUUID().slice(0, 8)}`,
      date: txForm.date,
      type: txForm.type,
      mobId: txForm.mobId || null,
      description: txForm.description.trim() || `${txForm.type.replace("_", " ")} (${head} head)`,
      headCount: head,
      totalLiveweightKg: txForm.totalLiveweightKg ? Number(txForm.totalLiveweightKg) : null,
      priceAud: txForm.priceAud ? Number(txForm.priceAud) : null,
      agentFeesAud: txForm.agentFeesAud ? Number(txForm.agentFeesAud) : null,
      leviesFreightAud: txForm.leviesFreightAud ? Number(txForm.leviesFreightAud) : null,
      counterpartyName: txForm.counterpartyName.trim(),
      counterpartyPic: txForm.counterpartyPic.trim().toUpperCase(),
      nvdSerial: txForm.nvdSerial.trim(),
      healthDeclarationRef: txForm.healthDeclarationRef.trim(),
      nlisStatus: ["birth", "death"].includes(txForm.type) ? "not_required" : txForm.nlisStatus,
      nlisTransferDate: txForm.nlisStatus === "completed" ? txForm.nlisTransferDate || todayIso() : "",
      notes: txForm.notes.trim(),
    };

    onUpdateFarm((f) => {
      // Optionally adjust mob headcount automatically on sale/purchase/birth/death
      const delta =
        rec.type === "purchase" || rec.type === "birth" || rec.type === "agistment_in"
          ? head
          : rec.type === "sale" || rec.type === "death" || rec.type === "agistment_out"
            ? -head
            : 0;
      return {
        ...f,
        transactions: [rec, ...f.transactions],
        mobs: rec.mobId
          ? f.mobs.map((m) => (m.id === rec.mobId ? { ...m, headCount: Math.max(0, m.headCount + delta) } : m))
          : f.mobs,
      };
    });
    setShowTxForm(false);
    onFlash(`Recorded ${rec.type.replace("_", " ")} (${head} head) & updated mob count.`);
  };

  const markNlisDone = (id: string) => {
    onUpdateFarm((f) => ({
      ...f,
      transactions: f.transactions.map((t) =>
        t.id === id ? { ...t, nlisStatus: "completed", nlisTransferDate: todayIso() } : t,
      ),
    }));
    onFlash("NLIS database transfer marked Completed.");
  };

  // Herd Reconciliation
  const births = farm.transactions.filter((t) => t.type === "birth").reduce((s, t) => s + t.headCount, 0);
  const purchases = farm.transactions.filter((t) => t.type === "purchase" || t.type === "agistment_in").reduce((s, t) => s + t.headCount, 0);
  const sales = farm.transactions.filter((t) => t.type === "sale" || t.type === "agistment_out").reduce((s, t) => s + t.headCount, 0);
  const deaths = farm.transactions.filter((t) => t.type === "death").reduce((s, t) => s + t.headCount, 0);
  const currentHead = farm.mobs.reduce((s, m) => s + m.headCount, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-[#c8892f] dark:text-[#e2a94c]">LPA Elements 4 &amp; 5 · June 2024 Standard</div>
          <h2 className="text-2xl font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Dispatch (Fit-to-Load / eNVD) &amp; NLIS Movements</h2>
          <p className="text-sm text-[#6e6a60] dark:text-[#9eb0a3]">
            Verify Fit-to-Load &amp; WHP/ESI clearance before loading, log outgoing/incoming NVDs, and track mandatory 48-hour NLIS database transfers.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setShowDispatchForm((v) => !v)} className="ftf-btn ftf-btn-outline">
            <ClipboardCheck className="w-4 h-4" /> + New Fit-to-Load Dispatch
          </button>
          <button type="button" onClick={() => setShowTxForm((v) => !v)} className="ftf-btn ftf-btn-primary">
            <Plus className="w-4 h-4" /> + Log Movement / Sale / Purchase
          </button>
        </div>
      </div>

      {/* Herd Reconciliation Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          ["Current Mobs", `${currentHead} hd`, "Active on farm"],
          ["Births Logged", `+${births}`, "Calvings"],
          ["Purchases / In", `+${purchases}`, "With NVD / NCHD"],
          ["Sales / Out", `-${sales}`, "Consigned off PIC"],
          ["Deaths", `-${deaths}`, "Mortality log"],
        ].map(([lbl, val, sub]) => (
          <div key={lbl} className="ftf-card p-3.5 text-center">
            <div className="text-[11px] text-[#6e6a60] dark:text-[#9eb0a3]">{lbl}</div>
            <div className="text-xl font-display font-bold text-[#1f3a2e] dark:text-[#eef3ec]">{val}</div>
            <div className="text-[10px] text-[#7c7669] dark:text-[#84998b]">{sub}</div>
          </div>
        ))}
      </div>

      {showDispatchForm ? (
        <form onSubmit={saveDispatch} className="ftf-card p-5 space-y-4 border-2 border-[#c8892f]/40">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-2">
              <Truck className="w-4 h-4 text-[#c8892f]" /> Element 4 · Pre-Dispatch Fit-to-Load &amp; NVD Record
            </h3>
            <button type="button" onClick={() => setShowDispatchForm(false)}><X className="w-4 h-4" /></button>
          </div>

          {selectedMobHolds.length > 0 ? (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-300 dark:border-red-700 p-3 text-xs text-red-900 dark:text-red-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <div>
                <strong>WHP / ESI HOLD DETECTED ON SELECTED MOB:</strong> {selectedMobHolds[0].productName} (WHP clear{" "}
                <strong>{selectedMobHolds[0].whpClearDate}</strong> · ESI clear <strong>{selectedMobHolds[0].esiClearDate}</strong>). Must be declared on eNVD!
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/40 p-2.5 text-xs text-emerald-900 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Automatic Check Passed: No active Element 2 WHP/ESI holds found on this mob.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Dispatch Date *</label>
              <input type="date" required className="ftf-input" value={dForm.date} onChange={(e) => setDForm({ ...dForm, date: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">eNVD / NVD Serial # *</label>
              <input required className="ftf-input font-mono-code" placeholder="e.g. E1234567" value={dForm.nvdSerial} onChange={(e) => setDForm({ ...dForm, nvdSerial: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Mob</label>
              <select
                className="ftf-input"
                value={dForm.mobId}
                onChange={(e) => {
                  const m = farm.mobs.find((x) => x.id === e.target.value);
                  setDForm({
                    ...dForm,
                    mobId: e.target.value,
                    livestockDesc: m ? m.name : dForm.livestockDesc,
                    headCount: m ? String(m.headCount) : dForm.headCount,
                  });
                }}
              >
                <option value="">— Custom Draft —</option>
                {farm.mobs.map((m) => (
                  <option key={m.id} value={m.id}>{m.name} ({m.headCount} hd)</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Head Count *</label>
              <input type="number" min="1" required className="ftf-input" value={dForm.headCount} onChange={(e) => setDForm({ ...dForm, headCount: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Destination Name *</label>
              <input required className="ftf-input" value={dForm.destinationName} onChange={(e) => setDForm({ ...dForm, destinationName: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Destination PIC</label>
              <input className="ftf-input font-mono-code uppercase" placeholder="e.g. NK123456" value={dForm.destinationPic} onChange={(e) => setDForm({ ...dForm, destinationPic: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Transporter &amp; Truck Rego</label>
              <input className="ftf-input" placeholder="Carrier & Rego" value={dForm.transporterName} onChange={(e) => setDForm({ ...dForm, transporterName: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Curfew / Water Off / Load</label>
              <div className="grid grid-cols-3 gap-1">
                <input className="ftf-input !px-1.5 !text-[11px]" title="Curfew start" value={dForm.curfewStartTime} onChange={(e) => setDForm({ ...dForm, curfewStartTime: e.target.value })} />
                <input className="ftf-input !px-1.5 !text-[11px]" title="Water off" value={dForm.waterOffTime} onChange={(e) => setDForm({ ...dForm, waterOffTime: e.target.value })} />
                <input className="ftf-input !px-1.5 !text-[11px]" title="Loading time" value={dForm.loadingTime} onChange={(e) => setDForm({ ...dForm, loadingTime: e.target.value })} />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs">
            <label className="flex items-center gap-2 font-semibold cursor-pointer">
              <input type="checkbox" checked={dForm.fitToLoadChecked} onChange={(e) => setDForm({ ...dForm, fitToLoadChecked: e.target.checked })} className="accent-[#1f3a2e]" />
              All cattle assessed Fit-to-Load (4 weight-bearing legs, no severe injury/prolapse/late pregnancy)
            </label>
            <label className="flex items-center gap-2 font-semibold cursor-pointer">
              <input type="checkbox" checked={dForm.whpEsiClearVerified} onChange={(e) => setDForm({ ...dForm, whpEsiClearVerified: e.target.checked })} className="accent-[#1f3a2e]" />
              WHP / ESI &amp; Chemical Residue Status Verified
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowDispatchForm(false)} className="ftf-btn ftf-btn-outline">Cancel</button>
            <button type="submit" className="ftf-btn ftf-btn-primary">Save Dispatch Record</button>
          </div>
        </form>
      ) : null}

      {showTxForm ? (
        <form onSubmit={saveTransaction} className="ftf-card p-5 space-y-4 border-2 border-[#1f3a2e]/25 dark:border-[#3c604e]">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#c8892f]" /> Element 5 · Log Livestock Movement, Sale, Purchase, Birth or Death
            </h3>
            <button type="button" onClick={() => setShowTxForm(false)}><X className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Date *</label>
              <input type="date" required className="ftf-input" value={txForm.date} onChange={(e) => setTxForm({ ...txForm, date: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Movement Type *</label>
              <select className="ftf-input" value={txForm.type} onChange={(e) => setTxForm({ ...txForm, type: e.target.value as LivestockTransaction["type"] })}>
                <option value="sale">Sale (Off-PIC)</option>
                <option value="purchase">Purchase (On-PIC)</option>
                <option value="agistment_in">Agistment In</option>
                <option value="agistment_out">Agistment Out</option>
                <option value="birth">Birth / Calving</option>
                <option value="death">Death / Mortality</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Adjust Mob Headcount</label>
              <select className="ftf-input" value={txForm.mobId} onChange={(e) => setTxForm({ ...txForm, mobId: e.target.value })}>
                <option value="">— Do not auto-adjust mob —</option>
                {farm.mobs.map((m) => (
                  <option key={m.id} value={m.id}>{m.name} ({m.headCount} hd)</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Head Count *</label>
              <input type="number" min="1" required className="ftf-input" value={txForm.headCount} onChange={(e) => setTxForm({ ...txForm, headCount: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Vendor / Buyer / Saleyard</label>
              <input className="ftf-input" placeholder="e.g. Northern Rivers Livestock Exchange" value={txForm.counterpartyName} onChange={(e) => setTxForm({ ...txForm, counterpartyName: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Counterparty PIC</label>
              <input className="ftf-input font-mono-code uppercase" placeholder="e.g. NJ248011" value={txForm.counterpartyPic} onChange={(e) => setTxForm({ ...txForm, counterpartyPic: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">NVD / eNVD Serial #</label>
              <input className="ftf-input font-mono-code" value={txForm.nvdSerial} onChange={(e) => setTxForm({ ...txForm, nvdSerial: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">NLIS Transfer Status (48h rule)</label>
              <select className="ftf-input" value={txForm.nlisStatus} onChange={(e) => setTxForm({ ...txForm, nlisStatus: e.target.value as LivestockTransaction["nlisStatus"] })}>
                <option value="pending">Pending (Due within 48h)</option>
                <option value="completed">Completed on NLIS Database</option>
                <option value="not_required">Not Required (Birth/Death)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Total Liveweight (kg, optional)</label>
              <input type="number" className="ftf-input" placeholder="e.g. 4200" value={txForm.totalLiveweightKg} onChange={(e) => setTxForm({ ...txForm, totalLiveweightKg: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Gross Price (AUD $)</label>
              <input type="number" step="0.01" className="ftf-input" placeholder="e.g. 16800" value={txForm.priceAud} onChange={(e) => setTxForm({ ...txForm, priceAud: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Agent Commission ($)</label>
              <input type="number" step="0.01" className="ftf-input" placeholder="0" value={txForm.agentFeesAud} onChange={(e) => setTxForm({ ...txForm, agentFeesAud: e.target.value })} />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">MLA Levies + Freight ($)</label>
              <input type="number" step="0.01" className="ftf-input" placeholder="0" value={txForm.leviesFreightAud} onChange={(e) => setTxForm({ ...txForm, leviesFreightAud: e.target.value })} />
            </div>
          </div>
          <input className="ftf-input" placeholder="Stock description, NCHD ref, or notes…" value={txForm.description} onChange={(e) => setTxForm({ ...txForm, description: e.target.value })} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowTxForm(false)} className="ftf-btn ftf-btn-outline">Cancel</button>
            <button type="submit" className="ftf-btn ftf-btn-primary">Save Movement</button>
          </div>
        </form>
      ) : null}

      {/* Element 5 Transactions & NLIS Table */}
      <div className="ftf-card overflow-x-auto">
        <div className="p-4 border-b border-[#ece3d1] dark:border-[#26382f] font-semibold text-[#1f3a2e] dark:text-[#eef3ec] text-sm">
          Livestock Transactions &amp; NLIS Transfer Register ({farm.transactions.length})
        </div>
        <table className="w-full text-sm text-left">
          <thead className="bg-[#f5efe3] dark:bg-[#1a2821] text-[#1f3a2e] dark:text-[#c7d9cc] text-xs uppercase">
            <tr>
              <th className="p-3">Date</th>
              <th className="p-3">Type</th>
              <th className="p-3">Stock &amp; Counterparty</th>
              <th className="p-3">NVD / PIC</th>
              <th className="p-3 text-right">Net AUD</th>
              <th className="p-3">NLIS Status</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eee6d8] dark:divide-[#24362d]">
            {farm.transactions.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-6 text-center text-xs text-[#6e6a60] dark:text-[#9eb0a3]">
                  No livestock movements logged yet.
                </td>
              </tr>
            ) : (
              farm.transactions.map((tx) => {
                const overdue = tx.nlisStatus === "pending" && daysBetween(tx.date) >= 2;
                const netAud =
                  tx.priceAud != null
                    ? tx.type === "sale"
                      ? tx.priceAud - (tx.agentFeesAud || 0) - (tx.leviesFreightAud || 0)
                      : tx.priceAud + (tx.agentFeesAud || 0) + (tx.leviesFreightAud || 0)
                    : null;
                return (
                  <tr key={tx.id} className="hover:bg-[#fbf8f2] dark:hover:bg-[#1a2821]/70">
                    <td className="p-3 font-mono-code text-xs">{tx.date}</td>
                    <td className="p-3 text-xs font-semibold uppercase">{tx.type.replace("_", " ")}</td>
                    <td className="p-3 text-xs">
                      <div className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">
                        {tx.headCount} head · {tx.description}
                      </div>
                      <div className="text-[#6e6a60] dark:text-[#9eb0a3]">{tx.counterpartyName || "On-farm"}</div>
                    </td>
                    <td className="p-3 font-mono-code text-xs">
                      <div>{tx.nvdSerial || "—"}</div>
                      <div className="text-[#6e6a60] dark:text-[#9eb0a3]">{tx.counterpartyPic || "—"}</div>
                    </td>
                    <td className="p-3 text-right font-mono-code text-xs font-bold">
                      {netAud !== null ? `$${netAud.toLocaleString("en-AU", { minimumFractionDigits: 2 })}` : "—"}
                    </td>
                    <td className="p-3 text-xs">
                      {tx.nlisStatus === "completed" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-300 font-semibold">
                          <CheckCircle2 className="w-3 h-3" /> Done {tx.nlisTransferDate}
                        </span>
                      ) : tx.nlisStatus === "pending" ? (
                        <button
                          type="button"
                          onClick={() => markNlisDone(tx.id)}
                          className={`px-2.5 py-0.5 rounded-full font-semibold ${
                            overdue
                              ? "bg-red-100 dark:bg-red-500/20 text-red-900 dark:text-red-300"
                              : "bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300"
                          }`}
                        >
                          {overdue ? "OVERDUE >48h · Mark Done" : "Pending · Mark Done"}
                        </button>
                      ) : (
                        <span className="text-[#7c7669] dark:text-[#84998b]">N/A</span>
                      )}
                    </td>
                    <td className="p-3 text-right">
                      <button type="button" onClick={() => onUpdateFarm((f) => ({ ...f, transactions: f.transactions.filter((x) => x.id !== tx.id) }))} className="text-neutral-400 hover:text-red-600">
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

      {/* Element 4 Dispatches Table */}
      <div className="ftf-card overflow-x-auto">
        <div className="p-4 border-b border-[#ece3d1] dark:border-[#26382f] font-semibold text-[#1f3a2e] dark:text-[#eef3ec] text-sm">
          Pre-Dispatch Fit-to-Load &amp; eNVD Consignments ({farm.dispatches.length})
        </div>
        <table className="w-full text-sm text-left">
          <thead className="bg-[#f5efe3] dark:bg-[#1a2821] text-[#1f3a2e] dark:text-[#c7d9cc] text-xs uppercase">
            <tr>
              <th className="p-3">Date / NVD</th>
              <th className="p-3">Stock</th>
              <th className="p-3">Destination &amp; Carrier</th>
              <th className="p-3">Curfew / Load</th>
              <th className="p-3">Checks</th>
              <th className="p-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eee6d8] dark:divide-[#24362d]">
            {farm.dispatches.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-5 text-center text-xs text-[#6e6a60] dark:text-[#9eb0a3]">No outgoing dispatches logged yet.</td>
              </tr>
            ) : (
              farm.dispatches.map((d) => (
                <tr key={d.id} className="hover:bg-[#fbf8f2] dark:hover:bg-[#1a2821]/70">
                  <td className="p-3 font-mono-code text-xs">
                    <div>{d.date}</div>
                    <div className="text-[#c8892f] dark:text-[#e2a94c] font-bold">{d.nvdSerial}</div>
                  </td>
                  <td className="p-3 text-xs font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">
                    {d.headCount} head · {d.livestockDesc}
                  </td>
                  <td className="p-3 text-xs">
                    <div>{d.destinationName} ({d.destinationPic || "—"})</div>
                    <div className="text-[#6e6a60] dark:text-[#9eb0a3]">{d.transporterName}</div>
                  </td>
                  <td className="p-3 font-mono-code text-xs">
                    Curfew {d.curfewStartTime} · Load {d.loadingTime}
                  </td>
                  <td className="p-3 text-xs">
                    {d.fitToLoadChecked && d.whpEsiClearVerified ? (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-300 font-semibold">
                        Fit &amp; Clear
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 font-semibold">
                        Check Flags
                      </span>
                    )}
                  </td>
                  <td className="p-3 text-right">
                    <button type="button" onClick={() => onUpdateFarm((f) => ({ ...f, dispatches: f.dispatches.filter((x) => x.id !== d.id) }))} className="text-neutral-400 hover:text-red-600">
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
