import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { inflateRawSync } from "node:zlib";
import { call, clearLiveConfig, CONFIRMED_GARMENT, PASSING_GATES, PIXEL_PNG, PNG_URL } from "./fixtures.mjs";

clearLiveConfig();
const scratch = await mkdtemp(join(tmpdir(), "atelier-gate-intent-handoff-"));
process.env.ATELIER_GATE_DATA_DIR = scratch;
after(() => rm(scratch, { recursive: true, force: true }));

const { default: exportHandoff } = await import("../../../../api/export-handoff-pack.mjs");
const { sanitizeIntentDrawingSvg, verifyInlineEvidenceDataUrl } = await import("../../../../server/intent-handoff.mjs");

const CJK_RE = /[\u4e00-\u9fff]/;
const BANNED_ARTIFACTS_RE = /\b(?:SPU|ERP|WASM|kPa|SMV|Pattern Work Order|Pattern atlas|Costing)\b|打版规格图集|起版工单|纸样图谱|制版专家|核价|¥/;

function zipFiles(archive) {
  const files = new Map();
  let offset = 0;
  while (archive.readUInt32LE(offset) === 0x04034b50) {
    const method = archive.readUInt16LE(offset + 8);
    const length = archive.readUInt32LE(offset + 18);
    const nameEnd = offset + 30 + archive.readUInt16LE(offset + 26);
    const name = archive.toString("utf8", offset + 30, nameEnd);
    const start = nameEnd + archive.readUInt16LE(offset + 28);
    offset = start + length;
    const bytes = archive.subarray(start, offset);
    assert.ok(!files.has(name), `Duplicate ZIP entry: ${name}`);
    files.set(name, method === 8 ? inflateRawSync(bytes) : bytes);
  }
  assert.equal(archive.readUInt32LE(offset), 0x02014b50);
  return files;
}

function assertMinFontSize(html, label) {
  for (const match of html.matchAll(/font-size\s*:\s*([0-9]+(?:\.[0-9]+)?)px\b/gi)) {
    assert.ok(Number(match[1]) >= 13, `${label}: font-size ${match[1]}px is below 13px floor`);
  }
}

async function sampleDataUrl(relPath, mime) {
  const bytes = await readFile(join("public", relPath));
  return `data:${mime};base64,${bytes.toString("base64")}`;
}

function stubDesignIntentBuilder(garment, locale = "zh-CN") {
  const isEn = locale === "en";
  const input = garment.designIntent || {};
  const items = Array.isArray(input.items) ? input.items : [];
  const pending = items.filter((item) => item.status !== "confirmed").length;
  const ready = pending === 0 && items.length > 0;
  const locked = Boolean(input.locked) && ready;
  return {
    items: items.map((item) => ({
      ...item,
      source: item.source ?? (isEn ? "Designer input" : "设计师录入"),
    })),
    pending,
    ready,
    locked,
    profile: input.profile ?? { category: "shirt", sleeve: "regular" },
    history: Array.isArray(input.history) ? input.history : [],
  };
}

const jpegEvidence = await sampleDataUrl("/samples/01/front.jpg", "image/jpeg");
const webpEvidence = await sampleDataUrl("/samples/04/front.jpg", "image/webp");

const LOCKED_ITEMS_ZH = [
  {
    id: "chest",
    kind: "size",
    label: "胸围",
    reason: "主围度决定松量",
    action: "按 M 码平量确认",
    status: "confirmed",
    value: 92,
    unit: "cm",
    source: "设计师确认",
    note: "含 6 cm 活动松量",
    evidence: PNG_URL,
    zone: "chest",
    method: "腋下 2.5 cm 处平量整圈",
  },
  {
    id: "length",
    kind: "size",
    label: "衣长",
    reason: "确定盖胯比例",
    action: "以后中领窝为准",
    status: "confirmed",
    value: 58,
    unit: "cm",
    source: "设计师确认",
    evidence: jpegEvidence,
    zone: "length",
    method: "后中领窝点顺垂量至下摆止口",
  },
  {
    id: "back_closure",
    kind: "visual",
    label: "后背隐形拉链",
    reason: "无弹面料需开合穿脱",
    action: "后中装同色隐拉",
    status: "confirmed",
    value: "后中隐形拉链 45 cm",
    source: "背面实图核对",
    note: "拉链头隐蔽包边",
    evidence: webpEvidence,
    zone: "closure",
  },
];

