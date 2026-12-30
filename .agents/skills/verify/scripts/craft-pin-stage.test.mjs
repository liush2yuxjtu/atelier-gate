import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { BOOK_LOCAL_CRAFT_FAMILIES } from "../../../../shared/garment-spec.mjs";
import {
  LOCAL_CRAFT_CATALOG,
  LOCAL_CRAFT_FAMILIES,
  LOCAL_CRAFT_TIERS,
  searchLocalCrafts,
} from "../../../../shared/local-craft-families.mjs";
import {
  CRAFT_PIN_ZONES,
  craftPinStageEn,
  craftPinStageZh,
  getCraftPinZone,
  getPinZoneForFamily,
} from "../../../../src/lib/i18n/slices/craftPinStage.ts";

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");
const tsxSource = read("../../../../src/components/elements/CraftPinPopoverStage.tsx");
const cssSource = read("../../../../src/styles/craft-pin-popover.css");

const MIN_FONT_PX = 13;
const CJK_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const BANNED_COPY_TERMS = ["SPU", "ERP", "WASM", "kPa", "JEV", "Luna"];

function findSub13pxViolations(label, content) {
  const violations = [];
  content.split("\n").forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*")) return;

    for (const m of line.matchAll(/font-size\s*:\s*([0-9]+(?:\.[0-9]+)?)px\b/gi)) {
      const px = Number(m[1]);
      if (px < MIN_FONT_PX) violations.push(`${label}:${idx + 1} font-size ${px}px`);
    }
    for (const m of line.matchAll(/font-size\s*:\s*([0-9]+(?:\.[0-9]+)?)rem\b/gi)) {
      const px = Number(m[1]) * 16;
      if (px + 1e-6 < MIN_FONT_PX) {
        violations.push(`${label}:${idx + 1} font-size ${m[1]}rem (${px.toFixed(1)}px)`);
      }
    }
    for (const m of line.matchAll(/\btext-\[([0-9]+(?:\.[0-9]+)?)px\]/g)) {
      const px = Number(m[1]);
      if (px < MIN_FONT_PX) violations.push(`${label}:${idx + 1} text-[${px}px]`);
    }
    if (/\btext-xs\b/.test(line)) {
      violations.push(`${label}:${idx + 1} text-xs (12px)`);
    }
  });
  return violations;
}

test("pin-zone-to-family mapping partitions all 6 craft families and covers all 463 entries", () => {
  assert.deepEqual(
    CRAFT_PIN_ZONES.map((z) => z.id),
    ["collar", "sleeve", "closure", "hem"],
  );
  assert.deepEqual(getCraftPinZone("collar").families, ["necklines_collars"]);
  assert.deepEqual(getCraftPinZone("sleeve").families, ["sleeves_cuffs", "hoods_shoulders"]);
  assert.deepEqual(getCraftPinZone("closure").families, ["closures_edges_linings"]);
  assert.equal(getCraftPinZone("closure").usesBackView, true);
  assert.deepEqual(getCraftPinZone("hem").families, ["skirts_trousers_hems", "darts_seams_pleats"]);

  // Exact coordinates on garment photo
  assert.deepEqual(
    CRAFT_PIN_ZONES.map(({ id, x, y }) => [id, x, y]),
    [
      ["collar", 50, 20],
      ["sleeve", 28, 40],
      ["closure", 54, 38],
      ["hem", 50, 80],
    ],
  );

  // Disjoint full partition across all 6 textbook craft families
  const mappedFamilies = CRAFT_PIN_ZONES.flatMap((z) => z.families);
  assert.equal(mappedFamilies.length, BOOK_LOCAL_CRAFT_FAMILIES.length);
  assert.equal(new Set(mappedFamilies).size, BOOK_LOCAL_CRAFT_FAMILIES.length);
  assert.deepEqual([...mappedFamilies].sort(), [...BOOK_LOCAL_CRAFT_FAMILIES].sort());
  assert.deepEqual(
    LOCAL_CRAFT_FAMILIES.map((f) => f.id).sort(),
    [...mappedFamilies].sort(),
  );

  // Every one of the 463 catalog entries maps to exactly one pin zone
  assert.equal(LOCAL_CRAFT_CATALOG.length, 463);
  const perZoneCounts = { collar: 0, sleeve: 0, closure: 0, hem: 0 };
  for (const entry of LOCAL_CRAFT_CATALOG) {
    const zoneId = getPinZoneForFamily(entry.familyId);
    assert.ok(Object.hasOwn(perZoneCounts, zoneId), `Unmapped family ${entry.familyId} for ${entry.id}`);
    assert.ok(
      getCraftPinZone(zoneId).families.includes(entry.familyId),
      `Mismatched reverse lookup for ${entry.id}`,
    );
    perZoneCounts[zoneId] += 1;
  }

  for (const zone of CRAFT_PIN_ZONES) {
    const zoneEntries = searchLocalCrafts("").filter((entry) => zone.families.includes(entry.familyId));
    assert.equal(zoneEntries.length, perZoneCounts[zone.id], `Zone ${zone.id} entry count mismatch`);
    assert.ok(zoneEntries.length > 0, `Zone ${zone.id} must have entries`);
  }
  const totalMapped = Object.values(perZoneCounts).reduce((sum, n) => sum + n, 0);
  assert.equal(totalMapped, LOCAL_CRAFT_CATALOG.length);
});

