#!/usr/bin/env node
/**
 * Atelier Gate · Design System Governance Verifier
 *
 * Enforces:
 * 1. DESIGN.md & design-system/tokens.json structural validity and source parity
 * 2. Offline-safe design-system/gallery.html (zero external CDN links)
 * 3. Zero <13px hardcoded font sizes in redesigned CSS, component, and gallery
 * 4. Zero leaked engineering/ERP terms (SPU, ERP, WASM, kPa) in DesignerFabricCompare.tsx visible JSX & redesign i18n copy
 * 5. Zero hardcoded CJK characters in DesignerFabricCompare.tsx
 * 6. Single-capsule hygiene, anti-ugly bans, and test selector preservation
 * 7. Visual canvas governance, zero scroll, text budgets, and no craft shortcut chrome
 */

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

const MIN_FONT_PX = 13;
const BANNED_VISIBLE_TERMS = ["SPU", "ERP", "WASM", "kPa"];
const CJK_RE = /[\u4e00-\u9fff]/;
const NODE_SURFACES = new Set(["fc-node", "fc-media", "fc-media-panel"]);
const SCROLL_LISTS = new Set(["cpps-node-list", "pd-gallery-grid", "fc-add-menu"]);

function readRel(relPath) {
  const full = resolve(root, relPath);
  assert.ok(existsSync(full), `Missing required design system artifact: ${relPath}`);
  return readFileSync(full, "utf8");
}

function checkSub13pxFonts(relPath, content) {
  const violations = [];
  const lines = content.split("\n");
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("*")) return;

    // Match CSS font-size: <num>px
    for (const m of line.matchAll(/font-size\s*:\s*([0-9]+(?:\.[0-9]+)?)px\b/gi)) {
      const px = Number(m[1]);
      if (px < MIN_FONT_PX) {
        violations.push(`${relPath}:${idx + 1} font-size ${px}px < ${MIN_FONT_PX}px`);
      }
    }

    // Match CSS font-size: <num>rem (assuming 16px root)
    for (const m of line.matchAll(/font-size\s*:\s*([0-9]+(?:\.[0-9]+)?)rem\b/gi)) {
      const px = Number(m[1]) * 16;
      if (px + 1e-6 < MIN_FONT_PX) {
        violations.push(`${relPath}:${idx + 1} font-size ${m[1]}rem (${px.toFixed(1)}px) < ${MIN_FONT_PX}px`);
      }
    }

    // Match Tailwind arbitrary text-[<num>px]
    for (const m of line.matchAll(/\btext-\[([0-9]+(?:\.[0-9]+)?)px\]/g)) {
      const px = Number(m[1]);
      if (px < MIN_FONT_PX) {
        violations.push(`${relPath}:${idx + 1} Tailwind text-[${px}px] < ${MIN_FONT_PX}px`);
      }
    }

    // Match Tailwind text-xs (12px) or text-[<num>rem]
    if (/\btext-xs\b/.test(line)) {
      violations.push(`${relPath}:${idx + 1} Tailwind text-xs (12px) < ${MIN_FONT_PX}px`);
    }
    for (const m of line.matchAll(/\btext-\[([0-9]+(?:\.[0-9]+)?)rem\]/g)) {
      const px = Number(m[1]) * 16;
      if (px + 1e-6 < MIN_FONT_PX) {
        violations.push(`${relPath}:${idx + 1} Tailwind text-[${m[1]}rem] (${px.toFixed(1)}px) < ${MIN_FONT_PX}px`);
      }
    }
  });
  return violations;
}

function targets(selector, matches, nestedMatch = false) {
  // Only the subject receives declarations. Ancestors, :has(), and :not() don't.
  const rightmostCombinator = selector.findLastIndex((part) => part.type === "combinator");
  const subject = selector.slice(rightmostCombinator + 1);
  if (subject.some((part) => part.type === "pseudo-element")) return false;
  return subject.some((part) =>
    matches(part) ||
    (nestedMatch && part.type === "nesting") ||
    ((part.kind === "is" || part.kind === "where") &&
      part.selectors.some((option) => targets(option, matches, nestedMatch))),
  );
}

