import assert from "node:assert/strict";
import { test } from "node:test";
import { intentDrawing } from "../../../../shared/intent-drawing.mjs";

const CATEGORIES = ["dress", "top", "shirt", "skirt", "pants", "outerwear", "jumpsuit"];
const SLEEVES = ["none", "regular", "puff", "flare"];
const STATUSES = ["confirmed", "missing", "suggested", "occluded", "stale", "deferred"];

const ALL_SIZE_IDS = [
  "length", "chest", "waist", "hip", "shoulder", "neckDepth", "neckWidth",
  "sleeveLength", "bicep", "cuff", "puffHeight", "hem", "backDepth",
  "rise", "inseam", "thigh", "knee", "armhole", "waistHeight", "slitLength",
];

const ALL_VISUAL_IDS = [
  "front", "back", "side", "silhouette", "neckline", "sleeveShape", "waistShape",
  "hemMotion", "fabric", "drape", "closure", "lining", "finish", "detail", "color",
];

const ZONES = ["shoulder", "neck", "chest", "waist", "sleeve", "cuff", "hip", "hem", "back", "front", "leg"];

function extractBadges(svg) {
  const badges = [];
  const re = /data-badge-x="([^"]+)" data-badge-y="([^"]+)" data-badge-r="([^"]+)"/g;
  let m;
  while ((m = re.exec(svg)) !== null) {
    badges.push({ x: Number(m[1]), y: Number(m[2]), r: Number(m[3]) });
  }
  return badges;
}

function parseViewBox(svg) {
  const m = svg.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
  assert.ok(m, "SVG must expose a numeric viewBox");
  return { width: Number(m[1]), height: Number(m[2]) };
}

function assertCleanSvg(svg) {
  assert.ok(svg.startsWith("<svg ") && svg.endsWith("</svg>"), "Output must be a single root SVG");
  assert.ok(!/NaN|undefined|Infinity/.test(svg), "SVG must never contain NaN, undefined, or Infinity");
  assert.ok(!/<script\b/i.test(svg), "SVG must not contain script tags");
  assert.ok(!/<foreignObject\b/i.test(svg), "SVG must not contain foreignObject");
  assert.ok(!/https?:\/\/(?!www\.w3\.org\/2000\/svg)/i.test(svg), "SVG must not reference external URLs");
  assert.ok(svg.includes('width="100%"'), "SVG must be responsive (width=100%)");
  assert.ok(svg.includes('preserveAspectRatio="xMidYMid meet"'), "SVG must preserve aspect ratio");

  // Parse all opening/self-closing tags and verify zero inline event handler attributes (on*=)
  // and strict XML tag balance.
  const stack = [];
  const tagRe = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[a-zA-Z_:][\w:.-]*="[^"]*")*)\s*(\/?)>/g;
  let m;
  let covered = "";
  let lastIndex = 0;
  while ((m = tagRe.exec(svg)) !== null) {
    const textChunk = svg.slice(lastIndex, m.index);
    assert.ok(!/[<>]/.test(textChunk), `Unescaped angle bracket in text node: ${textChunk}`);
    lastIndex = tagRe.lastIndex;
    covered += textChunk + m[0];
    const [, closing, name, attrs, selfClosing] = m;
    if (!closing) {
      const attrRe = /\s+([a-zA-Z_:][\w:.-]*)="([^"]*)"/g;
      let am;
      while ((am = attrRe.exec(attrs)) !== null) {
        assert.ok(!/^on[a-z]+$/i.test(am[1]), `Disallowed inline event handler attribute: ${am[1]}`);
      }
      if (!selfClosing) stack.push(name);
    } else {
      assert.equal(stack.pop(), name, `Mismatched closing tag </${name}>`);
    }
  }
  assert.equal(covered.length, svg.length, "SVG contains unparsed or malformed markup");
  assert.equal(stack.length, 0, `Unclosed SVG tags: ${stack.join(", ")}`);
}

function assertBadgesNonOverlappingAndInBounds(svg, label) {
  const { width, height } = parseViewBox(svg);
  const badges = extractBadges(svg);
  for (let i = 0; i < badges.length; i++) {
    const a = badges[i];
    assert.ok(
      a.x - a.r >= 0 && a.x + a.r <= width && a.y - a.r >= 0 && a.y + a.r <= height,
      `${label}: badge #${i + 1} (${a.x},${a.y},r=${a.r}) out of bounds (${width}x${height})`,
    );
    for (let j = i + 1; j < badges.length; j++) {
      const b = badges[j];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      assert.ok(
        dist >= a.r + b.r,
        `${label}: badges ${i + 1} and ${j + 1} overlap (dist=${dist.toFixed(2)} < ${(a.r + b.r).toFixed(2)})`,
      );
    }
  }
  return badges;
}

