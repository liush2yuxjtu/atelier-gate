import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { enMessages } from "../src/lib/i18n/locales/en.ts";
import { zhCNMessages } from "../src/lib/i18n/locales/zh-CN.ts";
import { normalizeLocale, formatTemplate } from "../src/lib/i18n/core.ts";
import {
  computeVisualApprovalHint,
  createInitialVisualApprovalState,
  getVisualApprovalStatusLabel,
} from "../src/lib/machines/visualApprovalMachine.ts";

import { commonMessages } from "../site/i18n/messages-common.js";
import { compareMessages } from "../site/i18n/messages-compare.js";
import { blogMessages } from "../site/i18n/messages-blog.js";

import {
  APPROVAL_PRESETS,
  buildApprovalPrompt,
  normalizeServerLocale,
  resolveRequestLocale,
} from "../server/core.mjs";
import {
  buildOfflineGalleryHtml,
  buildWorkerBriefMarkdown,
  buildZeroContextSpecs,
} from "../server/handoff.mjs";

const root = process.cwd();
const CJK_RE = /[\u4e00-\u9fff]/;

function extractPlaceholders(value) {
  return Array.from(new Set(Array.from(String(value).matchAll(/\{(\w+)\}/g), (m) => m[1]))).sort();
}

function assertDictParity(name, enDict, zhDict) {
  const enKeys = Object.keys(enDict).sort();
  const zhKeys = Object.keys(zhDict).sort();
  assert.ok(enKeys.length > 0, `${name}: en dictionary must not be empty`);

  const missingInZh = enKeys.filter((k) => !Object.hasOwn(zhDict, k));
  const extraInZh = zhKeys.filter((k) => !Object.hasOwn(enDict, k));
  assert.deepEqual(missingInZh, [], `${name}: missing keys in zh-CN: ${missingInZh.join(", ")}`);
  assert.deepEqual(extraInZh, [], `${name}: extra keys in zh-CN: ${extraInZh.join(", ")}`);

  const allowedEmpty = new Set(["sample.draped-maxi.backNote"]);
  for (const key of enKeys) {
    const enVal = enDict[key];
    const zhVal = zhDict[key];
    assert.equal(typeof enVal, "string", `${name}.${key}: en value must be string`);
    assert.equal(typeof zhVal, "string", `${name}.${key}: zh-CN value must be string`);
    if (!allowedEmpty.has(key)) {
      assert.ok(enVal.trim().length > 0, `${name}.${key}: en value must not be empty`);
      assert.ok(zhVal.trim().length > 0, `${name}.${key}: zh-CN value must not be empty`);
    } else {
      assert.equal(enVal, zhVal, `${name}.${key}: intentionally empty key must match across locales`);
    }
    assert.deepEqual(
      extractPlaceholders(enVal),
      extractPlaceholders(zhVal),
      `${name}.${key}: placeholder mismatch between en and zh-CN`,
    );
  }
  console.log(`[PASS] ${name} parity (${enKeys.length} keys)`);
}

// 1. React workbench dictionary parity
assertDictParity("React workbench dictionaries", enMessages, zhCNMessages);

// 2. Static site dictionary parity
assertDictParity("Site commonMessages", commonMessages.en, commonMessages["zh-CN"]);
assertDictParity("Site compareMessages", compareMessages.en, compareMessages["zh-CN"]);
assertDictParity("Site blogMessages", blogMessages.en, blogMessages["zh-CN"]);

const allSiteEn = { ...commonMessages.en, ...compareMessages.en, ...blogMessages.en };
const allSiteZh = { ...commonMessages["zh-CN"], ...compareMessages["zh-CN"], ...blogMessages["zh-CN"] };

// 3. Static HTML pages audit
const SITE_PAGES = [
  { file: "site/index.html", pageKey: "home" },
  { file: "site/changelog/index.html", pageKey: "changelog" },
  { file: "site/compare/index.html", pageKey: "compare" },
  { file: "site/blog/index.html", pageKey: "blog" },
];
if (existsSync(resolve(root, "site/funnel/index.html"))) {
  SITE_PAGES.push({ file: "site/funnel/index.html", pageKey: "funnel" });
}