function checkCanvasOverflow(relPath) {
  // Vite already resolves Lightning CSS for this app. Use its rule and selector AST.
  const requireFromVite = createRequire(import.meta.resolve("vite/package.json"));
  const { transform } = requireFromVite("lightningcss");
  const violations = [];
  const isScroll = (value) => value === "auto" || value === "scroll";

  function inspectRules(rules, parent = { surface: false, vertical: false, insideNode: false }) {
    for (const { type, value } of rules) {
      const isSurface = (selector) => targets(selector, (part) =>
        (part.type === "class" && NODE_SURFACES.has(part.name)) ||
        (part.type === "attribute" && part.name === "data-flora-node"),
      parent.surface);
      const isNodeScoped = (selector) => parent.insideNode || isSurface(selector) || selector.some((part, index) =>
        (part.value === "child" || part.value === "descendant") && isSurface(selector.slice(0, index)),
      ) || targets(selector, (part) => part.type === "class" && part.name === "fc-details-crafts-bar");
      const isList = (selector) => {
        const subject = selector.slice(selector.findLastIndex((part) => part.type === "combinator") + 1);
        return subject.some((part) =>
          (part.type === "class" && SCROLL_LISTS.has(part.name)) ||
          (part.type === "attribute" && part.name === "data-scroll-list" &&
            part.operation?.operator === "equal" && part.operation.value === "true"),
        );
      };
      const scope = type === "style" ? {
        surface: value.selectors.some(isSurface),
        vertical: value.selectors.some((selector) => isSurface(selector) || (isNodeScoped(selector) && !isList(selector))),
        insideNode: value.selectors.some(isNodeScoped),
      } : parent;
      if ((type === "style" || type === "nested-declarations") && value.declarations) {
        const { declarations, importantDeclarations } = value.declarations;
        for (const { property, value: overflow } of [...declarations, ...importantDeclarations]) {
          const horizontal = property === "overflow" ? overflow.x : property === "overflow-x" ? overflow : null;
          const vertical = property === "overflow" ? overflow.y : property === "overflow-y" ? overflow : null;
          if ((scope.vertical && isScroll(vertical)) || (scope.surface && isScroll(horizontal))) {
            violations.push(`${relPath}:${value.loc.line + 1} ${property} enables canvas node scrolling`);
          }
        }
      }
      if (value?.rules) inspectRules(value.rules, scope);
    }
  }

  transform({
    filename: relPath,
    code: Buffer.from(readRel(relPath)),
    visitor: { StyleSheet(sheet) { inspectRules(sheet.rules); } },
  });
  return violations;
}

// ---------------------------------------------------------------------------
// 1. DESIGN.md Constitution Validation
// ---------------------------------------------------------------------------
const designMd = readRel("DESIGN.md");
for (const requiredPhrase of [
  "Big Visuals",
  "Few Words",
  "No Developer Artifacts",
  "Clean UX",
  "Infinite Canvas",
  "13px",
  "Anti-Ugly",
  "NO NEW WINDOW in this; just new node is allowed",
]) {
  assert.ok(
    designMd.includes(requiredPhrase),
    `DESIGN.md missing required section/term: "${requiredPhrase}"`,
  );
}
console.log("[PASS] DESIGN.md constitution verified");

// ---------------------------------------------------------------------------
// 2. design-system/tokens.json Validation & Source Parity
// ---------------------------------------------------------------------------
const tokensRaw = readRel("design-system/tokens.json");
const tokens = JSON.parse(tokensRaw);
for (const section of ["color", "typography", "spacing", "radius", "shadow", "motion", "layout", "governance"]) {
  assert.ok(tokens[section], `design-system/tokens.json missing "${section}" group`);
}
assert.ok(
  tokens.typography.size.floorPx >= MIN_FONT_PX,
  `tokens.json typography.size.floorPx must be >= ${MIN_FONT_PX}`,
);
assert.ok(
  tokens.layout.visualViewportMinRatio >= 0.75,
  "tokens.json layout.visualViewportMinRatio must be >= 0.75",
);
assert.ok(
  tokens.layout.compareStageMinWidthRatio >= 0.72,
  "tokens.json layout.compareStageMinWidthRatio must be >= 0.72",
);
assert.equal(
  tokens.layout.maxHeroCapsules,
  1,
  "tokens.json layout.maxHeroCapsules must equal 1",
);
assert.equal(
  tokens.governance.noNewWindowNodeOnly,
  true,
  "tokens.json governance.noNewWindowNodeOnly must be true",
);

const indexCss = readRel("src/index.css").toLowerCase();
for (const [label, hex] of [
  ["canvas.bg", tokens.color.canvas.bg.$value],
  ["canvas.dot", tokens.color.canvas.dot.$value],
  ["canvas.surface", tokens.color.canvas.surface.$value],
  ["semantic.accent", tokens.color.semantic.accent.$value],
  ["semantic.pass", tokens.color.semantic.pass.$value],
  ["semantic.warn", tokens.color.semantic.warn.$value],
  ["semantic.hint", tokens.color.semantic.hint.$value],
]) {
  assert.ok(
    indexCss.includes(String(hex).toLowerCase()),
    `tokens.json ${label} (${hex}) out of sync with src/index.css`,
  );
}
console.log("[PASS] design-system/tokens.json schema & src/index.css parity verified");

