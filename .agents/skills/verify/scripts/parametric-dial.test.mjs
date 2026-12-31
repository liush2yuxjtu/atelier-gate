import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  ALL_WARDROBE_STYLES,
  WARDROBE_GROUPS,
  buildParametricDialReceipt,
  evaluateStretchCompatibility,
  getWardrobeStyle,
  gradeGarmentStyle,
  recommendStylesForGarment,
  searchWardrobeStyles,
} from "../../../../src/lib/parametricDialEngine.ts";
import {
  parametricDialEn,
  parametricDialZh,
} from "../../../../src/lib/i18n/slices/parametricDial.ts";

const CJK_RE = /[\u4e00-\u9fff]/;

function assertValidSvgPath(path, context) {
  assert.equal(typeof path, "string", `${context}: path must be string`);
  assert.ok(path.trim().length > 8, `${context}: path must be non-empty`);
  assert.ok(path.startsWith("M "), `${context}: path must start with M command`);
  assert.doesNotMatch(path, /NaN|Infinity|undefined/, `${context}: path contains invalid numbers`);
}

function extractPlaceholders(value) {
  return Array.from(new Set(Array.from(String(value).matchAll(/\{(\w+)\}/g), (m) => m[1]))).sort();
}

test("catalog exposes all 68 graded garment styles across 8 groups with exact counts", () => {
  assert.equal(ALL_WARDROBE_STYLES.length, 68);
  assert.equal(WARDROBE_GROUPS.length, 8);

  const expectedCounts = {
    tops: 8,
    shirts: 8,
    knits: 8,
    outerwear: 8,
    skirts: 8,
    dresses: 10,
    pants: 12,
    onepiece: 6,
  };

  for (const group of WARDROBE_GROUPS) {
    assert.equal(
      group.count,
      expectedCounts[group.id],
      `group ${group.id} expected ${expectedCounts[group.id]} styles`,
    );
    assert.equal(group.styles.length, expectedCounts[group.id]);
    assert.ok(group.zh.length > 0 && group.en.length > 0);
  }
});

test("visual SVG frames stay fixed across the full grading range of every style", () => {
  for (const style of ALL_WARDROBE_STYLES) {
    const { visualViewBox } = gradeGarmentStyle(style.id).silhouette;
    const frame = visualViewBox.split(" ").map(Number);
    assert.equal(frame.length, 4);
    assert.ok(frame.every(Number.isFinite) && frame[2] > 0 && frame[3] > 0, style.id);
    for (const value of [style.minCm, ...style.sweep, style.defaultCm, style.maxCm]) {
      const drawing = gradeGarmentStyle(style.id, value).silhouette;
      assert.equal(drawing.visualViewBox, visualViewBox, style.id);
      assert.ok(drawing.topGuideY > frame[1] && drawing.bottomGuideY < frame[1] + frame[3], style.id);
    }
  }
});

