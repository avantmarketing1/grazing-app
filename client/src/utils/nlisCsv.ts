import type { IndividualAnimal } from "../types";

export interface ParsedNlisRow {
  nlisRfid: string;
  visualTag: string;
  weightKg: number | null;
  date: string | null;
  breed: string;
  sex: IndividualAnimal["sex"];
  notes: string;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if ((ch === "," || ch === "\t" || ch === ";") && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function normalizeRfid(raw: string): string {
  const cleaned = raw.replace(/[^0-9A-Za-z ]/g, "").trim();
  const digits = cleaned.replace(/\s+/g, "");
  if (/^\d{15,16}$/.test(digits)) {
    return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  }
  return cleaned;
}

function parseSex(raw: string): IndividualAnimal["sex"] {
  const s = raw.toLowerCase();
  if (s.includes("bull")) return "bull";
  if (s.includes("steer") || s === "m" || s.includes("male")) return "steer";
  if (s.includes("calf")) return "calf";
  return "female";
}

function parseDateIso(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  // AU DD/MM/YYYY format from Gallagher / Tru-Test readers
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (m) {
    const day = m[1].padStart(2, "0");
    const mon = m[2].padStart(2, "0");
    const yr = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${yr}-${mon}-${day}`;
  }
  return null;
}

/**
 * Parses Gallagher, Tru-Test, Allflex stick-reader CSV exports, NLIS Database CSVs,
 * or raw pasted lists of 16-digit RFIDs.
 */
export function parseNlisCsv(rawText: string): ParsedNlisRow[] {
  const lines = rawText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const firstCols = splitCsvLine(lines[0]).map((c) => c.toLowerCase());
  const looksLikeHeader = firstCols.some((c) =>
    /(eid|rfid|nlis|vid|visual|tag|weight|liveweight|date|breed|sex|comment|note)/.test(c),
  );

  let idxRfid = -1;
  let idxVid = -1;
  let idxWeight = -1;
  let idxDate = -1;
  let idxBreed = -1;
  let idxSex = -1;
  let idxNotes = -1;

  if (looksLikeHeader) {
    firstCols.forEach((h, i) => {
      if (idxRfid === -1 && /(eid|rfid|nlis)/.test(h)) idxRfid = i;
      else if (idxVid === -1 && /(vid|visual|ear.?tag|^tag$|id)/.test(h)) idxVid = i;
      else if (idxWeight === -1 && /(weight|wt|liveweight|kg)/.test(h)) idxWeight = i;
      else if (idxDate === -1 && /(date|time|scanned)/.test(h)) idxDate = i;
      else if (idxBreed === -1 && /breed/.test(h)) idxBreed = i;
      else if (idxSex === -1 && /(sex|gender|class)/.test(h)) idxSex = i;
      else if (idxNotes === -1 && /(note|comment|draft|trait)/.test(h)) idxNotes = i;
    });
  }

  const dataLines = looksLikeHeader ? lines.slice(1) : lines;
  const rows: ParsedNlisRow[] = [];

  for (const line of dataLines) {
    const cols = splitCsvLine(line);
    if (cols.every((c) => !c)) continue;

    let nlisRfid = idxRfid >= 0 ? normalizeRfid(cols[idxRfid] || "") : "";
    let visualTag = idxVid >= 0 ? (cols[idxVid] || "").trim() : "";
    let weightKg: number | null = null;
    if (idxWeight >= 0 && cols[idxWeight]) {
      const n = Number(cols[idxWeight].replace(/[^0-9.]/g, ""));
      if (Number.isFinite(n) && n > 0 && n < 2000) weightKg = n;
    }

    // Headerless auto-detection: spot 15-16 digit RFIDs, short visual tags, and weights
    if (!looksLikeHeader) {
      for (const c of cols) {
        const digits = c.replace(/\s+/g, "");
        if (!nlisRfid && /^\d{15,16}$/.test(digits)) {
          nlisRfid = normalizeRfid(c);
        } else if (weightKg === null && /^\d{2,4}(\.\d{1,2})?$/.test(c) && Number(c) >= 20 && Number(c) <= 1400) {
          weightKg = Number(c);
        } else if (!visualTag && c.length <= 16 && /[A-Za-z0-9]/.test(c)) {
          visualTag = c;
        }
      }
    }

    if (!nlisRfid && !visualTag) continue;
    rows.push({
      nlisRfid,
      visualTag: visualTag || (nlisRfid ? nlisRfid.slice(-5) : ""),
      weightKg,
      date: idxDate >= 0 ? parseDateIso(cols[idxDate] || "") : null,
      breed: idxBreed >= 0 ? cols[idxBreed] || "Angus" : "Angus",
      sex: idxSex >= 0 ? parseSex(cols[idxSex] || "") : "female",
      notes: idxNotes >= 0 ? cols[idxNotes] || "" : "",
    });
  }

  return rows;
}

export function exportNlisAnimalsCsv(animals: IndividualAnimal[], farmPic: string, mobNameById: Map<string, string>) {
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ["PIC", "NLIS_RFID", "Visual_Tag", "Mob", "Breed", "Sex", "DOB", "Latest_Weight_kg", "Latest_Weigh_Date", "HGP_Treated", "Status"];
  const lines = [
    header.join(","),
    ...animals.map((a) => {
      const lastW = a.weights[a.weights.length - 1];
      return [
        farmPic,
        a.nlisRfid,
        a.visualTag,
        a.mobId ? mobNameById.get(a.mobId) || "" : "",
        a.breed,
        a.sex,
        a.dob,
        lastW ? lastW.kg : "",
        lastW ? lastW.date : "",
        a.hgpTreated ? "YES" : "NO",
        a.status,
      ]
        .map(esc)
        .join(",");
    }),
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `nlis-herd-register-${farmPic || "farm"}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