const LOCKED_ITEMS_EN = [
  {
    id: "chest",
    kind: "size",
    label: "Chest",
    reason: "Controls main bodice ease",
    action: "Verify flat on base size M",
    status: "confirmed",
    value: 92,
    unit: "cm",
    source: "Designer confirmed",
    note: "Includes 6 cm ease",
    evidence: PNG_URL,
    zone: "chest",
    method: "Flat circumference 2.5 cm below armhole",
  },
  {
    id: "length",
    kind: "size",
    label: "Garment Length",
    reason: "Locks hip proportion",
    action: "Measure from CB neck point",
    status: "confirmed",
    value: 58,
    unit: "cm",
    source: "Designer confirmed",
    evidence: jpegEvidence,
    zone: "length",
    method: "Center-back neck point straight down to finished hem",
  },
  {
    id: "back_closure",
    kind: "visual",
    label: "Center-Back Invisible Zip",
    reason: "Required for non-stretch entry",
    action: "Concealed dyed-to-match zipper at CB",
    status: "confirmed",
    value: "45 cm invisible zipper",
    source: "Back photo check",
    note: "Clean top stop",
    evidence: webpEvidence,
    zone: "closure",
  },
];

test("legacy exports without designIntent stay backward-compatible and preserve existing ZIP layout", async () => {
  const res = await call(exportHandoff, {
    body: {
      garment: { ...CONFIRMED_GARMENT, humanApproved: true },
      evaluation: { gates: PASSING_GATES },
      locale: "en",
    },
  });
  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.equal(res.body.designIntent, undefined);
  const archive = zipFiles(await readFile(join(scratch, "atelier-handoffs", res.body.packId, "handoff.zip")));
  assert.deepEqual([...archive.keys()].sort(), [
    "WORKER_BRIEF.md",
    "gallery.html",
    "images/01_reference_front.jpg",
    "images/02_reference_back.jpg",
  ]);
  assert.doesNotMatch(archive.get("gallery.html").toString("utf8"), /designer\.html|sample-maker\.html/);
});