test("all 7 categories and 4 sleeves render distinct, clean, borderless SVGs", () => {
  const categoryBodies = new Map();
  for (const category of CATEGORIES) {
    const sleeveOutputs = new Set();
    for (const sleeve of SLEEVES) {
      const svg = intentDrawing({ profile: { category, sleeve }, items: [] });
      assertCleanSvg(svg);
      assert.ok(!/<rect x="0" y="0" width="300"/.test(svg), "SVG must be borderless with no outer frame rect");
      sleeveOutputs.add(svg);
      if (sleeve === "regular") {
        const bodyMatch = svg.match(/data-layer="garment">(.*?)<\/g>/);
        assert.ok(bodyMatch, `Missing garment layer for ${category}`);
        categoryBodies.set(category, bodyMatch[1]);
      }
    }
    // Upper-body categories must visually change across all 4 sleeve types
    if (category !== "skirt" && category !== "pants") {
      assert.equal(sleeveOutputs.size, 4, `${category} must produce 4 distinct sleeve silhouettes`);
    }
  }
  assert.equal(new Set(categoryBodies.values()).size, 7, "All 7 categories must have distinct silhouettes");
});

test("all 20 size IDs highlight measurement arrows and global 1-based numbers when active", () => {
  const items = ALL_SIZE_IDS.map((id, i) => ({
    id,
    kind: "size",
    zone: ZONES[i % ZONES.length],
    label: id,
    status: STATUSES[i % STATUSES.length],
    value: i === 0 ? 0 : 40 + i,
    unit: "cm",
  }));
  const report = { profile: { category: "jumpsuit", sleeve: "puff" }, items };

  for (let i = 0; i < ALL_SIZE_IDS.length; i++) {
    const id = ALL_SIZE_IDS[i];
    const svg = intentDrawing(report, id, "zh-CN");
    assertCleanSvg(svg);
    assert.ok(svg.includes(`data-intent-highlight="${id}"`), `Missing active highlight for size ${id}`);
    assert.ok(
      svg.includes(`data-intent-id="${id}" data-intent-kind="size" data-intent-index="${i + 1}"`),
      `Expected global 1-based index ${i + 1} for ${id}`,
    );
    assert.ok(svg.includes('data-intent-active="true"'), `Expected active badge for ${id}`);
    if (i === 0) {
      assert.ok(svg.includes("0 cm"), "Numeric value 0 must be displayed, not dropped as falsy");
    }
  }
});

test("all 15 visual IDs highlight visual regions with global 1-based numbers when active", () => {
  const items = [
    { id: "chest", kind: "size", zone: "chest", label: "胸围", status: "confirmed", value: 92, unit: "cm" },
    ...ALL_VISUAL_IDS.map((id, i) => ({
      id,
      kind: "visual",
      zone: ZONES[i % ZONES.length],
      label: id,
      status: STATUSES[i % STATUSES.length],
    })),
  ];
  const report = { profile: { category: "dress", sleeve: "flare" }, items };

  for (let i = 0; i < ALL_VISUAL_IDS.length; i++) {
    const id = ALL_VISUAL_IDS[i];
    const expectedIndex = i + 2; // shifted by leading 'chest' item
    const svg = intentDrawing(report, id, "zh-CN");
    assertCleanSvg(svg);
    assert.ok(svg.includes(`data-intent-highlight="${id}"`), `Missing active visual highlight for ${id}`);
    assert.ok(
      svg.includes(`data-intent-id="${id}" data-intent-kind="visual" data-intent-index="${expectedIndex}"`),
      `Expected global 1-based index ${expectedIndex} for visual ${id}`,
    );
    assert.ok(svg.includes('data-layer="visual"'), `Expected visual highlight layer for ${id}`);
  }
});

test("interleaved size and visual items preserve global 1-based report.items ordering", () => {
  const report = {
    profile: { category: "shirt", sleeve: "regular" },
    items: [
      { id: "neckline", kind: "visual", zone: "neck", label: "领型", status: "missing" },
      { id: "shoulder", kind: "size", zone: "shoulder", label: "肩宽", status: "confirmed", value: 39, unit: "cm" },
      { id: "closure", kind: "visual", zone: "front", label: "门襟", status: "suggested" },
      { id: "sleeveLength", kind: "size", zone: "sleeve", label: "袖长", status: "occluded" },
    ],
  };
  const svg = intentDrawing(report, "", "zh-CN");
  assertCleanSvg(svg);
  assert.ok(svg.includes('data-intent-id="neckline" data-intent-kind="visual" data-intent-index="1"'));
  assert.ok(svg.includes('data-intent-id="shoulder" data-intent-kind="size" data-intent-index="2"'));
  assert.ok(svg.includes('data-intent-id="closure" data-intent-kind="visual" data-intent-index="3"'));
  assert.ok(svg.includes('data-intent-id="sleeveLength" data-intent-kind="size" data-intent-index="4"'));
});

