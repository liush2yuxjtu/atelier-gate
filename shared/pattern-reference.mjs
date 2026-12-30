// A reference is an editable drafting note. It never changes localChecks or gate readiness.
const kinds = new Set(["family", "tag", "operation", "category", "garment", "local", "piece", "part", "design", "fs-piece", "collar", "sleeve", "book", "craft"]);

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
  return {
    id: entry.id, label: entry.label, kind: entry.kind,
    status: Object.keys(values).length ? entry.status : "UNVERIFIED",
    values, measurements, fitVerified: false,
  };
}

export function patternReferences(spec) {
  const entries = spec?.patternReferences;
  return Array.isArray(entries) ? entries.map(patternReference).filter(Boolean) : [];
}