test("final handoff recomputes designIntent on the server and rejects unconfirmed, unlocked, or malformed intent", async () => {
  const base = {
    garment: { ...CONFIRMED_GARMENT, humanApproved: true },
    evaluation: { gates: PASSING_GATES },
    locale: "zh-CN",
  };
  const context = {
    designIntentBuilder: stubDesignIntentBuilder,
  };

  // Malformed non-object designIntent -> 400
  for (const invalid of ["bad", 123, []]) {
    const res = await call(exportHandoff, {
      body: { ...base, garment: { ...base.garment, designIntent: invalid } },
      context,
    });
    assert.equal(res.code, 400);
  }

  // Client claims locked=true while an item is still unconfirmed (suggested / deferred / missing / occluded / stale) -> 409
  for (const openStatus of ["missing", "occluded", "suggested", "deferred", "stale"]) {
    const res = await call(exportHandoff, {
      body: {
        ...base,
        garment: {
          ...base.garment,
          designIntent: {
            locked: true,
            ready: true,
            pending: 0,
            items: [
              LOCKED_ITEMS_ZH[0],
              { ...LOCKED_ITEMS_ZH[1], status: openStatus, value: undefined },
            ],
          },
        },
      },
      context,
    });
    assert.equal(res.code, 409, `Expected 409 for unconfirmed status "${openStatus}"`);
    assert.equal(res.body.designIntent.locked, false);
    assert.deepEqual(res.body.designIntent.unconfirmedIds, ["length"]);
  }

  // Even if builder itself wrongly reports locked=true while an item is deferred, server refuses to sign off!
  const lyingBuilder = (garment, locale) => ({
    ...stubDesignIntentBuilder(garment, locale),
    pending: 0,
    ready: true,
    locked: true,
  });
  const refusedDeferred = await call(exportHandoff, {
    body: {
      ...base,
      garment: {
        ...base.garment,
        designIntent: {
          locked: true,
          items: [LOCKED_ITEMS_ZH[0], { ...LOCKED_ITEMS_ZH[1], status: "deferred" }],
        },
      },
    },
    context: { designIntentBuilder: lyingBuilder },
  });
  assert.equal(refusedDeferred.code, 409);

  // All items confirmed, but intent not locked -> 409
  const unlocked = await call(exportHandoff, {
    body: {
      ...base,
      garment: {
        ...base.garment,
        designIntent: { locked: false, items: LOCKED_ITEMS_ZH },
      },
    },
    context,
  });
  assert.equal(unlocked.code, 409);
  assert.equal(unlocked.body.designIntent.ready, true);
  assert.equal(unlocked.body.designIntent.locked, false);

  // Locked intent cannot bypass the eight gates or human approval -> 409
  const missingGates = await call(exportHandoff, {
    body: {
      garment: {
        ...CONFIRMED_GARMENT,
        humanApproved: true,
        designIntent: { locked: true, items: LOCKED_ITEMS_ZH },
      },
      evaluation: { gates: { ...PASSING_GATES, fabric: 0.2 } },
      locale: "zh-CN",
    },
    context,
  });
  assert.equal(missingGates.code, 409);
});