for (const [section, key, expected] of [
  ["governance", "noCardsOnCards", true],
  ["governance", "noInnerScrollTrap", true],
  ["governance", "minimalVisualTextBudget", true],
  ["governance", "nonLinearDefaultTopology", "parallel_fanout"],
  ["layout", "pureVisualNodeMinRatio", 0.75],
  ["layout", "maxNestedCardDepth", 1],
]) {
  assert.equal(tokens[section][key], expected, `tokens.json ${section}.${key} must be ${expected}`);
}
for (const [key, floor, ceiling] of [
  ["visualNodeMaxVisibleCharsZh", 1, 32],
  ["visualNodeMaxVisibleCharsEn", 1, 52],
  ["controlPlaceholderMaxChars", 0, 18],
]) {
  const budget = tokens.layout[key];
  assert.ok(
    Number.isInteger(budget) && budget >= floor && budget <= ceiling,
    `tokens.json layout.${key} must be an integer from ${floor} to ${ceiling}`,
  );
}
const canvasOverflowViolations = checkCanvasOverflow("src/styles/flora-canvas.css");
assert.equal(
  canvasOverflowViolations.length,
  0,
  `Canvas node scroll rules found:\n${canvasOverflowViolations.join("\n")}`,
);
console.log("[PASS] Canvas governance tokens and zero-scroll CSS verified");

// ---------------------------------------------------------------------------
// 3. Offline Gallery Check (design-system/gallery.html)
// ---------------------------------------------------------------------------
const galleryHtml = readRel("design-system/gallery.html");
for (const blockedCdn of ["fonts.googleapis.com", "fonts.gstatic.com", "cdn.jsdelivr.net", "unpkg.com", "cdnjs.cloudflare.com"]) {
  assert.ok(!galleryHtml.includes(blockedCdn), `design-system/gallery.html must be offline (found ${blockedCdn})`);
}
console.log("[PASS] design-system/gallery.html offline integrity verified");

// ---------------------------------------------------------------------------
// 4. Typography >= 13px Floor Across All Redesigned Assets
// ---------------------------------------------------------------------------
const fontAuditFiles = [
  "src/styles/design-system-tokens.css",
  "src/styles/fabric-compare-redesign.css",
  "src/components/elements/DesignerFabricCompare.tsx",
  "design-system/gallery.html",
];
const fontViolations = [];
for (const rel of fontAuditFiles) {
  fontViolations.push(...checkSub13pxFonts(rel, readRel(rel)));
}
assert.deepEqual(
  fontViolations,
  [],
  `Sub-${MIN_FONT_PX}px font sizes detected:\n${fontViolations.join("\n")}`,
);
console.log(`[PASS] Zero <${MIN_FONT_PX}px font sizes across ${fontAuditFiles.length} redesigned files`);

// ---------------------------------------------------------------------------
// 5. DesignerFabricCompare.tsx Visible JSX Hygiene & Anti-Ugly Gates
// ---------------------------------------------------------------------------
const dfcTsx = readRel("src/components/elements/DesignerFabricCompare.tsx");

// 5a. Extract JSX return block to verify visible JSX has zero SPU / ERP / WASM / kPa leaks
const returnIdx = dfcTsx.indexOf("return (");
assert.ok(returnIdx >= 0, "DesignerFabricCompare.tsx missing JSX return block");
const jsxSection = dfcTsx.slice(returnIdx);
const jsxWithoutComments = jsxSection
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
  .replace(/\/\/.*$/gm, "");

