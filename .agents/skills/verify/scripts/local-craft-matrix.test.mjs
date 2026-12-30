import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import atlas from "../../../../src/lib/data/garment-catalog/atlas.json" with { type: "json" };
import taxonomy from "../../../../src/lib/data/garment-catalog/taxonomy.json" with { type: "json" };
import { craftMatrixEn, craftMatrixZh } from "../../../../src/lib/i18n/slices/craftMatrix.ts";
import {
  BOOK_LOCAL_CRAFT_FAMILIES,
  LOCAL_CHECK_ZONES,
  validateLocalCraftSelection,
} from "../../../../shared/garment-spec.mjs";
import {
  getLocalCraft,
  LOCAL_CRAFT_BOOK_CHAPTERS,
  LOCAL_CRAFT_CATALOG,
  LOCAL_CRAFT_FAMILIES,
  LOCAL_CRAFT_TAXONOMY,
  LOCAL_CRAFT_TIERS,
  recommendLocalCrafts,
  searchLocalCraftBook,
  searchLocalCrafts,
} from "../../../../shared/local-craft-families.mjs";

const read = (relative) => readFileSync(new URL(relative, import.meta.url), "utf8");
const catalogIds = (entries) => entries.map((entry) => entry.id);
const embeddedHtml = read("../../../../public/data/check-garment.html");
const embeddedIndex = JSON.parse(embeddedHtml.match(/window\.__PATTERN_INDEX__\s*=\s*(\{[^\n]*\});/u)[1]);
const embeddedRows = new Map(embeddedIndex.rows.map((row) => [row.id, row]));

test("all six families contain entries and preserve every actionable atlas ID", () => {
  assert.deepEqual(LOCAL_CRAFT_FAMILIES.map(({ id }) => id), BOOK_LOCAL_CRAFT_FAMILIES);
  assert.equal(LOCAL_CRAFT_FAMILIES.reduce((count, { chapterIds }) => count + chapterIds.length, 0), 44);
  for (const family of LOCAL_CRAFT_FAMILIES) {
    assert.ok(searchLocalCrafts("", { familyId: family.id }).length);
  }

  const expected = { sleeve: 19, collar: 34, craft: 184, part: 157 };
  const counts = Object.fromEntries(Object.keys(expected).map((kind) => [
    kind, LOCAL_CRAFT_CATALOG.filter((entry) => entry.kind === kind).length,
  ]));
  assert.deepEqual(counts, expected);
  assert.equal(atlas.rows.filter((row) => row.kind === "family").length, 22);
  assert.ok(counts.sleeve + counts.collar + counts.craft >= 237);
  assert.equal(new Set(catalogIds(LOCAL_CRAFT_CATALOG)).size, LOCAL_CRAFT_CATALOG.length);

  for (const row of atlas.rows.filter(({ kind }) => kind !== "family")) {
    const item = getLocalCraft(row.id);
    assert.equal(item?.label, row.label, row.id);
    assert.ok(item.labelEn?.trim(), row.id);
    assert.match(item.labelEn, /[a-z]/i, row.id);
  }
  assert.deepEqual(catalogIds(searchLocalCrafts("", { familyId: "necklines_collars" })
    .filter(({ kind }) => kind === "collar")), Array.from({ length: 34 }, (_, index) => `C${String(index + 1).padStart(2, "0")}`));
  assert.deepEqual(catalogIds(searchLocalCrafts("", { familyId: "sleeves_cuffs" })
    .filter(({ kind }) => kind === "sleeve")), Array.from({ length: 19 }, (_, index) => `S${String(index + 1).padStart(2, "0")}`));

  for (const entry of LOCAL_CRAFT_CATALOG) {
    assert.equal(validateLocalCraftSelection(entry).ok, true, entry.id);
  }
});