test("draft pack preserves unknown/open items and exports real offline designer.html, sample-maker.html, design-intent.json, and gallery links", async () => {
  // Interleave visual and size items to verify SVG badge index === table index 1-to-1 with real shared/intent-drawing.mjs
  const draftItems = [
    {
      id: "hem_finish",
      kind: "visual",
      label: "下摆止口做法",
      reason: "正面图下摆塞入裤腰",
      action: "确认双针平拷或暗缝卷边",
      status: "missing",
      source: "待补齐",
      zone: "hem",
    },
    LOCKED_ITEMS_ZH[0],
    {
      id: "waist",
      kind: "size",
      label: "腰围",
      reason: "参考图腰部被手臂遮挡",
      action: "请设计师补充目标腰围",
      status: "occluded",
      source: "视觉缺口",
      zone: "waist",
      method: "最细腰节处平量整圈",
    },
    {
      id: "cuff",
      kind: "size",
      label: "袖口",
      reason: "仅作初估，尚未拍板",
      action: "试样后核准松紧度",
      status: "deferred",
      value: 21,
      unit: "cm",
      source: "系统建议",
      note: "待核罗纹回弹",
      zone: "cuff",
      method: "袖口止口放松状态平量整圈",
    },
  ];
  const history = [
    { id: "chest", status: "confirmed", value: 92, note: "设计师定稿胸围", at: "2026-12-31T08:00:00Z" },
    { id: "cuff", status: "deferred", value: 21, note: "待试样复核", at: "2026-12-31T08:15:00Z" },
  ];

  const res = await call(exportHandoff, {
    body: {
      mode: "draft",
      locale: "zh-CN",
      garment: {
        ...CONFIRMED_GARMENT,
        title: "垂坠缎面衬衫",
        garmentSpec: {
          schemaVersion: 2,
          fabric: {
            skuId: "FAB-01",
            availability: "in_stock",
            name: { "zh-CN": "真丝重磅素绉缎", en: "Heavy Silk Crepe Satin" },
            elasticityTier: "none",
            prototypeRoute: "woven_positive_ease",
            physics: { gsm: 165, warpStretchPct: 1, weftStretchPct: 2, bending: null },
          },
          localCrafts: [{ id: "french_seam", familyId: "closures_edges_linings", tier: "tier_b_2d", label: "法式来去缝" }],
        },
        designIntent: {
          locked: false,
          profile: { category: "shirt", sleeve: "regular" },
          items: draftItems,
          history,
        },
      },
    },
    context: {
      designIntentBuilder: stubDesignIntentBuilder,
    },
  });

  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.equal(res.body.mode, "draft");
  assert.equal(res.body.designIntent.pending, 3);
  assert.equal(res.body.designIntent.locked, false);
  assert.deepEqual(res.body.designIntent.files, ["designer.html", "sample-maker.html", "design-intent.json"]);

  const archive = zipFiles(await readFile(join(scratch, "atelier-handoffs", res.body.packId, "handoff.zip")));
  for (const required of [
    "gallery.html",
    "designer.html",
    "sample-maker.html",
    "design-intent.json",
    "WORKER_BRIEF.md",
    "images/01_reference_front.jpg",
    "images/02_reference_back.jpg",
  ]) {
    assert.ok(archive.has(required), `ZIP missing ${required}`);
  }

  const gallery = archive.get("gallery.html").toString("utf8");
  assert.match(gallery, /href="designer\.html"/);
  assert.match(gallery, /href="sample-maker\.html"/);
  assert.match(gallery, /设计师视图/);
  assert.match(gallery, /车版师视图/);

  const designer = archive.get("designer.html").toString("utf8");
  assert.match(designer, /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:;/);
  assert.doesNotMatch(designer, /<script\b/i);
  assert.match(designer, /href="gallery\.html"/);
  assert.match(designer, /href="sample-maker\.html"/);
  assert.match(designer, /腰围/);
  assert.match(designer, /被遮挡/);
  assert.match(designer, /暂缓待核/);
  assert.match(designer, /下摆止口做法/);
  assert.match(designer, /真丝重磅素绉缎/);
  assert.match(designer, /法式来去缝/);
  assert.match(designer, /设计师定稿胸围/);
  assert.match(designer, /data:image\/jpeg;base64,/);
  assert.match(designer, /data:image\/png;base64,/);
  assert.doesNotMatch(designer, BANNED_ARTIFACTS_RE);
  assertMinFontSize(designer, "designer.html");

  const sampleMaker = archive.get("sample-maker.html").toString("utf8");
  assert.match(sampleMaker, /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:;/);
  assert.doesNotMatch(sampleMaker, /<script\b/i);
  // Real shared/intent-drawing.mjs SVG renders data-intent-drawing="true" and exact 1..4 callout indices matching the rows
  assert.match(sampleMaker, /<svg\b[^>]*data-intent-drawing="true"[\s\S]*<\/svg>/);
  assert.match(sampleMaker, /data-intent-id="hem_finish"[^>]*data-intent-index="1"/);
  assert.match(sampleMaker, /data-intent-id="chest"[^>]*data-intent-index="2"/);
  assert.match(sampleMaker, /data-intent-id="waist"[^>]*data-intent-index="3"/);
  assert.match(sampleMaker, /data-intent-id="cuff"[^>]*data-intent-index="4"/);
  assert.match(sampleMaker, /id="measure-2"[^>]*data-item-id="chest"[^>]*data-intent-index="2"/);
  assert.match(sampleMaker, /id="measure-3"[^>]*data-item-id="waist"[^>]*data-intent-index="3"/);
  assert.match(sampleMaker, /id="measure-4"[^>]*data-item-id="cuff"[^>]*data-intent-index="4"/);
  assert.match(sampleMaker, /id="item-hem_finish"[^>]*data-intent-index="1"/);
  assert.match(sampleMaker, /腋下 2\.5 cm 处平量整圈/);
  assert.match(sampleMaker, /最细腰节处平量整圈/);
  assert.match(sampleMaker, /袖口止口放松状态平量整圈/);
  assert.match(sampleMaker, /待核/);
  assert.match(sampleMaker, /真丝重磅素绉缎/);
  assert.match(sampleMaker, /法式来去缝/);
  assert.match(sampleMaker, /待试样复核/);
  assert.doesNotMatch(sampleMaker, BANNED_ARTIFACTS_RE);
  assertMinFontSize(sampleMaker, "sample-maker.html");

  const intentJson = JSON.parse(archive.get("design-intent.json").toString("utf8"));
  assert.equal(intentJson.mode, "draft");
  assert.equal(intentJson.summary.pending, 3);
  assert.equal(intentJson.summary.canIssueFinal, false);
  assert.deepEqual(
    intentJson.items.map((i) => [i.index, i.id, i.status]),
    [
      [1, "hem_finish", "missing"],
      [2, "chest", "confirmed"],
      [3, "waist", "occluded"],
      [4, "cuff", "deferred"],
    ],
  );
  assert.equal(intentJson.history.length, 2);
  const frontBytes = archive.get("images/01_reference_front.jpg");
  const frontRef = intentJson.references.find((r) => r.path === "images/01_reference_front.jpg");
  assert.equal(frontRef.sha256, createHash("sha256").update(frontBytes).digest("hex"));
});