test("zero popups, dialogs, portals, overlays, drawers, or new windows — Canvas Satellite Nodes only", () => {
  assert.doesNotMatch(tsxSource, /<dialog\b/i, "CraftPinPopoverStage.tsx must not render <dialog>");
  assert.doesNotMatch(tsxSource, /\bshowModal\s*\(/, "CraftPinPopoverStage.tsx must not call showModal()");
  assert.doesNotMatch(tsxSource, /\bcreatePortal\s*\(/, "CraftPinPopoverStage.tsx must not call createPortal()");
  assert.doesNotMatch(tsxSource, /\bwindow\.open\s*\(/, "CraftPinPopoverStage.tsx must not call window.open()");
  assert.doesNotMatch(
    tsxSource,
    /\bcpps-popover\b|\bcpps-spotlight\b/,
    "CraftPinPopoverStage.tsx must not render floating popover or spotlight modal overlays",
  );
  assert.doesNotMatch(
    cssSource,
    /\.cpps-popover\b|\.cpps-spotlight\b/,
    "craft-pin-popover.css must not define floating popover or spotlight modal overlay styles",
  );
  assert.doesNotMatch(
    tsxSource,
    /\bcraft-matrix__drawer\b|\bdrawer\b/i,
    "CraftPinPopoverStage.tsx must not reference drawer classes",
  );
  assert.doesNotMatch(
    cssSource,
    /\bcraft-matrix__drawer\b|\bdrawer\b/i,
    "craft-pin-popover.css must not define slide-out drawer classes",
  );

  // Required Canvas Satellite Node exports, markers, and 2D check postMessage contract
  assert.match(tsxSource, /export function CraftDetailNodePanel\b/, "Must export CraftDetailNodePanel");
  assert.match(tsxSource, /export function Pattern2dNodePanel\b/, "Must export Pattern2dNodePanel");
  assert.match(tsxSource, /data-craft-bottom-capsule="true"/, "Must render single floating bottom glass capsule");
  assert.match(tsxSource, /data-craft-detail-node="true"/, "Must mark CraftDetailNodePanel with data-craft-detail-node");
  assert.match(tsxSource, /data-pattern-2d-node="true"/, "Must mark Pattern2dNodePanel with data-pattern-2d-node");
  assert.match(tsxSource, /check-garment\.reference\.v1/, "Must preserve 2D check postMessage contract");
  assert.match(tsxSource, /check-garment\.open\.v1/, "Must send check-garment.open.v1 on iframe load");
});

test("zero sub-13px font sizes in craft-pin-popover.css and CraftPinPopoverStage.tsx", () => {
  assert.deepEqual(findSub13pxViolations("craft-pin-popover.css", cssSource), []);
  assert.deepEqual(findSub13pxViolations("CraftPinPopoverStage.tsx", tsxSource), []);
});

test("zero hardcoded CJK characters in CraftPinPopoverStage.tsx", () => {
  const hits = [];
  tsxSource.split("\n").forEach((line, idx) => {
    if (CJK_RE.test(line)) hits.push(`CraftPinPopoverStage.tsx:${idx + 1}: ${line.trim()}`);
  });
  assert.deepEqual(hits, [], `Hardcoded CJK found:\n${hits.join("\n")}`);
});

test("craftPinStageZh and craftPinStageEn have 100% key, placeholder, and clean-copy parity", () => {
  const enKeys = Object.keys(craftPinStageEn).sort();
  const zhKeys = Object.keys(craftPinStageZh).sort();
  assert.deepEqual(zhKeys, enKeys);

  const placeholders = (template) =>
    [...template.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

  for (const key of enKeys) {
    const enVal = craftPinStageEn[key];
    const zhVal = craftPinStageZh[key];
    assert.ok(enVal.trim().length > 0, `Empty en copy for ${key}`);
    assert.ok(zhVal.trim().length > 0, `Empty zh copy for ${key}`);
    assert.doesNotMatch(enVal, CJK_RE, `English copy leaked CJK for ${key}`);
    assert.deepEqual(placeholders(zhVal), placeholders(enVal), `Placeholder mismatch for ${key}`);

    for (const term of BANNED_COPY_TERMS) {
      const re = new RegExp(`\\b${term}\\b`, "i");
      assert.doesNotMatch(enVal, re, `craftPinStageEn.${key} leaked banned term ${term}`);
      assert.doesNotMatch(zhVal, re, `craftPinStageZh.${key} leaked banned term ${term}`);
    }
  }

  for (const family of BOOK_LOCAL_CRAFT_FAMILIES) {
    assert.ok(enKeys.includes(`craftPin.family.${family}`), `Missing family key for ${family}`);
  }
  for (const tier of LOCAL_CRAFT_TIERS) {
    assert.ok(enKeys.includes(`craftPin.${tier}`), `Missing tier key for ${tier}`);
  }
  for (const zone of CRAFT_PIN_ZONES) {
    assert.ok(enKeys.includes(`craftPin.zone.${zone.id}`), `Missing zone key for ${zone.id}`);
  }
});