test("book provenance covers 4 volumes, 44 chapters and all 705 indexed sections", () => {
  assert.equal(LOCAL_CRAFT_BOOK_CHAPTERS.length, 44);
  assert.deepEqual([...new Set(LOCAL_CRAFT_BOOK_CHAPTERS.map(({ volume }) => volume))], [1, 2, 3, 4]);
  assert.deepEqual(LOCAL_CRAFT_BOOK_CHAPTERS.map(({ id }) => id).sort(),
    LOCAL_CRAFT_FAMILIES.flatMap(({ chapterIds }) => chapterIds).sort());
  const sections = LOCAL_CRAFT_BOOK_CHAPTERS.flatMap((chapter) => chapter.sections);
  assert.equal(sections.length, 705);
  assert.equal(new Set(sections.map(({ id }) => id)).size, 705);

  const sources = [
    ...LOCAL_CRAFT_BOOK_CHAPTERS.map(({ id, fromPage, pdfFromPage }) => [id, fromPage, pdfFromPage]),
    ...sections.map(({ id, page, pdfPage }) => [id, page, pdfPage]),
  ];
  for (const [id, page, pdf] of sources) {
    assert.equal(embeddedRows.get(id)?.page, page, id);
    assert.equal(embeddedRows.get(id)?.pdf, pdf, id);
  }

  const chapters = new Map(LOCAL_CRAFT_BOOK_CHAPTERS.map((chapter) => [chapter.id, chapter]));
  for (const entry of LOCAL_CRAFT_CATALOG) {
    for (const ref of entry.bookRefs) {
      const chapter = chapters.get(ref.chapterId);
      assert.equal(ref.volume, chapter.volume, entry.id);
      assert.ok(ref.fromPage >= chapter.fromPage && ref.toPage <= chapter.toPage, entry.id);
      assert.ok(ref.fromPage <= ref.toPage, entry.id);
      assert.equal(ref.pdfFromPage - ref.fromPage, chapter.pdfFromPage - chapter.fromPage, entry.id);
    }
  }

  assert.equal(getLocalCraft("book:dart-rotation").bookRefs[0].fromPage, 143);
  assert.equal(getLocalCraft("book:back-crotch").bookRefs[0].fromPage, 68);
  assert.equal(getLocalCraft("book:detachable-hood").bookRefs[0].chapterId, "v2_c11");
  assert.ok(searchLocalCraftBook("枪驳领").some((chapter) => chapter.sections.some((s) => s.page === 97)));
  assert.ok(searchLocalCraftBook("Detachable hoods", "hoods_shoulders").some(({ id }) => id === "v2_c11"));
});

test("tier labels reflect real 3D zones, atlas checks and sewing specs", () => {
  assert.deepEqual([...new Set(LOCAL_CRAFT_CATALOG.map(({ tier }) => tier))].sort(), [...LOCAL_CRAFT_TIERS].sort());
  const live = searchLocalCrafts("", { tier: "tier_a_3d" });
  assert.deepEqual([...new Set(live.map(({ local3dZone }) => local3dZone))].sort(), [...LOCAL_CHECK_ZONES].sort());
  assert.equal(getLocalCraft("S10").local3dZone, "flare-sleeve");
  assert.equal(getLocalCraft("C22").local3dZone, "pleated-collar");
  assert.equal(getLocalCraft("book:elastic-cuff").local3dZone, "elastic-cuff");

  const flat = searchLocalCrafts("", { tier: "tier_b_2d" });
  assert.equal(new Set(flat.map(({ solverKey }) => solverKey)).size, 22);
  assert.equal(getLocalCraft("S07").atlasRefId, "S07");
  assert.equal(getLocalCraft("C03").atlasRefId, "v2_c2");
  for (const entry of flat) {
    assert.equal(entry.local3dZone, null, entry.id);
    assert.ok(entry.solverKey, entry.id);
    assert.ok(embeddedRows.has(entry.atlasRefId), entry.id);
  }

  const instructions = searchLocalCrafts("", { tier: "tier_c_spec" });
  assert.equal(instructions.filter(({ kind }) => kind === "craft").length, 184);
  assert.equal(instructions.filter(({ kind }) => kind === "part").length, 157);
  assert.equal(getLocalCraft("K08-14").tier, "tier_c_spec");
  for (const { id, local3dZone, atlasRefId } of instructions) {
    assert.equal(local3dZone, null, id);
    assert.equal(atlasRefId, null, id);
  }
});

test("all 12 taxonomy axes and the 27 drafting operations resolve into searchable choices", () => {
  assert.equal(Object.keys(LOCAL_CRAFT_TAXONOMY.axes).length, 12);
  assert.equal(Object.values(LOCAL_CRAFT_TAXONOMY.axes).flat().length, 278);
  assert.equal(LOCAL_CRAFT_TAXONOMY.operations.length, 27);
  assert.equal(taxonomy.length, 305);
  for (const row of taxonomy) assert.ok(searchLocalCrafts(row.id).length > 0, row.id);

  assert.ok(catalogIds(searchLocalCrafts("exp_cuff_gathered")).includes("K08-14"));
  assert.ok(searchLocalCraftBook("女西裤后片直裆斜线的确定").find(({ id }) => id === "v3_c4"));
});