// Inspect JSX text nodes and visible string literals (excluding data-* attributes and JS identifier names like ERP_STRETCH_TIERS)
const visibleTextSnippets = [];
for (const m of jsxWithoutComments.matchAll(/>([^<>{}]+)</g)) {
  const txt = m[1].trim();
  if (txt) visibleTextSnippets.push(txt);
}
for (const m of jsxWithoutComments.matchAll(/\b(?:aria-label|title|alt|placeholder)="([^"]+)"/g)) {
  visibleTextSnippets.push(m[1]);
}
const joinedVisible = visibleTextSnippets.join(" ");
for (const term of BANNED_VISIBLE_TERMS) {
  const re = new RegExp(`\\b${term}\\b`, "i");
  assert.ok(
    !re.test(joinedVisible),
    `DesignerFabricCompare.tsx leaked banned term "${term}" in visible JSX`,
  );
}
// Also ensure raw {row.spu} or dfc.erpAuditToggle / dfc.erpScaleNote are not rendered
assert.ok(!jsxWithoutComments.includes(".spu"), "DesignerFabricCompare.tsx must not render .spu in visible JSX");
assert.ok(!jsxWithoutComments.includes("dfc.erpAuditToggle"), "DesignerFabricCompare.tsx must not render raw ERP toggle copy");
assert.ok(!jsxWithoutComments.includes("dfc.erpScaleNote"), "DesignerFabricCompare.tsx must not render raw ERP scale copy");
console.log("[PASS] DesignerFabricCompare.tsx zero SPU/ERP/WASM/kPa leaks in visible JSX");

// 5b. Zero hardcoded CJK in DesignerFabricCompare.tsx
const cjkViolations = [];
dfcTsx.split("\n").forEach((line, idx) => {
  const trimmed = line.trim();
  if (!CJK_RE.test(trimmed)) return;
  if (trimmed.startsWith("//") || trimmed.startsWith("/*") || trimmed.startsWith("{/*")) return;
  cjkViolations.push(`DesignerFabricCompare.tsx:${idx + 1}: ${trimmed}`);
});
assert.deepEqual(cjkViolations, [], `Hardcoded CJK found in DesignerFabricCompare.tsx:\n${cjkViolations.join("\n")}`);
console.log("[PASS] DesignerFabricCompare.tsx zero hardcoded CJK");

// 5c. Single-capsule hygiene & anti-ugly bans
const capsuleMatches = jsxWithoutComments.match(/className="[^"]*\bfabric-preview-capsule\b[^"]*"/g) ?? [];
assert.equal(
  capsuleMatches.length,
  1,
  `Single-capsule rule violation: expected 1 fabric-preview-capsule, found ${capsuleMatches.length}`,
);

for (const bannedClass of ["dfc-floor-line", "dfc-lock-pill", "dfc-delta-pill", "dfc-grid-flag", "is-max", "is-min"]) {
  assert.ok(
    !jsxWithoutComments.includes(bannedClass),
    `Anti-ugly violation: DesignerFabricCompare.tsx must not render "${bannedClass}"`,
  );
}

// 5d. Required data-* test selectors preserved
const requiredSelectors = [
  "data-designer-compare",
  "data-compare-layout",
  "data-compare-cloth",
  "data-compare-tier",
  "data-locked-avatar",
  "data-stretch-tier-btn",
  "data-compare-swatch",
  "data-apply-stretch-tier",
  "data-compare-view",
  "data-compare-layout-toggle",
  "data-grid-cloth",
];
for (const sel of requiredSelectors) {
  assert.ok(
    jsxWithoutComments.includes(sel),
    `Missing required test selector "${sel}" in DesignerFabricCompare.tsx`,
  );
}
console.log(`[PASS] Single-capsule hygiene, anti-ugly bans, and ${requiredSelectors.length} test selectors verified`);

// ---------------------------------------------------------------------------
// 6. Redesign i18n Slice Parity & Clean Copy Audit
// ---------------------------------------------------------------------------
const { fabricCompareRedesignEn, fabricCompareRedesignZh } = await import(
  "../src/lib/i18n/slices/fabricCompareRedesign.ts"
);
const enKeys = Object.keys(fabricCompareRedesignEn).sort();
const zhKeys = Object.keys(fabricCompareRedesignZh).sort();
assert.deepEqual(enKeys, zhKeys, "fabricCompareRedesignEn and fabricCompareRedesignZh keys must match");

for (const key of enKeys) {
  const enVal = fabricCompareRedesignEn[key];
  const zhVal = fabricCompareRedesignZh[key];
  assert.ok(!CJK_RE.test(enVal), `fabricCompareRedesignEn.${key} must not contain CJK`);
  for (const term of BANNED_VISIBLE_TERMS) {
    const re = new RegExp(`\\b${term}\\b`, "i");
    assert.ok(!re.test(enVal), `fabricCompareRedesignEn.${key} leaked banned term "${term}"`);
    assert.ok(!re.test(zhVal), `fabricCompareRedesignZh.${key} leaked banned term "${term}"`);
  }
}
console.log(`[PASS] fabricCompareRedesign i18n slice parity (${enKeys.length} keys) & clean copy verified`);