test("final English pack with locked intent and deliveryLedger preserves 1-to-1 images, stays CJK-free, and traces all evidence", async () => {
  const sources = { front: ["photo"], back: ["views"] };
  const graphLineage = {
    sinkIds: ["send"],
    nodes: [
      { id: "photo", kind: "photo", hasInputImage: true },
      { id: "views", kind: "views", hasInputImage: false },
      { id: "send", kind: "send", hasInputImage: false },
    ],
    edges: [
      { from: "photo", to: "views" },
      { from: "photo", to: "send" },
      { from: "views", to: "send" },
    ],
  };
  const deliveryLedger = [
    { slotId: "front", sourceNodeIds: sources.front, wired: true },
    { slotId: "back", sourceNodeIds: sources.back, wired: true },
    { slotId: "fabric", sourceNodeIds: [], wired: false },
    { slotId: "tryon", sourceNodeIds: [], wired: false },
    { slotId: "detail", sourceNodeIds: [], wired: false },
  ];

  const res = await call(exportHandoff, {
    body: {
      mode: "final",
      locale: "en",
      garment: {
        ...CONFIRMED_GARMENT,
        title: "Structured Poplin Shirt",
        humanApproved: true,
        designIntent: {
          locked: true,
          profile: { category: "shirt", sleeve: "regular" },
          items: LOCKED_ITEMS_EN,
          history: [
            { id: "chest", status: "confirmed", value: 92, note: "Locked on base M", at: "2026-12-31T09:00:00Z" },
            { id: "intent", status: "locked", note: "Designer signed off", at: "2026-12-31T09:05:00Z" },
          ],
        },
      },
      evaluation: { gates: PASSING_GATES },
      graphLineage,
      deliveryLedger,
    },
    context: {
      designIntentBuilder: stubDesignIntentBuilder,
    },
  });

  assert.equal(res.code, 200, JSON.stringify(res.body));
  assert.equal(res.body.mode, "final");
  assert.equal(res.body.designIntent.locked, true);
  assert.equal(res.body.designIntent.pending, 0);

  const archive = zipFiles(await readFile(join(scratch, "atelier-handoffs", res.body.packId, "handoff.zip")));
  assert.deepEqual(
    [...archive.keys()].filter((k) => k.startsWith("images/")).sort(),
    ["images/01_reference_front.jpg", "images/02_reference_back.jpg"],
  );
  assert.ok(archive.has("manifest.json"));
  assert.ok(archive.has("designer.html"));
  assert.ok(archive.has("sample-maker.html"));
  assert.ok(archive.has("design-intent.json"));

  for (const name of ["gallery.html", "designer.html", "sample-maker.html", "WORKER_BRIEF.md"]) {
    const text = archive.get(name).toString("utf8");
    assert.doesNotMatch(text, CJK_RE, `EN ${name} must not leak CJK characters`);
    assert.doesNotMatch(text, BANNED_ARTIFACTS_RE, `EN ${name} leaked banned terms`);
  }

  const sampleMaker = archive.get("sample-maker.html").toString("utf8");
  assert.match(sampleMaker, /Locked for Sampling/);
  assert.match(sampleMaker, /Flat circumference 2\.5 cm below armhole/);
  assert.match(sampleMaker, /data:image\/png;base64,/);
  assert.match(sampleMaker, /data:image\/jpeg;base64,/);
  assert.match(sampleMaker, /data:image\/webp;base64,/);
  assert.match(sampleMaker, /Designer signed off/);
});