test("all 68 styles grade smoothly across sweep[0..3] with valid silhouette & flat-pattern SVG paths and zero NaN", () => {
  for (const style of ALL_WARDROBE_STYLES) {
    assert.equal(style.sweep.length, 4, `${style.id}: sweep must have 4 anchors`);
    assert.ok(style.minCm < style.maxCm, `${style.id}: minCm < maxCm`);
    assert.ok(
      style.defaultCm >= style.minCm && style.defaultCm <= style.maxCm,
      `${style.id}: defaultCm within [minCm, maxCm]`,
    );

    // Check monotonic grading across all 4 sweep stops plus midpoint
    const probeValues = [
      style.sweep[0],
      style.sweep[1],
      style.sweep[2],
      style.sweep[3],
      (style.sweep[0] + style.sweep[3]) / 2,
    ];

    let prevMeasureVal = -Infinity;
    for (const val of [style.sweep[0], style.sweep[1], style.sweep[2], style.sweep[3]]) {
      const graded = gradeGarmentStyle(style.id, val);
      assert.ok(
        graded.valueCm >= prevMeasureVal,
        `${style.id}: graded value must be monotonic`,
      );
      prevMeasureVal = graded.valueCm;
      assert.ok(
        Math.abs(graded.measurementsCm[style.measure] - graded.valueCm) <= 0.15,
        `${style.id}: interpolated primary measure ${style.measure} matches valueCm`,
      );
    }

    for (const val of probeValues) {
      const graded = gradeGarmentStyle(style.id, val);
      assert.ok(graded.silhouette.parts.length >= 1, `${style.id}: must produce >=1 silhouette part`);
      assert.equal(
        graded.silhouette.ghostOutlines.length,
        graded.silhouette.parts.length,
        `${style.id}: ghost outlines match part count`,
      );
      for (const part of graded.silhouette.parts) {
        assertValidSvgPath(part.outlinePath, `${style.id}@${val}:${part.id}`);
        if (part.backHemShadowPath) {
          assertValidSvgPath(part.backHemShadowPath, `${style.id}@${val}:${part.id}:backhem`);
        }
        for (const fold of part.folds) {
          assertValidSvgPath(fold.troughPath, `${style.id}@${val}:${fold.id}:trough`);
          assertValidSvgPath(fold.creasePath, `${style.id}@${val}:${fold.id}:crease`);
        }
      }
      for (const ghost of graded.silhouette.ghostOutlines) {
        assertValidSvgPath(ghost.path, `${style.id}@${val}:${ghost.id}`);
      }

      assert.ok(graded.flatPattern.pieces.length >= 1, `${style.id}: must produce >=1 pattern piece`);
      for (const piece of graded.flatPattern.pieces) {
        assertValidSvgPath(piece.outlinePath, `${style.id}@${val}:piece:${piece.id}`);
        assertValidSvgPath(piece.ghostOutlinePath, `${style.id}@${val}:ghostPiece:${piece.id}`);
        assert.ok(Number.isFinite(piece.widthCm) && piece.widthCm > 0);
        assert.ok(Number.isFinite(piece.heightCm) && piece.heightCm > 0);
      }
    }

    // Clamping outside bounds must remain safe
    const under = gradeGarmentStyle(style.id, style.minCm - 50);
    const over = gradeGarmentStyle(style.id, style.maxCm + 50);
    assert.equal(under.valueCm, style.minCm);
    assert.equal(over.valueCm, style.maxCm);
  }
});

test("featured silhouettes (puff-blouse, bell-blouse, wide-leg-pants, a-line-skirt, qipao) produce distinct graded contours", () => {
  const featured = [
    "puff-blouse",
    "bell-blouse",
    "blouse",
    "wide-leg-pants",
    "a-line-skirt",
    "qipao",
    "blazer",
    "trench-coat",
  ];

  for (const id of featured) {
    const meta = getWardrobeStyle(id);
    assert.ok(meta, `missing style ${id}`);
    const minG = gradeGarmentStyle(id, meta.minCm);
    const maxG = gradeGarmentStyle(id, meta.maxCm);

    const minCombined = minG.silhouette.parts.map((p) => p.outlinePath).join("|");
    const maxCombined = maxG.silhouette.parts.map((p) => p.outlinePath).join("|");
    assert.notEqual(
      minCombined,
      maxCombined,
      `${id}: silhouette SVG must visibly morph between min and max sweep`,
    );

    const minPieces = minG.flatPattern.pieces.map((p) => p.outlinePath).join("|");
    const maxPieces = maxG.flatPattern.pieces.map((p) => p.outlinePath).join("|");
    assert.notEqual(
      minPieces,
      maxPieces,
      `${id}: flat pattern SVG must visibly grade between min and max sweep`,
    );
  }

  // Puff-blouse and bell-blouse must include symmetrical left/right sleeve parts
  const puff = gradeGarmentStyle("puff-blouse", 36);
  const puffSleeves = puff.silhouette.parts.filter((p) => p.kind === "sleeve");
  assert.equal(puffSleeves.length, 2);

  const bell = gradeGarmentStyle("bell-blouse", 88);
  const bellSleeves = bell.silhouette.parts.filter((p) => p.kind === "sleeve");
  assert.equal(bellSleeves.length, 2);
  assert.ok(bellSleeves.every((s) => s.folds.length >= 2), "bell-blouse should render flare folds");

  // Wide-leg pants must have 2 symmetric legs
  const widePants = gradeGarmentStyle("wide-leg-pants", 96);
  assert.equal(widePants.silhouette.parts.filter((p) => p.kind === "leg").length, 2);

  // Qipao must include stand collar + body + short sleeves
  const qipao = gradeGarmentStyle("qipao", 132);
  assert.ok(qipao.silhouette.parts.some((p) => p.kind === "collar"));
  assert.ok(qipao.silhouette.parts.some((p) => p.kind === "body"));

  // Receipt generation matches ParametricDialReceipt schema
  const receipt = buildParametricDialReceipt(puff, "zh-CN", "confirmed");
  assert.equal(receipt.styleId, "puff-blouse");
  assert.equal(receipt.group, "shirts");
  assert.equal(receipt.measureKey, "cuff");
  assert.equal(receipt.valueCm, 36);
  assert.equal(receipt.status, "confirmed");
});