// ---------------------------------------------------------------------------
// 7. Canvas-Node-Only Law ("NO NEW WINDOW in this; just new node is allowed.")
// ---------------------------------------------------------------------------
const craftStage = readRel("src/components/elements/CraftPinPopoverStage.tsx");
const nodeOnlyFiles = [
  ["CraftPinPopoverStage.tsx", craftStage],
  ["RoadResults.tsx", readRel("src/components/road/RoadResults.tsx")],
  ["OptionPort.tsx", readRel("src/components/road/OptionPort.tsx")],
  ["RoadMedia.tsx", readRel("src/components/road/RoadMedia.tsx")],
  ["RoadDesign.tsx", readRel("src/components/road/RoadDesign.tsx")],
  ["RoadVolume.tsx", readRel("src/components/road/RoadVolume.tsx")],
  ["FloraCanvasApp.tsx", readRel("src/components/road/FloraCanvasApp.tsx")],
];
for (const [label, src] of nodeOnlyFiles) {
  assert.ok(!/<dialog\b/i.test(src), `${label} violates NO NEW WINDOW rule (<dialog>)`);
  assert.ok(!/\bcreatePortal\s*\(/.test(src), `${label} violates NO NEW WINDOW rule (createPortal)`);
  assert.ok(!/\bwindow\.open\s*\(/.test(src), `${label} violates NO NEW WINDOW rule (window.open)`);
}
console.log(`[PASS] Canvas-Node-Only law (NO NEW WINDOW) verified across all ${nodeOnlyFiles.length} canvas/road components`);

// 8. The craft hero capsule must not expose a keyboard shortcut label.
const craftSource = ts.createSourceFile("CraftPinPopoverStage.tsx", craftStage, ts.ScriptTarget.Latest);
const shortcutChrome = /\bcpps-kbd\b|⌘\s*K|\bcraftPin\.shortcutHint\b/i;
function findShortcutChrome(node, inJsx = false) {
  const jsxCopy = ts.isJsxText(node) || (inJsx && (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)));
  if (jsxCopy && shortcutChrome.test(node.text)) {
    return node;
  }
  const rendered = inJsx || ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node);
  return ts.forEachChild(node, (child) => findShortcutChrome(child, rendered));
}
const shortcut = findShortcutChrome(craftSource);
if (shortcut) {
  const { line } = craftSource.getLineAndCharacterOfPosition(shortcut.getStart(craftSource));
  assert.fail(`CraftPinPopoverStage.tsx:${line + 1} renders developer shortcut chrome`);
}
console.log("[PASS] CraftPinPopoverStage.tsx has no developer shortcut chrome in JSX");

// 9. Zero Pattern-Expert Artifacts Gate (Designer + Sample Maker Visual Design Gate only)
const patternExpertAudit = [
  ["FloraCanvasApp.tsx", readRel("src/components/road/FloraCanvasApp.tsx"), [/Pattern2dNodePanel/, /\bpattern_2d\b/]],
  ["roadState.ts", readRel("src/components/road/roadState.ts"), [/\bpattern_2d\b/, /\bspawnPattern2dNode\b/]],
  ["OptionPort.tsx", readRel("src/components/road/OptionPort.tsx"), [/\bpattern_2d\b/]],
  ["CraftPinPopoverStage.tsx", craftStage, [/Pattern2dNodePanel/, /data-pattern-2d-node/, /data-open-2d-node/, /CraftBookReferences/]],
  ["ParametricDialCard.tsx", readRel("src/components/elements/ParametricDialCard.tsx"), [/data-flat-pattern/, /parametricDial\.viewPattern/]],
  ["SloperFabric3DNode.tsx", readRel("src/components/elements/SloperFabric3DNode.tsx"), [/sf3d\.bookToggle/, /sf3d-book-notes/]],
  ["server/handoff.mjs", readRel("server/handoff.mjs"), [/打版规格图集/, /起版工单/, /纸样图谱/, /Pattern Work Order/, /Pattern atlas/]],
  ["api/export-handoff-pack.mjs", readRel("api/export-handoff-pack.mjs"), [/Uploaded DXF 2D Pattern/, /2D 裁片参考/]],
];
for (const [label, src, patterns] of patternExpertAudit) {
  for (const re of patterns) {
    assert.ok(!re.test(src), `${label} leaked removed pattern-expert artifact matching ${re}`);
  }
}
console.log(`[PASS] Zero pattern-expert artifacts verified across ${patternExpertAudit.length} canvas & handoff files`);

console.log("\nALL DESIGN SYSTEM VERIFICATION CHECKS PASSED.");
