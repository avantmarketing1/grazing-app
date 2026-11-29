import React, { useEffect, useMemo, useState } from "react";
import { Award, CloudRain, Copy, DollarSign, ExternalLink, HeartHandshake, Plus, Printer, QrCode, ShieldCheck, Trash2, UserCheck, X } from "lucide-react";
import QRCode from "qrcode";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../api";
import { todayIso, type LpaAuditSummary } from "../engine/lpaEngine";
import type { FarmExpense, GrazingFarm, HusbandryEvent, TrainingRecord, VisitorLogEntry } from "../types";
import { exportBiosecurityGateSignPdf } from "../utils/pdfExport";

interface Props {
  farm: GrazingFarm;
  audit?: LpaAuditSummary;
  isDark?: boolean;
  onUpdateFarm: (updater: (f: GrazingFarm) => GrazingFarm) => void;
  onFlash: (msg: string) => void;
}

// ============================================================================
// LPA ELEMENTS 6 & 7: BIOSECURITY & ANIMAL WELFARE
// ============================================================================
export function BiosecurityWelfareView({ farm, onUpdateFarm, onFlash }: Props) {
  const [showVisitor, setShowVisitor] = useState(false);
  const [showTraining, setShowTraining] = useState(false);
  const [showHusbandry, setShowHusbandry] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");

  const gateUrl = farm.gateToken
    ? `${window.location.origin}/grazing/app/gate/${encodeURIComponent(farm.gateToken)}`
    : "";

  useEffect(() => {
    if (!gateUrl) {
      setQrDataUrl("");
      return;
    }
    QRCode.toDataURL(gateUrl, { width: 420, margin: 2, color: { dark: "#1f3a2e", light: "#ffffff" } })
      .then((u) => setQrDataUrl(u))
      .catch(() => setQrDataUrl(""));
  }, [gateUrl]);

  const [vForm, setVForm] = useState<Omit<VisitorLogEntry, "id">>({
    date: todayIso(),
    visitorName: "",
    company: "",
    vehicleRego: "",
    purpose: "Livestock carrier / Vet / Contractor",
    visitedOtherLivestock7d: false,
    vehicleWashdownVerified: true,
    areasAccessed: "Yards & Loading Ramp",
  });

  const [tForm, setTForm] = useState<Omit<TrainingRecord, "id">>({
    personName: farm.ownerName || "",
    role: "Owner / Manager",
    courseName: "LPA Learning — Animal Welfare & Biosecurity",
    completedDate: todayIso(),
    certificateRef: "",
    expiryDate: "",
  });

  const [hForm, setHForm] = useState<Omit<HusbandryEvent, "id">>({
    date: todayIso(),
    mobId: farm.mobs[0]?.id || null,
    mobOrAnimalDesc: farm.mobs[0]?.name || "Calves",
    headCount: 10,
    procedure: "marking_castration",
    painReliefUsed: "Tri-Solfen + Meloxicam (Buccalgesic)",
    operator: farm.ownerName || "",
    notes: "",
  });

  const bp = farm.biosecurityPlan;
  const wp = farm.welfarePlan;

  return (
    <div className="space-y-6">
      <div>
        <div className="text-xs font-bold uppercase tracking-wider text-[#c8892f] dark:text-[#e2a94c]">LPA Elements 6 &amp; 7 · June 2024 Standard</div>
        <h2 className="text-2xl font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">On-Farm Biosecurity &amp; Animal Welfare</h2>
        <p className="text-sm text-[#6e6a60] dark:text-[#9eb0a3]">
          Maintain your annual Farm Biosecurity Plan, visitor logs, Animal Welfare Management Plan, LPA Learning certificates, and pain-relief husbandry logs.
        </p>
      </div>

      {/* Side-by-side Mandatory Plans */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Element 6 Biosecurity Plan */}
        <div className="ftf-card p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-base text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#c8892f]" /> Element 6 · Farm Biosecurity Plan
            </h3>
            <span className="font-mono-code text-[11px] text-[#6e6a60] dark:text-[#9eb0a3]">Reviewed: {bp.lastReviewedDate || "—"}</span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Last Plan Review Date</label>
              <input
                type="date"
                className="ftf-input !text-xs"
                value={bp.lastReviewedDate}
                onChange={(e) => onUpdateFarm((f) => ({ ...f, biosecurityPlan: { ...f.biosecurityPlan, lastReviewedDate: e.target.value } }))}
              />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Stock Isolation Period (days)</label>
              <input
                type="number"
                className="ftf-input !text-xs"
                value={bp.incomingStockIsolationDays}
                onChange={(e) => onUpdateFarm((f) => ({ ...f, biosecurityPlan: { ...f.biosecurityPlan, incomingStockIsolationDays: Number(e.target.value || 14) } }))}
              />
            </div>
          </div>

          <div className="space-y-1.5 pt-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={bp.farmEntrySignage}
                onChange={(e) => onUpdateFarm((f) => ({ ...f, biosecurityPlan: { ...f.biosecurityPlan, farmEntrySignage: e.target.checked } }))}
                className="accent-[#1f3a2e]"
              />
              Biosecurity gate signage installed at property entry
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={bp.visitorCleanDownRequired}
                onChange={(e) => onUpdateFarm((f) => ({ ...f, biosecurityPlan: { ...f.biosecurityPlan, visitorCleanDownRequired: e.target.checked } }))}
                className="accent-[#1f3a2e]"
              />
              Contractor / livestock vehicle clean-down &amp; washdown enforced
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={bp.incomingHealthDeclarationRequired}
                onChange={(e) =>
                  onUpdateFarm((f) => ({ ...f, biosecurityPlan: { ...f.biosecurityPlan, incomingHealthDeclarationRequired: e.target.checked } }))
                }
                className="accent-[#1f3a2e]"
              />
              National Cattle Health Declaration (NCHD) requested for introduced stock
            </label>
          </div>

          <div>
            <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Feral Animal &amp; Boundary Fence Controls</label>
            <textarea
              rows={2}
              className="ftf-input !text-xs"
              value={bp.feralAnimalControlNotes}
              onChange={(e) => onUpdateFarm((f) => ({ ...f, biosecurityPlan: { ...f.biosecurityPlan, feralAnimalControlNotes: e.target.value } }))}
            />
          </div>
          <div>
            <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Weed Hygiene &amp; Emergency Disease Contact</label>
            <input
              className="ftf-input !text-xs"
              value={bp.emergencyDiseaseContact}
              onChange={(e) => onUpdateFarm((f) => ({ ...f, biosecurityPlan: { ...f.biosecurityPlan, emergencyDiseaseContact: e.target.value } }))}
            />
          </div>
        </div>

        {/* Element 7 Animal Welfare Plan */}
        <div className="ftf-card p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-base text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-2">
              <HeartHandshake className="w-4 h-4 text-[#c8892f]" /> Element 7 · Animal Welfare Plan
            </h3>
            <span className="font-mono-code text-[11px] text-[#6e6a60] dark:text-[#9eb0a3]">Reviewed: {wp.lastReviewedDate || "—"}</span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Last Welfare Review Date</label>
              <input
                type="date"
                className="ftf-input !text-xs"
                value={wp.lastReviewedDate}
                onChange={(e) => onUpdateFarm((f) => ({ ...f, welfarePlan: { ...f.welfarePlan, lastReviewedDate: e.target.value } }))}
              />
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">District Vet / Clinic Contact</label>
              <input
                className="ftf-input !text-xs"
                value={wp.vetClinicContact}
                onChange={(e) => onUpdateFarm((f) => ({ ...f, welfarePlan: { ...f.welfarePlan, vetClinicContact: e.target.value } }))}
              />
            </div>
          </div>

          <div className="space-y-1.5 pt-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={wp.standardsCopyHeld}
                onChange={(e) => onUpdateFarm((f) => ({ ...f, welfarePlan: { ...f.welfarePlan, standardsCopyHeld: e.target.checked } }))}
                className="accent-[#1f3a2e]"
              />
              Current copy of Australian Animal Welfare Standards &amp; Guidelines for Cattle held
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={wp.lowStressHandlingProtocol}
                onChange={(e) => onUpdateFarm((f) => ({ ...f, welfarePlan: { ...f.welfarePlan, lowStressHandlingProtocol: e.target.checked } }))}
                className="accent-[#1f3a2e]"
              />
              Low-stress stockhandling &amp; electric prod restriction applied in yards
            </label>
          </div>

          <div>
            <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Shade, Water &amp; Extreme Weather Plan</label>
            <textarea
              rows={2}
              className="ftf-input !text-xs"
              value={wp.shadeAndWaterPlan}
              onChange={(e) => onUpdateFarm((f) => ({ ...f, welfarePlan: { ...f.welfarePlan, shadeAndWaterPlan: e.target.value } }))}
            />
          </div>
          <div>
            <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Humane Euthanasia Protocol</label>
            <input
              className="ftf-input !text-xs"
              value={wp.euthanasiaProtocol}
              onChange={(e) => onUpdateFarm((f) => ({ ...f, welfarePlan: { ...f.welfarePlan, euthanasiaProtocol: e.target.value } }))}
            />
          </div>
        </div>
      </div>

      {/* Front-Gate QR Code Biosecurity Sign-In Card (LPA Element 6) */}
      <div className="ftf-card p-5 bg-gradient-to-r from-[#1f3a2e] to-[#284d3c] dark:from-[#152820] dark:to-[#1d3b2d] text-[#fbf8f2] border-[#1f3a2e] dark:border-[#2c4d3e]">
        <div className="flex flex-col md:flex-row items-center justify-between gap-5">
          <div className="space-y-2 flex-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#e2b46b]">
              <QrCode className="w-4 h-4" /> LPA Element 6 · Front-Gate QR Biosecurity Sign-In
            </div>
            <h3 className="text-xl font-semibold">Let Visitors &amp; Carriers Sign In From Their Phone</h3>
            <p className="text-xs sm:text-sm text-[#d6e1d7] max-w-2xl">
              Print and laminate this A4 gate sign for your front gate or loading ramp. Livestock carriers, vets, and contractors simply scan the QR
              code with their phone camera (no account required) — their name, vehicle rego, and washdown declaration flow straight into your Visitor
              Log below.
            </p>
            <div className="max-w-md pt-0.5">
              <label className="block text-[11px] font-semibold text-[#e2b46b] mb-1">
                Farm Address shown next to PIC on Gate Sign-In Form &amp; Printable Sign
              </label>
              <input
                value={farm.address}
                onChange={(e) => onUpdateFarm((f) => ({ ...f, address: e.target.value }))}
                placeholder="e.g. 123 Koonorigan Rd, Koonorigan NSW 2480"
                className="w-full rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs text-white placeholder:text-white/50 focus:outline-none focus:border-[#e2b46b]"
              />
            </div>
            {gateUrl ? (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={!qrDataUrl}
                  onClick={() => {
                    if (qrDataUrl) exportBiosecurityGateSignPdf(farm, qrDataUrl, gateUrl);
                    onFlash("Downloaded laminate-ready A4 Biosecurity Gate QR Sign PDF!");
                  }}
                  className="ftf-btn ftf-btn-ochre !text-xs disabled:opacity-50"
                >
                  <Printer className="w-4 h-4" /> Print A4 Gate Sign PDF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(gateUrl).catch(() => {});
                    onFlash("Copied Front-Gate Biosecurity Sign-In URL!");
                  }}
                  className="ftf-btn bg-white/15 hover:bg-white/25 text-white !text-xs"
                >
                  <Copy className="w-3.5 h-3.5" /> Copy Gate Link
                </button>
                <a
                  href={gateUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="ftf-btn bg-white/10 hover:bg-white/20 text-[#e2b46b] !text-xs"
                >
                  Preview Gate Form <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            ) : (
              <p className="text-xs text-[#e2b46b]">Sync your property once online to generate your unique Front-Gate QR Code.</p>
            )}
          </div>
          {qrDataUrl ? (
            <div className="bg-white p-2.5 rounded-2xl shadow-lg shrink-0 text-center">
              <img src={qrDataUrl} alt="Biosecurity Gate QR Code" className="w-32 h-32 rounded-lg" />
              <div className="text-[10px] font-bold text-[#1f3a2e] mt-1">SCAN AT GATE</div>
            </div>
          ) : null}
        </div>
      </div>

      {/* Action Buttons for Logs */}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setShowVisitor((v) => !v)} className="ftf-btn ftf-btn-outline">
          <UserCheck className="w-4 h-4" /> + Visitor / Contractor Log
        </button>
        <button type="button" onClick={() => setShowTraining((v) => !v)} className="ftf-btn ftf-btn-outline">
          <Award className="w-4 h-4" /> + Staff Training / LPA Learning Cert
        </button>
        <button type="button" onClick={() => setShowHusbandry((v) => !v)} className="ftf-btn ftf-btn-primary">
          <Plus className="w-4 h-4" /> + Husbandry &amp; Pain Relief Event
        </button>
      </div>

      {showVisitor ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onUpdateFarm((f) => ({ ...f, visitorLogs: [{ ...vForm, id: `vis_${crypto.randomUUID().slice(0, 8)}` }, ...f.visitorLogs] }));
            setShowVisitor(false);
            onFlash("Visitor / contractor entry logged.");
          }}
          className="ftf-card p-4 space-y-3 border-2 border-[#1f3a2e]/25 text-xs"
        >
          <div className="flex items-center justify-between">
            <h4 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Element 6 · Log Visitor / Contractor Entry</h4>
            <button type="button" onClick={() => setShowVisitor(false)}><X className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <input type="date" className="ftf-input !text-xs" value={vForm.date} onChange={(e) => setVForm({ ...vForm, date: e.target.value })} />
            <input required className="ftf-input !text-xs" placeholder="Visitor Name *" value={vForm.visitorName} onChange={(e) => setVForm({ ...vForm, visitorName: e.target.value })} />
            <input className="ftf-input !text-xs" placeholder="Company / Role" value={vForm.company} onChange={(e) => setVForm({ ...vForm, company: e.target.value })} />
            <input className="ftf-input !text-xs uppercase" placeholder="Vehicle Rego" value={vForm.vehicleRego} onChange={(e) => setVForm({ ...vForm, vehicleRego: e.target.value })} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={vForm.vehicleWashdownVerified} onChange={(e) => setVForm({ ...vForm, vehicleWashdownVerified: e.target.checked })} className="accent-[#1f3a2e]" />
              Vehicle &amp; boots clean / weed-free verified
            </label>
            <button type="submit" className="ftf-btn ftf-btn-primary !py-1.5 !text-xs">Save Visitor</button>
          </div>
        </form>
      ) : null}

      {showTraining ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onUpdateFarm((f) => ({ ...f, trainingRecords: [{ ...tForm, id: `trn_${crypto.randomUUID().slice(0, 8)}` }, ...f.trainingRecords] }));
            setShowTraining(false);
            onFlash("Training / LPA Learning certificate added.");
          }}
          className="ftf-card p-4 space-y-3 border-2 border-[#c8892f]/40 text-xs"
        >
          <div className="flex items-center justify-between">
            <h4 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Element 7 · Add Staff Training / LPA Learning Certificate</h4>
            <button type="button" onClick={() => setShowTraining(false)}><X className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <input required className="ftf-input !text-xs" placeholder="Person Name *" value={tForm.personName} onChange={(e) => setTForm({ ...tForm, personName: e.target.value })} />
            <input required className="ftf-input !text-xs" placeholder="Course (e.g. LPA Learning, ChemCert)" value={tForm.courseName} onChange={(e) => setTForm({ ...tForm, courseName: e.target.value })} />
            <input type="date" className="ftf-input !text-xs" value={tForm.completedDate} onChange={(e) => setTForm({ ...tForm, completedDate: e.target.value })} />
            <input className="ftf-input !text-xs" placeholder="Certificate # / Ref" value={tForm.certificateRef} onChange={(e) => setTForm({ ...tForm, certificateRef: e.target.value })} />
          </div>
          <div className="flex justify-end">
            <button type="submit" className="ftf-btn ftf-btn-primary !py-1.5 !text-xs">Save Certificate</button>
          </div>
        </form>
      ) : null}

      {showHusbandry ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onUpdateFarm((f) => ({ ...f, husbandryEvents: [{ ...hForm, id: `hus_${crypto.randomUUID().slice(0, 8)}` }, ...f.husbandryEvents] }));
            setShowHusbandry(false);
            onFlash("Husbandry & pain relief event logged.");
          }}
          className="ftf-card p-4 space-y-3 border-2 border-[#1f3a2e]/25 text-xs"
        >
          <div className="flex items-center justify-between">
            <h4 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Element 7 · Log Husbandry &amp; Pain Relief Procedure</h4>
            <button type="button" onClick={() => setShowHusbandry(false)}><X className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <input type="date" className="ftf-input !text-xs" value={hForm.date} onChange={(e) => setHForm({ ...hForm, date: e.target.value })} />
            <select className="ftf-input !text-xs" value={hForm.procedure} onChange={(e) => setHForm({ ...hForm, procedure: e.target.value as HusbandryEvent["procedure"] })}>
              <option value="marking_castration">Calf Marking / Castration</option>
              <option value="disbudding_dehorning">Disbudding / Dehorning</option>
              <option value="branding_tagging">NLIS Tagging / Branding</option>
              <option value="pregnancy_testing">Pregnancy Testing</option>
              <option value="weaning">Low-Stress Weaning</option>
              <option value="vet_inspection">Veterinary Inspection</option>
              <option value="euthanasia_mortality">Humane Euthanasia / Mortality</option>
            </select>
            <input required className="ftf-input !text-xs" placeholder="Mob / Stock" value={hForm.mobOrAnimalDesc} onChange={(e) => setHForm({ ...hForm, mobOrAnimalDesc: e.target.value })} />
            <input type="number" min="1" className="ftf-input !text-xs" value={hForm.headCount} onChange={(e) => setHForm({ ...hForm, headCount: Number(e.target.value || 1) })} />
            <input className="ftf-input !text-xs sm:col-span-2" placeholder="Pain relief / anaesthetic used (e.g. Tri-Solfen, Meloxicam)" value={hForm.painReliefUsed} onChange={(e) => setHForm({ ...hForm, painReliefUsed: e.target.value })} />
            <input className="ftf-input !text-xs sm:col-span-2" placeholder="Operator & notes" value={hForm.notes} onChange={(e) => setHForm({ ...hForm, notes: e.target.value })} />
          </div>
          <div className="flex justify-end">
            <button type="submit" className="ftf-btn ftf-btn-primary !py-1.5 !text-xs">Save Husbandry Event</button>
          </div>
        </form>
      ) : null}

      {/* Logs Summary Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="ftf-card p-4 space-y-2">
          <h4 className="font-semibold text-sm text-[#1f3a2e] dark:text-[#eef3ec]">Visitor Log ({farm.visitorLogs.length})</h4>
          {farm.visitorLogs.length === 0 ? (
            <p className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">No visitors logged yet.</p>
          ) : (
            farm.visitorLogs.map((v) => (
              <div key={v.id} className="rounded-lg bg-[#fbf8f2] dark:bg-[#1a2821] p-2.5 text-xs flex justify-between gap-2">
                <div>
                  <div className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-1.5 flex-wrap">
                    <span>{v.visitorName} ({v.company || "Visitor"})</span>
                    {v.source === "qr_gate" ? (
                      <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-emerald-100 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-300">
                        QR GATE
                      </span>
                    ) : null}
                  </div>
                  <div className="text-[11px] text-[#6e6a60] dark:text-[#9eb0a3]">
                    {v.date} · {v.vehicleRego} · {v.vehicleWashdownVerified ? "Clean ✓" : "Check"}
                    {v.visitedOtherLivestock7d ? " · ⚠ Other stock <7d" : ""}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (v.source === "qr_gate") api.deleteGateVisitor(v.id).catch(() => {});
                    onUpdateFarm((f) => ({ ...f, visitorLogs: f.visitorLogs.filter((x) => x.id !== v.id) }));
                  }}
                  className="text-neutral-400 hover:text-red-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="ftf-card p-4 space-y-2">
          <h4 className="font-semibold text-sm text-[#1f3a2e] dark:text-[#eef3ec]">Training &amp; Competency ({farm.trainingRecords.length})</h4>
          {farm.trainingRecords.length === 0 ? (
            <p className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">Add LPA Learning or ChemCert certificates to pass Element 7 audits.</p>
          ) : (
            farm.trainingRecords.map((t) => (
              <div key={t.id} className="rounded-lg bg-[#fbf8f2] dark:bg-[#1a2821] p-2.5 text-xs flex justify-between gap-2">
                <div>
                  <div className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">{t.personName}</div>
                  <div className="text-[11px] text-[#5e5a52] dark:text-[#b6c6ba]">{t.courseName}</div>
                  <div className="text-[10px] text-[#6e6a60] dark:text-[#9eb0a3]">{t.completedDate} {t.certificateRef ? `· #${t.certificateRef}` : ""}</div>
                </div>
                <button type="button" onClick={() => onUpdateFarm((f) => ({ ...f, trainingRecords: f.trainingRecords.filter((x) => x.id !== t.id) }))} className="text-neutral-400 hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            ))
          )}
        </div>

        <div className="ftf-card p-4 space-y-2">
          <h4 className="font-semibold text-sm text-[#1f3a2e] dark:text-[#eef3ec]">Husbandry &amp; Pain Relief ({farm.husbandryEvents.length})</h4>
          {farm.husbandryEvents.length === 0 ? (
            <p className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">No husbandry procedures logged yet.</p>
          ) : (
            farm.husbandryEvents.map((h) => (
              <div key={h.id} className="rounded-lg bg-[#fbf8f2] dark:bg-[#1a2821] p-2.5 text-xs flex justify-between gap-2">
                <div>
                  <div className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] capitalize">{h.procedure.replace(/_/g, " ")} ({h.headCount} hd)</div>
                  <div className="text-[11px] text-[#c8892f] dark:text-[#e2a94c]">Pain relief: {h.painReliefUsed || "N/A"}</div>
                  <div className="text-[10px] text-[#6e6a60] dark:text-[#9eb0a3]">{h.date} · {h.mobOrAnimalDesc}</div>
                </div>
                <button type="button" onClick={() => onUpdateFarm((f) => ({ ...f, husbandryEvents: f.husbandryEvents.filter((x) => x.id !== h.id) }))} className="text-neutral-400 hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// CATTLE BUSINESS FINANCIALS & RAINFALL TRACKER
// ============================================================================
export function BusinessAndRainfallView({ farm, audit, isDark = false, onUpdateFarm, onFlash }: Props) {
  const [expForm, setExpForm] = useState({
    date: todayIso(),
    category: "fencing_water" as FarmExpense["category"],
    supplier: "",
    description: "",
    amountAud: "",
    gstIncluded: true,
  });
  const [rainDate, setRainDate] = useState(todayIso());
  const [rainMm, setRainMm] = useState("");
  const [rainNotes, setRainNotes] = useState("");

  const monthlyRain = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of farm.rainfallLogs) {
      const m = r.date.slice(0, 7);
      map.set(m, Number(((map.get(m) || 0) + r.mm).toFixed(1)));
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-12)
      .map(([month, mm]) => ({ month, mm }));
  }, [farm.rainfallLogs]);

  const gridStroke = isDark ? "#24362d" : "#efe8da";
  const tickFill = isDark ? "#9eb0a3" : "#5a564e";

  const marginPerHead = audit && audit.totalHead > 0 ? audit.grossMarginAud / audit.totalHead : 0;
  const marginPerHa = audit && audit.totalGrazableHa > 0 ? audit.grossMarginAud / audit.totalGrazableHa : 0;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Cattle Business Financials &amp; Rainfall Log</h2>
        <p className="text-sm text-[#6e6a60] dark:text-[#9eb0a3]">
          Track farm expenses, livestock gross margins per head and per hectare, and paddock rainfall gauges.
        </p>
      </div>

      {audit ? (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="ftf-card p-4">
            <div className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">Net Cattle Sales</div>
            <div className="text-xl font-display font-bold text-emerald-700 dark:text-emerald-400 mt-1">
              ${Math.round(audit.totalSalesNetAud).toLocaleString()}
            </div>
          </div>
          <div className="ftf-card p-4">
            <div className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">Purchases &amp; Expenses</div>
            <div className="text-xl font-display font-bold text-[#1f3a2e] dark:text-[#eef3ec] mt-1">
              ${Math.round(audit.totalExpensesAud).toLocaleString()}
            </div>
          </div>
          <div className="ftf-card p-4">
            <div className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">Gross Margin</div>
            <div className={`text-xl font-display font-bold mt-1 ${audit.grossMarginAud < 0 ? "text-red-600 dark:text-red-400" : "text-[#c8892f] dark:text-[#e2a94c]"}`}>
              ${Math.round(audit.grossMarginAud).toLocaleString()}
            </div>
          </div>
          <div className="ftf-card p-4">
            <div className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">Margin / Head</div>
            <div className="text-xl font-display font-bold text-[#1f3a2e] dark:text-[#eef3ec] mt-1">
              ${Math.round(marginPerHead).toLocaleString()}
            </div>
          </div>
          <div className="ftf-card p-4">
            <div className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">Margin / Grazable Ha</div>
            <div className="text-xl font-display font-bold text-[#1f3a2e] dark:text-[#eef3ec] mt-1">
              ${Math.round(marginPerHa).toLocaleString()}
            </div>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Expenses Logger */}
        <div className="ftf-card p-5 space-y-4">
          <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-[#c8892f]" /> Record Operating Expense
          </h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!expForm.amountAud) return;
              const rec: FarmExpense = {
                id: `exp_${crypto.randomUUID().slice(0, 8)}`,
                date: expForm.date,
                category: expForm.category,
                supplier: expForm.supplier.trim(),
                description: expForm.description.trim() || expForm.category.replace("_", " "),
                amountAud: Number(expForm.amountAud),
                gstIncluded: expForm.gstIncluded,
              };
              onUpdateFarm((f) => ({ ...f, expenses: [rec, ...f.expenses] }));
              setExpForm({ ...expForm, supplier: "", description: "", amountAud: "" });
              onFlash("Expense recorded.");
            }}
            className="grid grid-cols-2 gap-2.5 text-xs"
          >
            <input type="date" className="ftf-input !text-xs" value={expForm.date} onChange={(e) => setExpForm({ ...expForm, date: e.target.value })} />
            <select className="ftf-input !text-xs" value={expForm.category} onChange={(e) => setExpForm({ ...expForm, category: e.target.value as FarmExpense["category"] })}>
              <option value="fencing_water">Electric Fencing &amp; Water</option>
              <option value="vet_chemicals">Vet &amp; Animal Health</option>
              <option value="fodder_supplements">Fodder, Hay &amp; Lick</option>
              <option value="pasture_seed">Pasture Seed &amp; Compost</option>
              <option value="freight_agents">Freight &amp; Agents</option>
              <option value="agistment">Agistment</option>
              <option value="fuel_machinery">Fuel &amp; Machinery</option>
              <option value="other">Other Farm Cost</option>
            </select>
            <input className="ftf-input !text-xs" placeholder="Supplier (e.g. Norco Rural)" value={expForm.supplier} onChange={(e) => setExpForm({ ...expForm, supplier: e.target.value })} />
            <input type="number" step="0.01" required className="ftf-input !text-xs" placeholder="Amount AUD $" value={expForm.amountAud} onChange={(e) => setExpForm({ ...expForm, amountAud: e.target.value })} />
            <input className="ftf-input !text-xs col-span-2" placeholder="Description (e.g. Gallagher energiser, 4 reels polybraid)" value={expForm.description} onChange={(e) => setExpForm({ ...expForm, description: e.target.value })} />
            <button type="submit" className="ftf-btn ftf-btn-primary col-span-2 !py-2 !text-xs">+ Add Expense</button>
          </form>

          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {farm.expenses.map((ex) => (
              <div key={ex.id} className="rounded-lg bg-[#fbf8f2] dark:bg-[#1a2821] p-2.5 text-xs flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">{ex.description}</div>
                  <div className="text-[11px] text-[#6e6a60] dark:text-[#9eb0a3]">{ex.date} · {ex.supplier} · {ex.category.replace("_", " ")}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <strong className="font-mono-code">${ex.amountAud.toFixed(2)}</strong>
                  <button type="button" onClick={() => onUpdateFarm((f) => ({ ...f, expenses: f.expenses.filter((x) => x.id !== ex.id) }))} className="text-neutral-400 hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Rainfall Gauge & Chart */}
        <div className="ftf-card p-5 space-y-4">
          <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-2">
            <CloudRain className="w-4 h-4 text-sky-600 dark:text-sky-400" /> Farm Rainfall Gauge (12m: {audit?.rainfall12mMm ?? 0} mm)
          </h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!rainMm) return;
              onUpdateFarm((f) => ({
                ...f,
                rainfallLogs: [{ id: `rn_${crypto.randomUUID().slice(0, 8)}`, date: rainDate, mm: Number(rainMm), notes: rainNotes.trim() }, ...f.rainfallLogs],
              }));
              setRainMm("");
              setRainNotes("");
              onFlash(`Logged ${rainMm} mm rainfall.`);
            }}
            className="grid grid-cols-3 gap-2 text-xs"
          >
            <input type="date" className="ftf-input !text-xs" value={rainDate} onChange={(e) => setRainDate(e.target.value)} />
            <input type="number" step="0.5" required className="ftf-input !text-xs" placeholder="Rain (mm)" value={rainMm} onChange={(e) => setRainMm(e.target.value)} />
            <button type="submit" className="ftf-btn ftf-btn-primary !py-2 !text-xs">+ Log Rain</button>
          </form>

          {monthlyRain.length > 0 ? (
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyRain}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                  <XAxis dataKey="month" tick={{ fontSize: 10, fill: tickFill }} />
                  <YAxis tick={{ fontSize: 10, fill: tickFill }} />
                  <Tooltip />
                  <Bar dataKey="mm" fill={isDark ? "#38bdf8" : "#0284c7"} radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-xs text-[#6e6a60] dark:text-[#9eb0a3] bg-[#fbf8f2] dark:bg-[#1a2821] rounded-xl p-4">
              Log rainfall readings to track subtropical pasture growth windows &amp; rolling 12-month totals.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