test("Chinese and English names, aliases, and tier filters rank actionable matches", () => {
  const queries = [
    ["泡泡袖", "S07"], ["喇叭袖", "S10"], ["公主线", "K05-04"],
    ["滚边", "K03-16"], ["隐形拉链", "K08-02"], ["puff sleeve", "S07"],
    ["BELL SLEEVE", "S10"], ["princess seam", "K05-04"], ["piping", "K03-16"],
    ["concealed zip", "K08-02"], ["  Ｐｅｔｅｒ  Ｐａｎ collar  ", "C18"],
    ["lantern sleeve", "S11"], ["后裆 5cm 内斜", "book:back-crotch"],
    ["30d fusible interlining", "K07-05"], ["胸杯", "K10-08"],
  ];
  for (const [query, id] of queries) assert.equal(searchLocalCrafts(query)[0]?.id, id, query);

  assert.deepEqual(catalogIds(searchLocalCrafts("喇叭袖", { familyId: "sleeves_cuffs", tier: "tier_a_3d" })), ["S10"]);
  assert.deepEqual(searchLocalCrafts("喇叭袖", { familyId: "necklines_collars" }), []);
  assert.deepEqual(searchLocalCrafts("泡泡袖", { tier: "tier_c_spec" }), []);
  assert.deepEqual(searchLocalCrafts("no garment phrase 9zk"), []);
});

test("recommendations use visible garment details and keep the collapsed list bounded", () => {
  const puffDress = {
    title: "船领泡泡袖连衣裙",
    scopeTarget: "dress_only",
    neckline: "boat",
    sleeveStyle: "wrist_long",
    sleeveCut: "bishop_puff",
    cuffFinish: "elastic_gather",
    closure: "invisible_zip",
    garmentLength: "midi",
  };
  const trousers = {
    title: "Wide-leg trousers",
    scopeTarget: "bottom_only",
    sleeveStyle: "wrist_long",
    neckline: "boat",
  };
  const strapless = {
    title: "浅粉心形抹胸鱼尾裙",
    scopeTarget: "dress_only",
    sleeveStyle: "sleeveless",
    sleeveCut: "bishop_puff",
    cuffFinish: "button_cuff",
    neckline: "sweetheart",
    closure: "invisible_zip",
  };
  const hoodie = { title: "连衣帽卫衣", sleeveStyle: "wrist_long", sleeveCut: "drop_shoulder" };
  const shirt = {
    title: "Woven shirt",
    garmentSpec: { measurements: { category: "shirt" }, topology: { sleeve: "set_in" } },
    sleeveStyle: "wrist_long",
    closure: "button_placket",
  };
  for (const garment of [puffDress, trousers, strapless, hoodie, shirt, null]) {
    const recommendations = recommendLocalCrafts(garment);
    assert.ok(recommendations.length >= 4 && recommendations.length <= 6, garment?.title);
    assert.equal(new Set(catalogIds(recommendations)).size, recommendations.length);
    assert.deepEqual(recommendLocalCrafts(garment), recommendations);
  }
  const puffIds = catalogIds(recommendLocalCrafts(puffDress));
  for (const id of ["S07", "C04", "K08-02", "book:elastic-cuff"]) assert.ok(puffIds.includes(id), id);
  assert.ok(!puffIds.includes("S09"));
  const lower = recommendLocalCrafts(trousers);
  assert.ok(catalogIds(lower).includes("book:back-crotch"));
  assert.ok(catalogIds(lower).includes("book:wide-trouser-leg"));
  assert.ok(lower.every(({ familyId }) => !["necklines_collars", "sleeves_cuffs", "hoods_shoulders"].includes(familyId)));
  const straplessIds = catalogIds(recommendLocalCrafts(strapless));
  assert.ok(straplessIds.includes("C08") && straplessIds.includes("S19") && straplessIds.includes("book:fishtail-skirt"));
  assert.ok(!straplessIds.includes("S09") && !straplessIds.includes("K04-09"));
  assert.ok(catalogIds(recommendLocalCrafts(hoodie)).includes("book:sewn-hood"));
  assert.ok(catalogIds(recommendLocalCrafts(shirt)).includes("K04-14"));
  assert.ok(recommendLocalCrafts(puffDress, ["S07", "C04"]).every(({ id }) => id !== "S07" && id !== "C04"));
});

test("locale slices have identical placeholders and the component has no CJK literals", () => {
  const keys = Object.keys(craftMatrixEn).sort();
  assert.deepEqual(Object.keys(craftMatrixZh).sort(), keys);
  const placeholders = (template) => [...template.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
  for (const key of keys) {
    assert.deepEqual(placeholders(craftMatrixZh[key]), placeholders(craftMatrixEn[key]), key);
    assert.ok(craftMatrixZh[key].trim() && craftMatrixEn[key].trim(), key);
  }
  for (const family of BOOK_LOCAL_CRAFT_FAMILIES) assert.ok(keys.includes(`craftMatrix.family.${family}`));
  for (const tier of LOCAL_CRAFT_TIERS) assert.ok(keys.includes(`craftMatrix.${tier}`));
  assert.doesNotMatch(read("../../../../src/components/elements/LocalCraftMatrix.tsx"),
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u);
});
