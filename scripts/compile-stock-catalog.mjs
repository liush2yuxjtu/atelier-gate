import { mkdir, readFile, writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import shirtRules from "../src/lib/data/shirt-ease-rules-v1.json" with { type: "json" };

const sourcePath = process.argv[2];
if (!sourcePath) throw new Error("Pass the audited fabric_library_4392_v2.json path.");

const source = JSON.parse(await readFile(sourcePath, "utf8"));
if (!source.schema_version?.startsWith("2.") || source.records?.length !== source.count) {
  throw new Error("Expected the audited v2 fabric library.");
}

const tiers = { 高弹: "high", 中弹: "medium", 微弹: "slight", 无弹: "none" };
const drapes = { 强垂: "fluid", 中垂: "moderate", 弱垂: "firm" };
const weightSources = { erp_measured: "measured", name_explicit: "listed", "AI-estimation": "estimated" };
const declaredRisks = { 缩率风险: "shrinkage", 脱落风险: "shedding", 勾丝断针风险: "snagging" };
const clean = (value) => value.trim().replace(/\s+/g, " ");

const indexed = source.records.filter((row) => row.in_stock === true);
const fabrics = indexed.filter((row) => !(row.cat2 === "二次工艺" && /^扣子喷色费/.test(row.name)));
const usedCodes = new Set();
const entries = fabrics.map((row) => {
  const colorCard = clean(row.color_card);
  const spu = clean(row.spu);
  const name = clean(row.name);
  const tier = tiers[row.elasticity_tier];
  const drape = drapes[row.drape_hint_inferred];
  const gsmSource = weightSources[row.gsm_source];
  const gsm = row.gsm_resolved;
  const preset = row.clo3d_preset_id;
  if (!/^S\d+$/.test(colorCard) || !/^SPU\d+$/.test(spu) || !name || !drape || !gsmSource ||
      !tier || !Number.isFinite(gsm) || gsm <= 0 || row.k !== shirtRules.elasticity[tier].k ||
      !/^\d{2}_[a-z0-9_]+$/.test(preset) || usedCodes.has(colorCard)) {
    throw new Error("Invalid or duplicate stock row: " + colorCard);
  }
  usedCodes.add(colorCard);

  const flags = row.quality_flags;
  const tierConflict = flags.some((flag) => flag.startsWith("erp_h_code_conflicts_with_table2:"));
  const risks = [];
  if (row.risk !== "否") {
    const risk = declaredRisks[row.risk];
    if (!risk) throw new Error("Unmapped fabric risk for " + colorCard);
    risks.push(risk);
  }
  if (tierConflict && row.spandex_pct >= 5 && row.spandex_pct <= 8) risks.push("spandex_review");
  if (row.swapped_comp_suspected) risks.push("composition_review");
  const elasticitySource = row.elasticity_source === "table2_spandex_official" ? "table" :
    row.elasticity_source === "erp_h_code_inferred" ? "inventory" : "estimated";
  const knit = row.cat2 === "针织" || row.cat2 === "卫衣" ||
    (row.cat2 !== "梭织" && row.fabric_category.startsWith("knit_"));

  return {
    colorCard,
    spu,
    name,
    composition: clean(row.composition ?? ""),
    gsm,
    gsmSource,
    tier,
    elasticitySource,
    drape,
    knit,
    preset,
    ...(row.width_valid && { widthCm: row.width_cm }),
    ...(!knit && gsm >= 220 && /斜纹|牛津/.test(row.cat3 + " " + name) && { heavyShirting: true }),
    ...(risks.length > 0 && { risks }),
  };
});

entries.sort((a, b) => a.colorCard.localeCompare(b.colorCard));
const output = new URL("../public/data/company-stock-v2.json", import.meta.url);
const data = '{"format":2,"entries":[\n' + entries.map((entry) => JSON.stringify(entry)).join(",\n") + "\n]}\n";
await mkdir(new URL(".", output), { recursive: true });
await writeFile(output, data);
console.log(JSON.stringify({
  sourceRows: source.count,
  markedInStock: indexed.length,
  fabricCards: entries.length,
  excludedServiceFees: indexed.length - entries.length,
  physicalPresets: new Set(entries.map((entry) => entry.preset)).size,
  bytes: Buffer.byteLength(data),
  gzipBytes: gzipSync(data).length,
}));
