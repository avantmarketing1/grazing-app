import React, { useRef, useState } from "react";
import { AlertTriangle, Download, Plus, Scale, ShieldAlert, Tag, Trash2, Upload, Users, X } from "lucide-react";
import { CATTLE_CLASS_META, daysBetween, getMobTreatmentHolds, todayIso } from "../engine/lpaEngine";
import type { CattleClass, CattleMob, GrazingFarm, IndividualAnimal } from "../types";
import { exportNlisAnimalsCsv, parseNlisCsv, type ParsedNlisRow } from "../utils/nlisCsv";

interface Props {
  farm: GrazingFarm;
  onUpdateFarm: (updater: (f: GrazingFarm) => GrazingFarm) => void;
  onFlash: (msg: string) => void;
}

export function HerdAndMobsView({ farm, onUpdateFarm, onFlash }: Props) {
  const [subTab, setSubTab] = useState<"mobs" | "animals">("mobs");
  const [showMobForm, setShowMobForm] = useState(false);
  const [showAnimalForm, setShowAnimalForm] = useState(false);
  const [showCsvImport, setShowCsvImport] = useState(false);
  const [csvRaw, setCsvRaw] = useState("");
  const [csvParsed, setCsvParsed] = useState<ParsedNlisRow[]>([]);
  const [csvTargetMobId, setCsvTargetMobId] = useState(farm.mobs[0]?.id || "");
  const [csvDefaultDate, setCsvDefaultDate] = useState(todayIso());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [weightTargetId, setWeightTargetId] = useState<string | null>(null);
  const [newWeightKg, setNewWeightKg] = useState("");
  const [newWeightDate, setNewWeightDate] = useState(todayIso());

  const [mobForm, setMobForm] = useState({
    id: "",
    name: "",
    cattleClass: "cows_with_calves" as CattleClass,
    breed: "Angus / Brangus",
    headCount: "25",
    avgWeightKg: "550",
    dsePerHead: "15",
    currentPaddockId: "",
    hgpTreated: false,
    notes: "",
  });

  const [animalForm, setAnimalForm] = useState({
    visualTag: "",
    nlisRfid: "",
    name: "",
    mobId: farm.mobs[0]?.id || "",
    breed: "Angus",
    sex: "female" as IndividualAnimal["sex"],
    dob: "",
    sire: "",
    dam: "",
    weightKg: "",
    hgpTreated: false,
    hgpEarPunchVerified: false,
    notes: "",
  });

  const paddockMap = new Map(farm.paddocks.map((p) => [p.id, p]));
  const mobMap = new Map(farm.mobs.map((m) => [m.id, m]));

  const saveMob = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mobForm.name.trim()) return;
    const item: CattleMob = {
      id: mobForm.id || `mob_${crypto.randomUUID().slice(0, 8)}`,
      name: mobForm.name.trim(),
      cattleClass: mobForm.cattleClass,
      breed: mobForm.breed.trim(),
      headCount: Math.max(0, Number(mobForm.headCount || 0)),
      avgWeightKg: Math.max(0, Number(mobForm.avgWeightKg || 0)),
      dsePerHead: Math.max(1, Number(mobForm.dsePerHead || 8)),
      currentPaddockId: mobForm.currentPaddockId || null,
      enteredCurrentPaddockDate: mobForm.currentPaddockId ? todayIso() : null,
      hgpTreated: mobForm.hgpTreated,
      notes: mobForm.notes.trim(),
    };

    onUpdateFarm((f) => ({
      ...f,
      mobs: mobForm.id ? f.mobs.map((m) => (m.id === mobForm.id ? { ...item, enteredCurrentPaddockDate: m.enteredCurrentPaddockDate || item.enteredCurrentPaddockDate } : m)) : [item, ...f.mobs],
    }));
    setShowMobForm(false);
    setMobForm({
      id: "",
      name: "",
      cattleClass: "cows_with_calves",
      breed: "Angus / Brangus",
      headCount: "25",
      avgWeightKg: "550",
      dsePerHead: "15",
      currentPaddockId: "",
      hgpTreated: false,
      notes: "",
    });
    onFlash(`Saved mob "${item.name}".`);
  };

  const editMob = (m: CattleMob) => {
    setMobForm({
      id: m.id,
      name: m.name,
      cattleClass: m.cattleClass,
      breed: m.breed,
      headCount: String(m.headCount),
      avgWeightKg: String(m.avgWeightKg),
      dsePerHead: String(m.dsePerHead),
      currentPaddockId: m.currentPaddockId || "",
      hgpTreated: m.hgpTreated,
      notes: m.notes,
    });
    setShowMobForm(true);
  };

  const saveAnimal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!animalForm.visualTag.trim() && !animalForm.nlisRfid.trim()) return;
    const w = animalForm.weightKg ? [{ date: todayIso(), kg: Number(animalForm.weightKg) }] : [];
    const animal: IndividualAnimal = {
      id: `cow_${crypto.randomUUID().slice(0, 8)}`,
      visualTag: animalForm.visualTag.trim(),
      nlisRfid: animalForm.nlisRfid.trim(),
      name: animalForm.name.trim(),
      mobId: animalForm.mobId || null,
      breed: animalForm.breed.trim(),
      sex: animalForm.sex,
      dob: animalForm.dob,
      sire: animalForm.sire.trim(),
      dam: animalForm.dam.trim(),
      hgpTreated: animalForm.hgpTreated,
      hgpEarPunchVerified: animalForm.hgpEarPunchVerified,
      status: "active",
      weights: w,
      notes: animalForm.notes.trim(),
    };
    onUpdateFarm((f) => ({ ...f, animals: [animal, ...f.animals] }));
    setShowAnimalForm(false);
    setAnimalForm({
      visualTag: "",
      nlisRfid: "",
      name: "",
      mobId: farm.mobs[0]?.id || "",
      breed: "Angus",
      sex: "female",
      dob: "",
      sire: "",
      dam: "",
      weightKg: "",
      hgpTreated: false,
      hgpEarPunchVerified: false,
      notes: "",
    });
    onFlash(`Added animal ${animal.visualTag || animal.nlisRfid}.`);
  };

  const addWeight = (e: React.FormEvent) => {
    e.preventDefault();
    if (!weightTargetId || !newWeightKg) return;
    const kg = Number(newWeightKg);
    onUpdateFarm((f) => ({
      ...f,
      animals: f.animals.map((a) =>
        a.id === weightTargetId
          ? { ...a, weights: [...a.weights, { date: newWeightDate, kg }].sort((x, y) => x.date.localeCompare(y.date)) }
          : a,
      ),
    }));
    setWeightTargetId(null);
    setNewWeightKg("");
    onFlash("Weight recorded & ADG updated.");
  };

  const handleCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const txt = await file.text();
    setCsvRaw(txt);
    setCsvParsed(parseNlisCsv(txt));
    e.target.value = "";
  };

  const commitCsvImport = () => {
    if (csvParsed.length === 0) return;
    let added = 0;
    let updated = 0;

    onUpdateFarm((f) => {
      const nextAnimals = [...f.animals];
      for (const row of csvParsed) {
        const keyRfid = row.nlisRfid.replace(/\s+/g, "").toLowerCase();
        const keyVid = row.visualTag.trim().toLowerCase();
        const existingIdx = nextAnimals.findIndex(
          (a) =>
            (keyRfid && a.nlisRfid.replace(/\s+/g, "").toLowerCase() === keyRfid) ||
            (keyVid && a.visualTag.trim().toLowerCase() === keyVid),
        );
        const wDate = row.date || csvDefaultDate;
        if (existingIdx >= 0) {
          const cur = nextAnimals[existingIdx];
          const nextWeights =
            row.weightKg != null
              ? [...cur.weights.filter((w) => w.date !== wDate), { date: wDate, kg: row.weightKg }].sort((a, b) =>
                  a.date.localeCompare(b.date),
                )
              : cur.weights;
          nextAnimals[existingIdx] = {
            ...cur,
            nlisRfid: row.nlisRfid || cur.nlisRfid,
            mobId: csvTargetMobId || cur.mobId,
            weights: nextWeights,
          };
          updated++;
        } else {
          nextAnimals.unshift({
            id: `cow_${crypto.randomUUID().slice(0, 8)}`,
            visualTag: row.visualTag,
            nlisRfid: row.nlisRfid,
            name: "",
            mobId: csvTargetMobId || null,
            breed: row.breed || "Angus",
            sex: row.sex,
            dob: "",
            sire: "",
            dam: "",
            hgpTreated: false,
            hgpEarPunchVerified: false,
            status: "active",
            weights: row.weightKg != null ? [{ date: wDate, kg: row.weightKg }] : [],
            notes: row.notes || "Imported from NLIS Stick Reader CSV",
          });
          added++;
        }
      }
      return { ...f, animals: nextAnimals };
    });

    setShowCsvImport(false);
    setCsvRaw("");
    setCsvParsed([]);
    setSubTab("animals");
    onFlash(`NLIS CSV import complete: ${added} new beast(s), ${updated} updated with weights!`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Cattle Herd, Mobs &amp; NLIS Register</h2>
          <p className="text-sm text-[#6e6a60] dark:text-[#9eb0a3]">
            Manage commercial mobs for rotational grazing &amp; DSE stocking rates, plus individual NLIS RFID tags, Gallagher/Tru-Test stick reader CSV imports &amp; ADG tracking.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setSubTab("animals");
              setShowCsvImport((v) => !v);
            }}
            className="ftf-btn ftf-btn-outline"
          >
            <Upload className="w-4 h-4" /> Import Stick Reader CSV
          </button>
          {farm.animals.length > 0 ? (
            <button
              type="button"
              onClick={() =>
                exportNlisAnimalsCsv(
                  farm.animals,
                  farm.pic,
                  new Map(farm.mobs.map((m) => [m.id, m.name])),
                )
              }
              className="ftf-btn ftf-btn-outline"
            >
              <Download className="w-4 h-4" /> Export NLIS CSV
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setSubTab("animals");
              setShowAnimalForm(true);
            }}
            className="ftf-btn ftf-btn-outline"
          >
            <Tag className="w-4 h-4" /> + Individual Beast
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab("mobs");
              setShowMobForm(true);
            }}
            className="ftf-btn ftf-btn-primary"
          >
            <Plus className="w-4 h-4" /> New Cattle Mob
          </button>
        </div>
      </div>

      {showCsvImport ? (
        <div className="ftf-card p-5 space-y-4 border-2 border-[#c8892f]/50">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-2">
                <Upload className="w-4 h-4 text-[#c8892f]" /> Bulk Import NLIS RFID / Stick Reader CSV (Gallagher · Tru-Test · Allflex)
              </h3>
              <p className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">
                Upload a `.csv` / `.txt` export or paste raw 16-digit RFIDs + visual tags + weights. Existing RFIDs automatically receive new weight records for ADG calculation.
              </p>
            </div>
            <button type="button" onClick={() => setShowCsvImport(false)}><X className="w-4 h-4" /></button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">1. Choose Stick Reader File</label>
              <input ref={fileInputRef} type="file" accept=".csv,.txt" className="hidden" onChange={handleCsvFile} />
              <button type="button" onClick={() => fileInputRef.current?.click()} className="ftf-btn ftf-btn-outline w-full !py-2 !text-xs">
                <Upload className="w-3.5 h-3.5" /> Pick CSV / TXT File
              </button>
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">2. Assign to Mob</label>
              <select className="ftf-input !text-xs" value={csvTargetMobId} onChange={(e) => setCsvTargetMobId(e.target.value)}>
                <option value="">— Keep existing / Unassigned —</option>
                {farm.mobs.map((m) => (
                  <option key={m.id} value={m.id}>{m.name} ({m.headCount} hd)</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">3. Default Weigh Date</label>
              <input type="date" className="ftf-input !text-xs" value={csvDefaultDate} onChange={(e) => setCsvDefaultDate(e.target.value)} />
            </div>
          </div>

          <textarea
            rows={4}
            className="ftf-input font-mono-code !text-xs"
            placeholder={"Or paste CSV / RFID lines directly, e.g.:\nRFID,VisualTag,Weight,Sex\n982 000412891001,V101,412,Steer\n982 000412891002,V102,388,Heifer"}
            value={csvRaw}
            onChange={(e) => {
              setCsvRaw(e.target.value);
              setCsvParsed(parseNlisCsv(e.target.value));
            }}
          />

          {csvParsed.length > 0 ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Detected {csvParsed.length} cattle scan(s) ready to import:
                </span>
                <button type="button" onClick={commitCsvImport} className="ftf-btn ftf-btn-primary !py-1.5 !px-4 !text-xs">
                  Import {csvParsed.length} Record(s) →
                </button>
              </div>
              <div className="max-h-40 overflow-y-auto rounded-xl border border-[#ebe2d0] dark:border-[#2a3e34] text-xs">
                <table className="w-full text-left">
                  <thead className="bg-[#f5efe3] dark:bg-[#1a2821] text-[10px] uppercase">
                    <tr>
                      <th className="p-2">NLIS RFID</th>
                      <th className="p-2">Visual Tag</th>
                      <th className="p-2">Weight</th>
                      <th className="p-2">Sex / Breed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eee6d8] dark:divide-[#24362d]">
                    {csvParsed.slice(0, 25).map((r, i) => (
                      <tr key={i}>
                        <td className="p-2 font-mono-code">{r.nlisRfid || "—"}</td>
                        <td className="p-2 font-semibold">{r.visualTag}</td>
                        <td className="p-2">{r.weightKg ? `${r.weightKg} kg` : "—"}</td>
                        <td className="p-2 capitalize">{r.sex} · {r.breed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setSubTab("mobs")}
          className={`px-4 py-1.5 rounded-full text-sm font-semibold ${
            subTab === "mobs"
              ? "bg-[#1f3a2e] dark:bg-[#2f684e] text-white"
              : "bg-white dark:bg-[#141f1a] border border-[#e0d7c5] dark:border-[#2a3f34] text-[#1f3a2e] dark:text-[#d5e1d7]"
          }`}
        >
          Cattle Mobs ({farm.mobs.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab("animals")}
          className={`px-4 py-1.5 rounded-full text-sm font-semibold ${
            subTab === "animals"
              ? "bg-[#1f3a2e] dark:bg-[#2f684e] text-white"
              : "bg-white dark:bg-[#141f1a] border border-[#e0d7c5] dark:border-[#2a3f34] text-[#1f3a2e] dark:text-[#d5e1d7]"
          }`}
        >
          Individual NLIS Register ({farm.animals.length})
        </button>
      </div>

      {showMobForm ? (
        <form onSubmit={saveMob} className="ftf-card p-5 space-y-4 border-2 border-[#1f3a2e]/25 dark:border-[#3c604e]">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec] flex items-center gap-2">
              <Users className="w-4 h-4 text-[#c8892f]" /> {mobForm.id ? "Edit Cattle Mob" : "Create Cattle Mob"}
            </h3>
            <button type="button" onClick={() => setShowMobForm(false)}>
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Mob Name *</label>
              <input
                required
                className="ftf-input"
                value={mobForm.name}
                onChange={(e) => setMobForm({ ...mobForm, name: e.target.value })}
                placeholder="e.g. Main Breeders, Autumn Steers"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Cattle Class (Auto DSE)</label>
              <select
                className="ftf-input"
                value={mobForm.cattleClass}
                onChange={(e) => {
                  const cls = e.target.value as CattleClass;
                  const meta = CATTLE_CLASS_META[cls];
                  setMobForm({ ...mobForm, cattleClass: cls, dsePerHead: String(meta.defaultDse), avgWeightKg: String(meta.defaultKg) });
                }}
              >
                {Object.entries(CATTLE_CLASS_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label} ({v.defaultDse} DSE)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Breed</label>
              <input className="ftf-input" value={mobForm.breed} onChange={(e) => setMobForm({ ...mobForm, breed: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Head Count *</label>
              <input
                type="number"
                min="0"
                required
                className="ftf-input"
                value={mobForm.headCount}
                onChange={(e) => setMobForm({ ...mobForm, headCount: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Avg Liveweight (kg)</label>
              <input
                type="number"
                className="ftf-input"
                value={mobForm.avgWeightKg}
                onChange={(e) => setMobForm({ ...mobForm, avgWeightKg: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">DSE per Head</label>
              <input
                type="number"
                step="0.5"
                className="ftf-input"
                value={mobForm.dsePerHead}
                onChange={(e) => setMobForm({ ...mobForm, dsePerHead: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Current Paddock</label>
              <select
                className="ftf-input"
                value={mobForm.currentPaddockId}
                onChange={(e) => setMobForm({ ...mobForm, currentPaddockId: e.target.value })}
              >
                <option value="">— Unassigned / Yards —</option>
                {farm.paddocks
                  .filter((p) => p.zoneType === "paddock")
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({(p.areaM2 / 10000).toFixed(2)} ha)
                    </option>
                  ))}
              </select>
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={mobForm.hgpTreated}
                  onChange={(e) => setMobForm({ ...mobForm, hgpTreated: e.target.checked })}
                  className="accent-[#1f3a2e] dark:accent-[#5ea981]"
                />
                HGP Treated (Triangular Ear Punch Required)
              </label>
            </div>
          </div>
          <input
            className="ftf-input"
            placeholder="Calving window, joining notes, sale target…"
            value={mobForm.notes}
            onChange={(e) => setMobForm({ ...mobForm, notes: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowMobForm(false)} className="ftf-btn ftf-btn-outline">
              Cancel
            </button>
            <button type="submit" className="ftf-btn ftf-btn-primary">
              Save Mob
            </button>
          </div>
        </form>
      ) : null}

      {showAnimalForm ? (
        <form onSubmit={saveAnimal} className="ftf-card p-5 space-y-4 border-2 border-[#c8892f]/40">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[#1f3a2e] dark:text-[#eef3ec]">Add Individual Cattle Record (NLIS RFID)</h3>
            <button type="button" onClick={() => setShowAnimalForm(false)}>
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Visual Ear Tag *</label>
              <input
                required
                className="ftf-input"
                placeholder="e.g. V104"
                value={animalForm.visualTag}
                onChange={(e) => setAnimalForm({ ...animalForm, visualTag: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">NLIS 16-Digit RFID</label>
              <input
                className="ftf-input font-mono-code"
                placeholder="982 000123456789"
                value={animalForm.nlisRfid}
                onChange={(e) => setAnimalForm({ ...animalForm, nlisRfid: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Mob</label>
              <select className="ftf-input" value={animalForm.mobId} onChange={(e) => setAnimalForm({ ...animalForm, mobId: e.target.value })}>
                <option value="">— No Mob —</option>
                {farm.mobs.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Sex / Class</label>
              <select
                className="ftf-input"
                value={animalForm.sex}
                onChange={(e) => setAnimalForm({ ...animalForm, sex: e.target.value as IndividualAnimal["sex"] })}
              >
                <option value="female">Cow / Heifer</option>
                <option value="steer">Steer</option>
                <option value="bull">Bull</option>
                <option value="calf">Calf</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Breed</label>
              <input className="ftf-input" value={animalForm.breed} onChange={(e) => setAnimalForm({ ...animalForm, breed: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">DOB</label>
              <input type="date" className="ftf-input" value={animalForm.dob} onChange={(e) => setAnimalForm({ ...animalForm, dob: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Current Weight (kg)</label>
              <input
                type="number"
                className="ftf-input"
                placeholder="e.g. 410"
                value={animalForm.weightKg}
                onChange={(e) => setAnimalForm({ ...animalForm, weightKg: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5e5a52] dark:text-[#b6c6ba] mb-1">Sire / Dam</label>
              <input
                className="ftf-input"
                placeholder="Sire / Dam tag"
                value={animalForm.sire}
                onChange={(e) => setAnimalForm({ ...animalForm, sire: e.target.value })}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-4 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={animalForm.hgpTreated}
                onChange={(e) => setAnimalForm({ ...animalForm, hgpTreated: e.target.checked })}
                className="accent-[#1f3a2e]"
              />
              HGP Implanted
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={animalForm.hgpEarPunchVerified}
                onChange={(e) => setAnimalForm({ ...animalForm, hgpEarPunchVerified: e.target.checked })}
                className="accent-[#1f3a2e]"
              />
              Triangular HGP Ear Punch Verified (LPA Element 2)
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAnimalForm(false)} className="ftf-btn ftf-btn-outline">
              Cancel
            </button>
            <button type="submit" className="ftf-btn ftf-btn-primary">
              Save Animal
            </button>
          </div>
        </form>
      ) : null}

      {subTab === "mobs" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {farm.mobs.length === 0 ? (
            <div className="md:col-span-3 ftf-card p-8 text-center text-sm text-[#6e6a60] dark:text-[#9eb0a3]">
              No cattle mobs yet. Click <strong>+ New Cattle Mob</strong> to start tracking stocking rate, grazing moves, and LPA treatments.
            </div>
          ) : (
            farm.mobs.map((m) => {
              const pad = m.currentPaddockId ? paddockMap.get(m.currentPaddockId) : null;
              const holds = getMobTreatmentHolds(farm, m.id);
              const totalDse = Math.round(m.headCount * m.dsePerHead);
              return (
                <div key={m.id} className="ftf-card p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#f5efe3] dark:bg-[#1e3128] text-[#1f3a2e] dark:text-[#a8d8ba]">
                          {CATTLE_CLASS_META[m.cattleClass].label}
                        </span>
                        {m.hgpTreated ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300">
                            HGP
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-300">
                            HGP-Free
                          </span>
                        )}
                      </div>
                      <h4 className="font-semibold text-base text-[#1f3a2e] dark:text-[#eef3ec] mt-1">{m.name}</h4>
                      <div className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">{m.breed}</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => editMob(m)} className="text-xs font-semibold text-[#1f3a2e] dark:text-[#a8d8ba] hover:underline">
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (confirm(`Delete mob "${m.name}"?`)) {
                            onUpdateFarm((f) => ({ ...f, mobs: f.mobs.filter((x) => x.id !== m.id) }));
                          }
                        }}
                        className="text-neutral-400 hover:text-red-600 p-0.5"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {holds.length > 0 ? (
                    <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-700 p-2 text-[11px] text-red-900 dark:text-red-200 flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
                      <span>
                        <strong>WHP/ESI Hold:</strong> {holds[0].productName} (WHP {holds[0].whpClearDate} · ESI {holds[0].esiClearDate})
                      </span>
                    </div>
                  ) : null}

                  <div className="grid grid-cols-3 gap-2 text-xs bg-[#fbf8f2] dark:bg-[#1a2821] border border-[#ebe2d0] dark:border-[#2a3e34] rounded-xl p-2.5 text-center">
                    <div>
                      <div className="text-[10px] text-[#7c7669] dark:text-[#9eb0a3]">Head</div>
                      <strong className="text-sm text-[#1f3a2e] dark:text-[#eef3ec]">{m.headCount}</strong>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#7c7669] dark:text-[#9eb0a3]">Avg kg</div>
                      <strong className="text-sm text-[#1f3a2e] dark:text-[#eef3ec]">{m.avgWeightKg}</strong>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#7c7669] dark:text-[#9eb0a3]">Total DSE</div>
                      <strong className="text-sm text-[#c8892f] dark:text-[#e2a94c]">{totalDse}</strong>
                    </div>
                  </div>

                  <div className="text-xs text-[#5e5a52] dark:text-[#b6c6ba]">
                    <strong>Location:</strong> {pad ? `${pad.name} (since ${m.enteredCurrentPaddockDate || "—"})` : "Unassigned / Yards"}
                  </div>
                  {m.notes ? <p className="text-xs text-[#6e6a60] dark:text-[#9eb0a3]">{m.notes}</p> : null}
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {weightTargetId ? (
            <form onSubmit={addWeight} className="ftf-card p-4 flex flex-wrap items-end gap-3 border-2 border-[#c8892f]/40">
              <div>
                <label className="block text-xs font-medium mb-1">Weigh Date</label>
                <input type="date" className="ftf-input !text-xs" value={newWeightDate} onChange={(e) => setNewWeightDate(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Liveweight (kg)</label>
                <input
                  type="number"
                  required
                  className="ftf-input !text-xs w-32"
                  placeholder="435"
                  value={newWeightKg}
                  onChange={(e) => setNewWeightKg(e.target.value)}
                />
              </div>
              <button type="submit" className="ftf-btn ftf-btn-primary !py-2 !text-xs">
                Save Weight
              </button>
              <button type="button" onClick={() => setWeightTargetId(null)} className="ftf-btn ftf-btn-outline !py-2 !text-xs">
                Cancel
              </button>
            </form>
          ) : null}

          <div className="ftf-card overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#f5efe3] dark:bg-[#1a2821] text-[#1f3a2e] dark:text-[#c7d9cc] text-xs uppercase">
                <tr>
                  <th className="p-3">Visual Tag</th>
                  <th className="p-3">NLIS RFID</th>
                  <th className="p-3">Mob / Sex</th>
                  <th className="p-3">Breed &amp; DOB</th>
                  <th className="p-3">Latest Weight &amp; ADG</th>
                  <th className="p-3">HGP</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eee6d8] dark:divide-[#24362d]">
                {farm.animals.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-xs text-[#6e6a60] dark:text-[#9eb0a3]">
                      No individual cattle tags added yet. Optional — commercial herds can run entirely at Mob level, or record NLIS tags here for stud/weight gain tracking.
                    </td>
                  </tr>
                ) : (
                  farm.animals.map((a) => {
                    const lastW = a.weights[a.weights.length - 1];
                    const prevW = a.weights.length >= 2 ? a.weights[a.weights.length - 2] : null;
                    const days = lastW && prevW ? Math.max(1, daysBetween(prevW.date, lastW.date)) : 0;
                    const adg = lastW && prevW && days > 0 ? ((lastW.kg - prevW.kg) / days).toFixed(2) : null;
                    return (
                      <tr key={a.id} className="hover:bg-[#fbf8f2] dark:hover:bg-[#1a2821]/70">
                        <td className="p-3 font-bold text-[#1f3a2e] dark:text-[#eef3ec]">{a.visualTag || "—"}</td>
                        <td className="p-3 font-mono-code text-xs text-[#c8892f] dark:text-[#e2a94c]">{a.nlisRfid || "—"}</td>
                        <td className="p-3 text-xs">
                          <div className="font-semibold">{a.mobId ? mobMap.get(a.mobId)?.name || "—" : "—"}</div>
                          <div className="text-[#6e6a60] dark:text-[#9eb0a3] capitalize">{a.sex}</div>
                        </td>
                        <td className="p-3 text-xs">
                          <div>{a.breed}</div>
                          <div className="text-[#6e6a60] dark:text-[#9eb0a3]">{a.dob || "—"}</div>
                        </td>
                        <td className="p-3 text-xs">
                          {lastW ? (
                            <div>
                              <strong>{lastW.kg} kg</strong> <span className="text-[#6e6a60] dark:text-[#9eb0a3]">({lastW.date})</span>
                              {adg ? <div className="text-emerald-700 dark:text-emerald-400 font-semibold">ADG: {adg} kg/day</div> : null}
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="p-3 text-xs">
                          {a.hgpTreated ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 font-semibold">
                              <ShieldAlert className="w-3 h-3" /> {a.hgpEarPunchVerified ? "HGP (Punched)" : "HGP (Check Punch)"}
                            </span>
                          ) : (
                            "HGP-Free"
                          )}
                        </td>
                        <td className="p-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setWeightTargetId(a.id);
                              setNewWeightDate(todayIso());
                            }}
                            className="text-xs font-semibold text-[#1f3a2e] dark:text-[#a8d8ba] hover:underline mr-3 inline-flex items-center gap-1"
                          >
                            <Scale className="w-3.5 h-3.5" /> Weigh
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateFarm((f) => ({ ...f, animals: f.animals.filter((x) => x.id !== a.id) }))}
                            className="text-neutral-400 hover:text-red-600"
                          >
                            <Trash2 className="w-4 h-4 inline" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