for (const { file, pageKey } of SITE_PAGES) {
  const html = readFileSync(resolve(root, file), "utf8");
  assert.ok(html.includes('data-lang-toggle="true"'), `${file}: missing language toggle button`);
  assert.ok(!html.includes("fonts.googleapis.com") && !html.includes("fonts.gstatic.com"), `${file}: must not depend on blocked Google Fonts CDN`);
  assert.ok(html.includes('href="/app"'), `${file}: must preserve href="/app" for telemetry`);
  assert.ok(!html.includes('href="/app?lang='), `${file}: must not append ?lang= to /app links`);
  assert.ok(Object.hasOwn(allSiteEn, `meta.${pageKey}.title`), `${file}: missing meta.${pageKey}.title`);
  assert.ok(Object.hasOwn(allSiteZh, `meta.${pageKey}.title`), `${file}: missing zh meta.${pageKey}.title`);

  for (const match of html.matchAll(/data-i18n(?:-html)?="([^"]+)"/g)) {
    const key = match[1];
    assert.ok(Object.hasOwn(allSiteEn, key), `${file}: unknown en key "${key}"`);
    assert.ok(Object.hasOwn(allSiteZh, key), `${file}: unknown zh-CN key "${key}"`);
  }
  for (const match of html.matchAll(/data-i18n-attr="([^"]+)"/g)) {
    for (const pair of match[1].split(";")) {
      const idx = pair.indexOf(":");
      if (idx <= 0) continue;
      const key = pair.slice(idx + 1).trim();
      assert.ok(Object.hasOwn(allSiteEn, key), `${file}: unknown attr en key "${key}"`);
      assert.ok(Object.hasOwn(allSiteZh, key), `${file}: unknown attr zh-CN key "${key}"`);
    }
  }
}
console.log(`[PASS] Static site HTML i18n keys & attributes (${SITE_PAGES.length} pages)`);
const siteStyles = readFileSync(resolve(root, "site/styles.css"), "utf8");
assert.ok(siteStyles.includes("PingFang SC") && siteStyles.includes("Microsoft YaHei"), "site/styles.css: missing local CJK system font fallbacks");

// 4. Changelog (& optional Funnel) completeness
for (const [id, count] of [["v8", 3], ["v7", 3], ["v6", 3], ["v5", 3], ["v4", 3], ["v3", 3], ["v2", 3], ["v1", 3]]) {
  for (const suffix of ["timestamp", "title", "summary"]) {
    assert.ok(Object.hasOwn(commonMessages.en, `changelog.${id}.${suffix}`), `missing changelog.${id}.${suffix}`);
  }
  for (let i = 1; i <= count; i++) {
    assert.ok(Object.hasOwn(commonMessages.en, `changelog.${id}.c${i}`), `missing changelog.${id}.c${i}`);
  }
}
if (existsSync(resolve(root, "site/funnel/index.html"))) {
  for (const stage of ["landing", "workspace", "intake", "evaluate", "converge", "approval", "handoff"]) {
    assert.ok(Object.hasOwn(commonMessages.en, `funnel.stage.${stage}.label`));
    assert.ok(Object.hasOwn(commonMessages.en, `funnel.stage.${stage}.subtitle`));
  }
  for (const gate of ["views", "color", "fabric", "trim", "sleeve", "silhouette", "closure", "pattern"]) {
    assert.ok(Object.hasOwn(commonMessages.en, `funnel.gate.${gate}`));
  }
  for (const card of [
    "view_pair", "color_sampling", "fabric_drape", "surface_splicing",
    "silhouette_stage", "hem_occlusion", "sleeve_armhole", "strap_shoulder",
    "landmark_pins", "corset_shaping", "ruching_pleats", "closure_studio",
    "dxf_frame", "image_approval", "ready_seal",
  ]) {
    assert.ok(Object.hasOwn(commonMessages.en, `funnel.card.${card}`));
  }
  for (const presetId of [...Object.keys(APPROVAL_PRESETS), "unspecified"]) {
    assert.ok(Object.hasOwn(commonMessages.en, `funnel.approvalPreset.${presetId}`), `missing funnel.approvalPreset.${presetId}`);
  }
}
console.log("[PASS] Changelog v1..v8 completeness verified");

// 5. Core locale helpers & state machine bilingual labels
assert.equal(normalizeLocale("zh-Hans"), "zh-CN");
assert.equal(normalizeLocale("en-GB"), "en");
assert.equal(normalizeLocale("fr-FR"), null);
assert.equal(formatTemplate("Hello {name} ({n})", { name: "Ada", n: 8 }), "Hello Ada (8)");