test("evidence validation allows only verified inline PNG/JPEG/WebP, never fetches URLs, and escapes XSS/hostile SVG", async () => {
  // Valid inline PNG, JPEG, WebP pass
  assert.equal((await verifyInlineEvidenceDataUrl(PNG_URL)).mime, "image/png");
  assert.equal((await verifyInlineEvidenceDataUrl(jpegEvidence)).mime, "image/jpeg");
  assert.equal((await verifyInlineEvidenceDataUrl(webpEvidence)).mime, "image/webp");

  // Untrusted URLs, SVGs, spoofed MIMEs, local paths, corrupt base64 all rejected without any fetch
  for (const rejected of [
    "https://evil.example/steal.png",
    "http://127.0.0.1:8080/internal.png",
    "/samples/01/front.jpg",
    "javascript:alert(1)",
    "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString("base64"),
    "data:image/jpeg;base64," + PIXEL_PNG,
    "data:image/png;base64," + Buffer.from("not-a-png").toString("base64"),
  ]) {
    assert.equal(await verifyInlineEvidenceDataUrl(rejected), null, `Must reject: ${rejected.slice(0, 48)}`);
  }

  // Hostile SVGs are stripped by sanitizeIntentDrawingSvg
  assert.equal(sanitizeIntentDrawingSvg('<svg><script>alert(1)</script></svg>'), "");
  assert.equal(sanitizeIntentDrawingSvg('<svg onload="alert(1)"><circle r="5"/></svg>'), "");
  assert.equal(sanitizeIntentDrawingSvg('<svg><image href="https://evil.example/p.png"/></svg>'), "");
  assert.equal(sanitizeIntentDrawingSvg('<svg><foreignObject><div>x</div></foreignObject></svg>'), "");
  assert.match(sanitizeIntentDrawingSvg('<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="2"/></svg>'), /^<svg\b/);

  // End-to-end draft export strips untrusted evidence URLs and escapes HTML payloads
  const res = await call(exportHandoff, {
    body: {
      mode: "draft",
      locale: "en",
      garment: {
        ...CONFIRMED_GARMENT,
        title: '<script>alert("xss")</script>Silk & Linen',
        designIntent: {
          locked: false,
          items: [
            {
              id: "chest",
              kind: "size",
              label: 'Chest "A" <img onerror=alert(1)>',
              reason: "<b>Needs check</b>",
              action: "Verify <script>",
              status: "suggested",
              value: 94,
              unit: "cm",
              source: "<script>evil</script>Studio",
              note: '"quoted" & <escaped>',
              evidence: "https://untrusted.invalid/remote.png",
              zone: "chest",
              method: "Flat <across> chest",
            },
          ],
          history: [
            { id: "chest", status: "suggested", value: 94, note: "<script>bad</script>", at: "2026-12-31T10:00:00Z" },
          ],
        },
      },
    },
    context: {
      designIntentBuilder: stubDesignIntentBuilder,
      intentDrawingRenderer: () => '<svg><script>alert(9)</script></svg>',
    },
  });

  assert.equal(res.code, 200, JSON.stringify(res.body));
  const archive = zipFiles(await readFile(join(scratch, "atelier-handoffs", res.body.packId, "handoff.zip")));
  const intentJson = JSON.parse(archive.get("design-intent.json").toString("utf8"));
  assert.equal(intentJson.items[0].evidence, undefined);

  for (const name of ["designer.html", "sample-maker.html"]) {
    const html = archive.get(name).toString("utf8");
    assert.doesNotMatch(html, /https:\/\/untrusted\.invalid/);
    assert.doesNotMatch(html, /<script\b/i);
    assert.match(html, /&lt;script&gt;alert\(&quot;xss&quot;\)&lt;\/script&gt;Silk &amp; Linen/);
  }
});

