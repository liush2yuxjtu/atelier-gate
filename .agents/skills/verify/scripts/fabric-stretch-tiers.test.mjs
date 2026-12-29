import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import {
  ERP_AUDIT_EXAMPLES,
  ERP_STRETCH_TIERS,
  LOCKED_COMPARE_CLOTHS,
  LOCKED_COMPARE_VIEWS,
  getCompareWidthSpanCm,
  getDefaultClothForTier,
  getErpStretchByCode,
  getErpStretchTier,
} from "../../../../shared/fabric-stretch-tiers.mjs";

test("ERP 4-3-2-1 stretch tiers enforce inverted 4=none to 1=high mapping", () => {
  assert.deepEqual(
    ERP_STRETCH_TIERS.map((entry) => [entry.erpCode, entry.tier]),
    [
      [4, "none"],
      [3, "slight"],
      [2, "medium"],
      [1, "high"],
    ],
  );
  assert.equal(getErpStretchByCode(4).tier, "none");
  assert.equal(getErpStretchByCode(3).tier, "slight");
  assert.equal(getErpStretchByCode(2).tier, "medium");
  assert.equal(getErpStretchByCode(1).tier, "high");
  assert.equal(getErpStretchTier("high").erpCode, 1);
  assert.equal(getErpStretchTier("none").erpCode, 4);
});

test("5-cloth locked-avatar benchmark preserves 13.5 cm hem span and tier routing", () => {
  assert.equal(LOCKED_COMPARE_CLOTHS.length, 5);
  assert.equal(getCompareWidthSpanCm(), 13.5);
  assert.equal(getDefaultClothForTier("high").id, "knit");
  assert.equal(getDefaultClothForTier("medium").id, "puffer");
  assert.equal(getDefaultClothForTier("slight").id, "sheer");
  assert.equal(getDefaultClothForTier("none").id, "woven");
});

test("all 25 pixel-locked WebP fabric comparison assets exist on disk", () => {
  const root = process.cwd();
  for (const cloth of LOCKED_COMPARE_CLOTHS) {
    for (const view of LOCKED_COMPARE_VIEWS) {
      const file = resolve(root, "public", "data", "fabric-compare", cloth.id, `${view}.webp`);
      assert.ok(existsSync(file), `Missing locked-avatar asset: ${file}`);
      assert.ok(statSync(file).size > 2000, `Asset too small: ${file}`);
    }
  }
});

test("ERP audit dataset contains all 5 verified rows with cell coordinates", () => {
  assert.equal(ERP_AUDIT_EXAMPLES.length, 5);
  assert.equal(ERP_AUDIT_EXAMPLES.filter((r) => r.isConflict).length, 4);
  for (const row of ERP_AUDIT_EXAMPLES) {
    assert.ok(row.cells.length >= 4, `${row.spu}: expected >= 4 Excel cell coordinates`);
  }
});