const initialApproval = createInitialVisualApprovalState(false);
assert.equal(getVisualApprovalStatusLabel(initialApproval, "en"), "Manual Trigger");
assert.equal(getVisualApprovalStatusLabel(initialApproval, "zh-CN"), "手动触发");
const missingBackHintEn = computeVisualApprovalHint(
  { frontImage: "/front.jpg", backImage: "", dxfPreview: null },
  3,
  initialApproval,
  "en",
);
const missingBackHintZh = computeVisualApprovalHint(
  { frontImage: "/front.jpg", backImage: "", dxfPreview: null },
  3,
  initialApproval,
  "zh-CN",
);
assert.ok(missingBackHintEn && !CJK_RE.test(missingBackHintEn.label), "en visual approval hint must not contain CJK");
assert.ok(missingBackHintZh && CJK_RE.test(missingBackHintZh.label), "zh-CN visual approval hint should contain Chinese");
console.log("[PASS] Client core locale & VisualApprovalMachine bilingual helpers");

// 6. Server locale resolution, approval prompts, and handoff pack outputs
assert.equal(normalizeServerLocale("en-US,en;q=0.9,zh-CN;q=0.8"), "en");
assert.equal(normalizeServerLocale("zh-CN,zh;q=0.9,en;q=0.8"), "zh-CN");
assert.equal(resolveRequestLocale({ headers: { "accept-language": "en-US" } }, {}), "en");
assert.equal(resolveRequestLocale({ headers: { "accept-language": "en-US" } }, { locale: "zh-CN" }), "zh-CN");

for (const [id, preset] of Object.entries(APPROVAL_PRESETS)) {
  assert.ok(preset.label && preset.label.trim().length > 0, `APPROVAL_PRESETS.${id} missing label`);
  assert.ok(preset.labelEn && preset.labelEn.trim().length > 0, `APPROVAL_PRESETS.${id} missing labelEn`);
  assert.ok(!CJK_RE.test(preset.labelEn), `APPROVAL_PRESETS.${id}.labelEn must not contain CJK`);
}

const sampleGarmentEn = {
  id: "clo-sya0942",
  title: "CLO3D · Sheer-Sleeve Criss-Cross Top",
  scopeTarget: "top_only",
  baseColorName: "Warm Charcoal",
  baseColorHex: "#242228",
  surfaceFinish: "matte",
  silhouette: "bodycon",
  garmentLength: "hip",
  hemOcclusion: "tucked_estimate",
  hemFinish: "twin_needle",
  fabric: "lace_mesh",
  gsmWeight: 190,
  drapeLevel: 72,
  stretchLevel: 68,
  sheerOpacity: 40,
  surfaceSplicing: "sheer_sleeves_opaque_body",
  lining: "half_lined",
  neckline: "criss_cross",
  edgeFinish: "clean_faced",
  sleeveStyle: "wrist_long",
  sleeveCut: "set_in",
  cuffFinish: "straight_hem",
  closure: "pull_on",
  closureLocation: "none",
  hardwareFinish: "none",
  corsetBoning: "none",
  ruchingStyle: "smooth",
  sizeBase: "M",
  avatarStandard: "mia_apose",
  garmentLengthCm: 56,
  chestEaseCm: 4,
  backNote: "后背对称斜片V领交叠",
  excludeLowerGarment: true,
  excludeAccessories: true,
  humanApproved: true,
  pins: [{ id: "p1", side: "front", x: 50, y: 30, label: "Criss-cross neckline" }],
};

const promptEn = buildApprovalPrompt(sampleGarmentEn, "missing_back", "raise back neckline", "en");
const promptZh = buildApprovalPrompt(sampleGarmentEn, "missing_back", "提高后领", "zh-CN");
assert.ok(!CJK_RE.test(promptEn.focusLabel), "en approval focusLabel must not contain CJK");
assert.ok(!CJK_RE.test(promptEn.summary), "en approval summary must not contain CJK");
assert.ok(CJK_RE.test(promptZh.focusLabel), "zh-CN approval focusLabel should contain Chinese");

const specsEn = buildZeroContextSpecs(sampleGarmentEn, "en");
const specsZh = buildZeroContextSpecs(sampleGarmentEn, "zh-CN");
for (const [k, v] of specsEn) {
  assert.ok(!CJK_RE.test(k) && !CJK_RE.test(v), `en handoff spec leaked CJK: ${k} => ${v}`);
}
assert.ok(specsZh.some(([k]) => CJK_RE.test(k)), "zh-CN handoff specs should contain Chinese");