test("live integration with shared rules and SVG", async () => {
  const res = await call(exportHandoff, {
    body: {
      mode: "draft",
      locale: "zh-CN",
      garment: {
        ...CONFIRMED_GARMENT,
        designIntent: {},
      },
    },
  });
  assert.equal(res.code, 200, JSON.stringify(res.body));
  const archive = zipFiles(await readFile(join(scratch, "atelier-handoffs", res.body.packId, "handoff.zip")));
  assert.ok(archive.has("designer.html"));
  assert.ok(archive.has("sample-maker.html"));
  assert.ok(archive.has("design-intent.json"));
  const sampleMaker = archive.get("sample-maker.html").toString("utf8");
  assert.match(sampleMaker, /<svg\b[^>]*>[\s\S]*<\/svg>/);
  assert.doesNotMatch(sampleMaker, /<script\b/i);
});

test("real revisions, live pages and persistent archive carry the same evidence and cannot sign changed inputs",async()=>{
  const {applyDesignIntent,buildDesignIntent}=await import("../../../../shared/design-intent.mjs");
  const {default:readPage,readRolePage}=await import("../../../../api/handoff-asset.mjs");
  const base={...CONFIRMED_GARMENT,humanApproved:true};
  const decisions=Object.fromEntries(buildDesignIntent(base).items.map(i=>[i.id,{
    status:"confirmed",source:"designer",value:i.kind==="size"?75:"Studio selection",
    ...(i.id==="detail" ? {evidence:PNG_URL} : {}),
  }]));
  const garment=applyDesignIntent(base,{profile:buildDesignIntent(base).profile,decisions,lock:true});
  const body={garment,mode:"final",evaluation:{gates:PASSING_GATES}};
  const res=await call(exportHandoff,{body});
  assert.equal(res.code,200);
  const {packId}=res.body;
  const zip=await readFile(join(scratch,"atelier-handoffs",packId,"handoff.zip"));
  const entries=zipFiles(zip);
  const saved=JSON.parse(entries.get("design-intent.json"));
  assert.equal(saved.summary.locked,true);
  assert.equal(saved.items.find(i=>i.id==="detail").evidence,PNG_URL);
  assert.ok(saved.items.find(i=>i.id==="front").evidence.startsWith("data:image"));
  assert.equal(saved.history.length,garment.designIntent.history.length);
  for (const asset of ["designer.html","sample-maker.html"]) {
    const page=await call(readPage,{method:"GET",query:{packId,asset}});
    assert.equal(page.code,200);
    assert.deepEqual(page.body,entries.get(asset));
    assert.deepEqual(readRolePage(zip,asset),entries.get(asset));
  }
  assert.equal(readRolePage(zip,"WORKER_BRIEF.md"),null);
  assert.equal((await call(readPage,{method:"GET",query:{packId,asset:"gallery.html"}})).code,200);
  for (const override of [{frontImageDataUrl:PNG_URL},{backImageDataUrl:PNG_URL}]) {
    const rejected=await call(exportHandoff,{body:{...body,...override}});
    assert.equal(rejected.code,409);
  }
  const draft=await call(exportHandoff,{body:{...body,mode:"draft"}});
  const draftZip=zipFiles(await readFile(join(scratch,"atelier-handoffs",draft.body.packId,"handoff.zip")));
  const draftReport=JSON.parse(draftZip.get("design-intent.json"));
  assert.equal(draftReport.summary.canIssueFinal,false);
  assert.equal(draftReport.garment.humanApproved,false);
  assert.doesNotMatch(draftZip.get("WORKER_BRIEF.md").toString(),/直接用于|已锁版|已签核/);
});
