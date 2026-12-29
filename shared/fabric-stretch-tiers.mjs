/**
 * Deterministic 4-3-2-1 ERP Fabric Stretch Tiers & Real CLO 3D 2026.1.382
 * Pixel-Locked 5-Cloth Benchmark Dataset (same Nocturne sloper on FV2.1_Mia).
 *
 * Company ERP inverted scale:
 *   4 = none (无弹, 0-5% weft)
 *   3 = slight (微弹, 5-25% weft)
 *   2 = medium (中弹, 25-50% weft)
 *   1 = high (高弹, 50%+ weft)
 */

export const ERP_STRETCH_TIERS = /** @type {const} */ ([
  {
    erpCode: 4,
    tier: "none",
    weftRange: "0–5%",
    prototypeRoute: "woven_positive_ease",
    defaultClothId: "woven",
  },
  {
    erpCode: 3,
    tier: "slight",
    weftRange: "5–25%",
    prototypeRoute: "woven_positive_ease",
    defaultClothId: "sheer",
  },
  {
    erpCode: 2,
    tier: "medium",
    weftRange: "25–50%",
    prototypeRoute: "knit_negative_ease",
    defaultClothId: "puffer",
  },
  {
    erpCode: 1,
    tier: "high",
    weftRange: "50%+",
    prototypeRoute: "knit_negative_ease",
    defaultClothId: "knit",
  },
]);

export const LOCKED_COMPARE_VIEWS = /** @type {const} */ ([
  "front",
  "back",
  "side",
  "fit",
  "pressure",
]);

export const LOCKED_COMPARE_CLOTHS = /** @type {const} */ ([
  {
    id: "heavy",
    erpCode: 4,
    tier: "none",
    hemWidthCm: 68.9,
    floorClearanceCm: 8.6,
    isMax: true,
    isMin: false,
  },
  {
    id: "woven",
    erpCode: 4,
    tier: "none",
    hemWidthCm: 61.8,
    floorClearanceCm: 8.5,
    isMax: false,
    isMin: false,
  },
  {
    id: "sheer",
    erpCode: 3,
    tier: "slight",
    hemWidthCm: 60.3,
    floorClearanceCm: 8.7,
    isMax: false,
    isMin: false,
  },
  {
    id: "puffer",
    erpCode: 2,
    tier: "medium",
    hemWidthCm: 59.1,
    floorClearanceCm: 4.1,
    isMax: false,
    isMin: false,
  },
  {
    id: "knit",
    erpCode: 1,
    tier: "high",
    hemWidthCm: 55.4,
    floorClearanceCm: 0.15,
    isMax: false,
    isMin: true,
  },
]);

export const ERP_AUDIT_EXAMPLES = /** @type {const} */ ([
  {
    id: "spu_0328",
    row: 2,
    spu: "SPU00000328",
    colorCard: "S00000328",
    gsm: "290.00 g",
    erpCode: 4,
    isConflict: false,
    cells: [
      { key: "spu", ref: "A2", val: "SPU00000328", bad: false },
      { key: "card", ref: "B2", val: "S00000328", bad: false },
      { key: "weftCode", ref: "O2", val: "4", bad: false },
      { key: "gsm", ref: "N2", val: "290.00 g", bad: false },
    ],
  },
  {
    id: "spu_22097",
    row: 27,
    spu: "SPU00022097",
    colorCard: "S00014504",
    gsm: "280.00 g",
    erpCode: 4,
    isConflict: true,
    cells: [
      { key: "spu", ref: "A27", val: "SPU00022097", bad: false },
      { key: "gsm", ref: "N27", val: "280.00 g", bad: false },
      { key: "weftCode", ref: "O27", val: "4 (!)", bad: true },
      { key: "spandex", ref: "R27", val: "8% Spandex", bad: true },
    ],
  },
  {
    id: "spu_16103",
    row: 6,
    spu: "SPU00016103",
    colorCard: "S00016103",
    gsm: "260.00 g",
    erpCode: 3,
    isConflict: true,
    cells: [
      { key: "spu", ref: "A6", val: "SPU00016103", bad: false },
      { key: "gsm", ref: "N6", val: "260.00 g", bad: false },
      { key: "weftCode", ref: "O6", val: "3 (!)", bad: true },
      { key: "spandex", ref: "R6", val: "5% Spandex", bad: true },
    ],
  },
  {
    id: "spu_22104",
    row: 16,
    spu: "SPU00022104",
    colorCard: "S00022104",
    gsm: "0.10 g",
    erpCode: 3,
    isConflict: true,
    cells: [
      { key: "spu", ref: "A16", val: "SPU00022104", bad: false },
      { key: "gsm", ref: "N16", val: "0.10 g (!)", bad: true },
      { key: "weftCode", ref: "O16", val: "3 (!)", bad: true },
      { key: "spandex", ref: "R16", val: "5% Spandex", bad: false },
    ],
  },
  {
    id: "spu_12786",
    row: 5,
    spu: "SPU00012786",
    colorCard: "S00012786",
    gsm: "0.10 g",
    erpCode: 3,
    isConflict: true,
    cells: [
      { key: "spu", ref: "A5", val: "SPU00012786", bad: false },
      { key: "gsm", ref: "N5", val: "0.10 g (!)", bad: true },
      { key: "weftCode", ref: "O5", val: "3 (!)", bad: true },
      { key: "spandex", ref: "R5", val: "95% Spandex (!)", bad: true },
    ],
  },
]);

export function getErpStretchTier(tier) {
  return ERP_STRETCH_TIERS.find((entry) => entry.tier === tier) ?? ERP_STRETCH_TIERS[0];
}

export function getErpStretchByCode(erpCode) {
  return ERP_STRETCH_TIERS.find((entry) => entry.erpCode === Number(erpCode)) ?? ERP_STRETCH_TIERS[0];
}

export function getDefaultClothForTier(tier) {
  const entry = getErpStretchTier(tier);
  return LOCKED_COMPARE_CLOTHS.find((c) => c.id === entry.defaultClothId) ?? LOCKED_COMPARE_CLOTHS[1];
}

export function getCompareWidthSpanCm() {
  const widths = LOCKED_COMPARE_CLOTHS.map((c) => c.hemWidthCm);
  return Math.round((Math.max(...widths) - Math.min(...widths)) * 10) / 10;
}