const dummyImages = [
  {
    path: "images/01_reference_front.png",
    role: "front_reference",
    label: "Front Reference",
    mime: "image/png",
    bytes: 68,
    sha256: "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jQioAAAAASUVORK5CYII=", "base64"),
  },
];
const briefEn = buildWorkerBriefMarkdown({
  packId: "test-pack-en",
  garment: sampleGarmentEn,
  imageEntries: dummyImages,
  evaluation: { model: "openai/gpt-6-luna-decisions", visionAttachedCount: 2, overallReady: 0.94 },
  createdAt: Date.UTC(2026, 11, 8),
  locale: "en",
});
assert.ok(!CJK_RE.test(briefEn), "en WORKER_BRIEF.md must not contain CJK");

const galleryEn = buildOfflineGalleryHtml({
  packId: "test-pack-en",
  garment: sampleGarmentEn,
  imageEntries: dummyImages,
  workerBriefMd: briefEn,
  evaluation: { model: "openai/gpt-6-luna-decisions" },
  zipDownloadHref: "/api/handoff/test-pack-en/download.zip",
  createdAt: Date.UTC(2026, 11, 8),
  locale: "en",
});
assert.ok(galleryEn.includes('<html lang="en">'), "en gallery.html must declare lang=en");
assert.ok(galleryEn.includes("data:image/png;base64,"), "en gallery.html must render the raster fixture");
assert.ok(galleryEn.includes("Download Handoff Pack (.zip)"), "en gallery.html missing English download CTA");
assert.ok(!CJK_RE.test(galleryEn), "en gallery.html must not contain CJK");

const briefZh = buildWorkerBriefMarkdown({
  packId: "test-pack-zh",
  garment: sampleGarmentEn,
  imageEntries: dummyImages,
  evaluation: { model: "openai/gpt-6-luna-decisions", visionAttachedCount: 2, overallReady: 0.94 },
  createdAt: Date.UTC(2026, 11, 8),
  locale: "zh-CN",
});
const galleryZh = buildOfflineGalleryHtml({
  packId: "test-pack-zh",
  garment: sampleGarmentEn,
  imageEntries: dummyImages,
  workerBriefMd: briefZh,
  evaluation: { model: "openai/gpt-6-luna-decisions" },
  zipDownloadHref: "/api/handoff/test-pack-zh/download.zip",
  createdAt: Date.UTC(2026, 11, 8),
  locale: "zh-CN",
});
assert.ok(galleryZh.includes('<html lang="zh-CN">'), "zh-CN gallery.html must declare lang=zh-CN");
assert.ok(galleryZh.includes("下载锁版图包 (.zip)"), "zh-CN gallery.html missing Chinese download CTA");
console.log("[PASS] Server approval prompt & Zero-Context Handoff Pack localization (en & zh-CN)");

// 7. React component hardcoded CJK leakage check
function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
  }
  return files;
}

const leaks = [];
for (const file of walk(resolve(root, "src"))) {
  const rel = file.slice(root.length + 1).replace(/\\/g, "/");
  if (
    rel.startsWith("src/lib/i18n/") ||
    rel === "src/lib/samples.ts" ||
    rel === "src/lib/dxf.ts" ||
    rel === "src/lib/machines/visualApprovalMachine.ts"
  ) {
    continue;
  }
  const lines = readFileSync(file, "utf8").split("\n");
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!CJK_RE.test(trimmed)) return;
    // Allow comments, intentional bilingual matchers/regexes in App.tsx, and the "中文" toggle label
    if (trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("{/*")) return;
    if (rel === "src/App.tsx" && (trimmed === "中文" || /\/.+\/i?\.test|startsWith\("|includes\("/.test(trimmed))) {
      return;
    }
    leaks.push(`${rel}:${idx + 1}: ${trimmed}`);
  });
}
assert.deepEqual(leaks, [], `Unexpected hardcoded CJK in React UI:\n${leaks.join("\n")}`);
console.log("[PASS] React UI zero hardcoded CJK leakage audit");

// 8. Built dist/ verification (if already built)
if (existsSync(resolve(root, "dist"))) {
  for (const rel of [
    "dist/i18n/core.js",
    "dist/i18n/messages-common.js",
    "dist/i18n/messages-compare.js",
    "dist/i18n/messages-blog.js",
    "dist/index.html",
    "dist/changelog/index.html",
    "dist/compare/index.html",
    "dist/blog/index.html",
    "dist/app/index.html",
  ]) {
    assert.ok(existsSync(resolve(root, rel)), `Missing built artifact: ${rel}`);
  }
  console.log("[PASS] Built dist/ i18n assets & assembled pages verified");
}

console.log("\nAll i18n verification suites passed.");