test("stretch compatibility warns for negative-ease styles on non/low-stretch fabrics", () => {
  for (const id of ["leggings", "unitard", "bike-shorts"]) {
    assert.equal(evaluateStretchCompatibility(id, "none").isWarning, true);
    assert.equal(evaluateStretchCompatibility(id, "slight").isWarning, true);
    assert.equal(evaluateStretchCompatibility(id, "medium").isWarning, false);
    assert.equal(evaluateStretchCompatibility(id, "high").isWarning, false);
  }
  assert.equal(evaluateStretchCompatibility("puff-blouse", "none").isWarning, false);
  assert.equal(evaluateStretchCompatibility("wide-leg-pants", "none").isWarning, false);
});

test("smart garment matching & bilingual search return accurate silhouettes", () => {
  const lanternTopRecs = recommendStylesForGarment({
    id: "lantern-top",
    title: "Lantern-Sleeve Sheer Top",
    scopeTarget: "top_only",
    sleeveCut: "bishop_puff",
    neckline: "square",
  });
  const lanternIds = lanternTopRecs.map((s) => s.id);
  assert.equal(lanternIds.length, 4);
  assert.ok(lanternIds.includes("blouse"));
  assert.ok(lanternIds.includes("puff-blouse"));
  assert.ok(lanternIds.includes("bell-blouse"));

  const maxiDressRecs = recommendStylesForGarment({
    id: "draped-maxi",
    title: "Draped Maxi Dress",
    scopeTarget: "dress_only",
    garmentLength: "maxi",
    silhouette: "draped",
  });
  assert.equal(maxiDressRecs.length, 4);
  assert.ok(maxiDressRecs.some((s) => s.group === "dresses"));

  // Search by Chinese, English, and alias
  assert.ok(searchWardrobeStyles("泡泡袖").some((s) => s.id === "puff-blouse"));
  assert.ok(searchWardrobeStyles("flare").some((s) => s.id === "flare-pants"));
  assert.ok(searchWardrobeStyles("旗袍").some((s) => s.id === "qipao"));
  assert.ok(searchWardrobeStyles("tee").some((s) => s.id === "t-shirt"));
  assert.equal(searchWardrobeStyles("", "pants").length, 12);
});

test("i18n slice has 100% key and placeholder parity, and UI/engine contain zero hardcoded CJK", async () => {
  const zhKeys = Object.keys(parametricDialZh).sort();
  const enKeys = Object.keys(parametricDialEn).sort();
  assert.ok(zhKeys.length > 0);
  assert.deepEqual(zhKeys, enKeys, "parametricDialZh and parametricDialEn must have identical keys");

  for (const key of enKeys) {
    assert.ok(parametricDialZh[key].trim().length > 0, `empty zh key ${key}`);
    assert.ok(parametricDialEn[key].trim().length > 0, `empty en key ${key}`);
    assert.deepEqual(
      extractPlaceholders(parametricDialZh[key]),
      extractPlaceholders(parametricDialEn[key]),
      `placeholder mismatch for ${key}`,
    );
  }

  for (const rel of [
    "../../../../src/components/elements/ParametricDialCard.tsx",
    "../../../../src/lib/parametricDialEngine.ts",
  ]) {
    const src = await readFile(new URL(rel, import.meta.url), "utf8");
    const cjkLines = src
      .split("\n")
      .map((line, i) => ({ line: line.trim(), num: i + 1 }))
      .filter(({ line }) => CJK_RE.test(line));
    assert.deepEqual(cjkLines, [], `${rel} must contain zero hardcoded CJK`);
  }
});
