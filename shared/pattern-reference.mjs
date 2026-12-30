import { componentIds, inspections, inspectCraft } from "./atlas-inspections.mjs";

// A reference is an editable drafting note. It never changes localChecks or gate readiness.
const kinds = new Set(["family", "tag", "operation", "category", "garment", "local", "piece", "part", "sample", "design", "fs-piece", "collar", "sleeve", "book", "craft"]);

// The contract test compares these IDs with every count rule in the embedded atlas.
// A missing tolerance on an unfinished length must never turn cm into a piece count.
const counts = new Set(["K01-14", "K01-15", "K01-16", "K01-17", "K07-13", "K08-06", "K08-07",
  "K08-08", "K08-09", "K08-10", "K08-11", "K09-10", "K10-10", "K10-15", "K10-17", "K11-05", "K11-06"]);
export function isCountReference(id) { return counts.has(id); }

function readings(input, allowBool) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const pairs = Object.entries(input);
  if (pairs.length > 60 || pairs.some(([key, value]) =>
    !/^[a-zA-Z][a-zA-Z0-9]{0,60}$/.test(key) || ["constructor", "prototype"].includes(key) ||
    !(allowBool && typeof value === "boolean" || Number.isFinite(value) && value >= 0 && value <= 100000)
  )) return null;
  return Object.fromEntries(pairs);
}

export function patternReference(entry) {
  if (!entry || typeof entry !== "object" || !kinds.has(entry.kind) ||
      typeof entry.id !== "string" || !/^[A-Za-z0-9_.:/-]{1,120}$/.test(entry.id) ||
      typeof entry.label !== "string" || !entry.label.trim() || entry.label.length > 120 ||
      !["PASS", "FAIL", "UNVERIFIED"].includes(entry.status) || entry.fitVerified !== false) return null;
  const values = readings(entry.values, true);
  const measurements = readings(entry.measurements, false);
  if (!values || !measurements) return null;
  const check = inspections.get(entry.id);
  if (check) {
    if (entry.kind !== "craft" || Object.keys(measurements).length) return null;
    try {
      const { status } = inspectCraft(check, values);
      return { id: entry.id, label: check.label, kind: "craft", values, measurements, status, fitVerified: false };
    } catch { return null; }
  }
  const sample = entry.id.startsWith("sample:");
  if (sample !== (entry.kind === "sample")) return null;
  if (sample || componentIds.has(entry.id)) {
    if (sample ? !componentIds.has(entry.id.slice(7)) || Object.keys(values).length : entry.kind !== "part") return null;
    if (Object.entries(measurements).some(([key, n]) =>
      !["width", "height"].includes(key) || n < 5 || n > 5000)) return null;
  }
  return {
    id: entry.id, label: entry.label, kind: entry.kind,
    status: Object.keys(values).length && ["part", "sleeve", "collar", "craft"].includes(entry.kind)
      ? entry.status : "UNVERIFIED",
    values, measurements, fitVerified: false,
  };
}

export function patternReferences(spec) {
  const entries = spec?.patternReferences;
  return Array.isArray(entries) ? entries.map(patternReference).filter(Boolean) : [];
}