test("overview mode staggers all badges with zero overlap across every category even under 35-item density", () => {
  const allItems = [
    ...ALL_SIZE_IDS.map((id, i) => ({
      id,
      kind: "size",
      zone: ZONES[i % ZONES.length],
      label: id,
      status: STATUSES[i % STATUSES.length],
    })),
    ...ALL_VISUAL_IDS.map((id, i) => ({
      id,
      kind: "visual",
      zone: ZONES[i % ZONES.length],
      label: id,
      status: STATUSES[i % STATUSES.length],
    })),
  ];

  for (const category of CATEGORIES) {
    const sleeve = category === "skirt" || category === "pants" ? "none" : "flare";
    const svg = intentDrawing({ profile: { category, sleeve }, items: allItems }, "", "zh-CN");
    assertCleanSvg(svg);
    const badges = assertBadgesNonOverlappingAndInBounds(svg, `${category}-35items`);
    assert.equal(badges.length, 35, `${category} should render all 35 badges in overview`);
    for (const sizeId of ALL_SIZE_IDS) {
      assert.ok(svg.includes(`data-intent-measure="${sizeId}"`), `${category} missing overview measure ${sizeId}`);
    }
  }
});

test("strictly escapes untrusted report inputs and resists XSS injection", () => {
  const maliciousId = 'chest" onclick="alert(1)" data-x="<script>';
  const report = {
    profile: { category: "top", sleeve: "regular" },
    items: [
      {
        id: maliciousId,
        kind: "size",
        zone: 'chest"><img src=x onerror=alert(1)>',
        label: '<script>alert("xss")</script> & "label" \'ok\'',
        status: "missing",
        value: '<b>90</b>',
        unit: '"cm"&<>',
      },
    ],
  };

  const svg = intentDrawing(report, maliciousId, 'zh-CN"><script>x()</script>');
  assertCleanSvg(svg);
  assert.ok(!svg.includes("<script>"), "Raw <script> tag must never appear in output");
  assert.ok(!svg.includes("<img "), "Raw <img> tag must never appear in output");
  assert.ok(!svg.includes('onclick="alert(1)"'), "Unescaped onclick attribute must never appear in output");
  assert.ok(svg.includes("&lt;script&gt;"), "Label markup must be XML-escaped");
  assert.ok(svg.includes("&quot; onclick=&quot;alert(1)&quot;"), "Attribute quotes in id must be XML-escaped");
});

test("handles null, malformed, unknown IDs, determinism, and zh-CN/en locales safely", () => {
  const emptySvg = intentDrawing(null);
  assertCleanSvg(emptySvg);

  const report = {
    profile: { category: "outerwear", sleeve: "regular" },
    items: [
      { id: "customGap", kind: "size", zone: "shoulder", label: "", status: "deferred" },
      { id: "chest", kind: "size", zone: "chest", label: "", status: "missing" },
    ],
  };

  const zhA = intentDrawing(report, "chest", "zh-CN");
  const zhB = intentDrawing(report, "chest", "zh-CN");
  assert.equal(zhA, zhB, "intentDrawing must be pure and deterministic");
  assert.ok(zhA.includes("外套尺寸量法与视觉部位示意图"), "zh-CN aria-label expected");
  assert.ok(zhA.includes("2 胸围 · 待补全"), "zh-CN active caption expected");

  const en = intentDrawing(report, "chest", "en-US");
  assertCleanSvg(en);
  assert.ok(en.includes("Outerwear measurement and visual zone schematic"), "en aria-label expected");
  assert.ok(en.includes("2 Chest · Missing"), "en active caption expected");
});

test("rectangular callout corners stay separate on every real profile", async()=>{
  const {buildDesignIntent}=await import("../../../../shared/design-intent.mjs");
  for (const category of ["dress","top","shirt","pants","skirt","jumpsuit","outerwear"]) {
    for(const sleeve of (["pants","skirt"].includes(category)?["none"]:["none","regular","puff","flare"])) {
      const report=buildDesignIntent({designIntent:{profile:{category,sleeve}}});
      for(const selected of ["","back","color","fabric"]) {
        const svg=intentDrawing(report,selected);
        const rects=Array.from(svg.matchAll(/<rect [^>]*data-badge-x="([\d.]+)" data-badge-y="([\d.]+)" data-badge-r="([\d.]+)"/g),m=>m.slice(1).map(Number));
        assert.equal(rects.length,report.items.filter(i=>i.kind==="visual").length);
        for(const [i,[x,y,r]] of rects.entries()) {
          for(const [u,v,s] of rects.slice(0,i)) assert.ok(Math.abs(x-u)>=(r+s)*.96 || Math.abs(y-v)>=(r+s)*.96);
        }
      }
    }
  }
});
