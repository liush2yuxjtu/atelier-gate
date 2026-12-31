import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { CONFIRMED_GARMENT } from "./fixtures.mjs";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const CLI = join(ROOT, "bin", "atelier-gate.mjs");
const FRONT_SAMPLE = join(ROOT, "public/samples/01/front.jpg");
const BACK_SAMPLE = join(ROOT, "public/samples/01/back.jpg");
const exec = promisify(execFile);

const READY_GARMENT = {
  ...CONFIRMED_GARMENT,
  closure: "invisible_zip",
  sleeveCut: "bell_flare",
  garmentSpec: {
    schemaVersion: 2,
    fabric: {
      skuId: "verification-swatch", availability: "in_stock", elasticityTier: "slight",
      prototypeRoute: "knit_negative_ease",
      physics: { gsm: 170, warpStretchPct: 10, weftStretchPct: 12, bending: null },
    },
    topology: {
      collar: "bound_collar", sleeve: "set_in", dart: "no_dart",
      splicing: "single_fabric", edgeFinish: "single_fold",
    },
    feel: {
      volumeTier: "fitted", fullnessRatio: 1, flareExpansionCm: 0,
      cuffElasticTier: "loose", cuffContractionRatio: 1,
      interlining: { collarFuse: false, placketFuse: false, cuffFuse: false },
    },
    measurements: {
      locked: true, category: "tshirt", baseSize: "M", source: "pattern_master_verified",
      pom: { chest: 97, waist: 75, hip: 94, shoulder: 40, armhole: 45, neckCirc: 41, cuff: 29, length: 62 },
    },
  },
};

const SIZE_DEFAULTS = {
  chest: 97,
  bust: 92,
  waist: 75,
  hip: 94,
  shoulder: 40,
  armhole: 45,
  neckCirc: 41,
  neck: 41,
  cuff: 24,
  length: 62,
  sleeveLength: 58,
  sleeve_length: 58,
  bicep: 32,
  hem: 108,
  inseam: 74,
  rise: 28,
};

let scratch;
let env;

before(async () => {
  scratch = await mkdtemp(join(tmpdir(), "atelier-gate-intent-cli-"));
  env = { ...process.env, ATELIER_GATE_ISOLATED: "1", ATELIER_GATE_DATA_DIR: scratch };
  delete env.VERCEL;
});

after(async () => {
  if (scratch) await rm(scratch, { recursive: true, force: true });
});

async function cli(args, exitCode, extraEnv = {}) {
  const result = await exec(process.execPath, [CLI, ...args, "--json"], {
    cwd: scratch, env: { ...env, ...extraEnv }, timeout: 70_000, maxBuffer: 5 * 1024 * 1024,
  }).catch((error) => {
    if (typeof error.code !== "number") throw error;
    return error;
  });
  const code = result.code ?? 0;
  if (exitCode !== undefined) assert.equal(code, exitCode, result.stdout || result.stderr);
  assert.equal(result.stderr, "");
  return { code, data: JSON.parse(result.stdout) };
}

async function writeJson(name, value) {
  await writeFile(join(scratch, name), JSON.stringify(value, null, 2));
  return name;
}

function explicitConfirmDecisions(items) {
  const decisions = {};
  for (const item of items) {
    if (item.status === "confirmed") continue;
    if (item.kind === "size") {
      const value = typeof item.value === "number" ? item.value : (SIZE_DEFAULTS[item.id] ?? 72);
      decisions[item.id] = {
        status: "confirmed",
        value,
        source: "designer",
        note: `Designer confirmed ${item.id}`,
      };
    } else {
      decisions[item.id] = {
        status: "confirmed",
        value: typeof item.value === "string" && item.value ? item.value : "verified_reference",
        ...(item.id === "front" || item.id === "back" ? {} : { evidence: "/samples/01/back.jpg" }),
        source: "designer",
        note: `Designer confirmed ${item.id}`,
      };
    }
  }
  return decisions;
}

function findItem(intent, id) {
  return intent.items.find((item) => item.id === id);
}

test("intent reads direct and wrapped specs without modifying them and reuses --front/--back", async () => {
  const bareGarment = {
    id: "intent-direct",
    title: "Sleeveless Midi Dress",
    scopeTarget: "dress_only",
    frontImage: "/samples/01/front.jpg",
  };
  const directSpec = await writeJson("direct.json", bareGarment);
  const directBefore = await readFile(join(scratch, directSpec), "utf8");

  const { data: directIntent } = await cli(["intent", directSpec], 0);
  assert.equal(directIntent.ok, true);
  assert.ok(Array.isArray(directIntent.items));
  assert.equal(typeof directIntent.pending, "number");
  assert.equal(typeof directIntent.ready, "boolean");
  assert.equal(directIntent.locked, false);
  assert.ok(directIntent.profile && typeof directIntent.profile.category === "string");
  assert.ok(findItem(directIntent, "waist"), "intent items should include waist");
  assert.ok(findItem(directIntent, "back"), "intent items should include back");
  assert.notEqual(findItem(directIntent, "back").status, "confirmed");
  assert.equal(await readFile(join(scratch, directSpec), "utf8"), directBefore);

  const wrappedGarment = structuredClone(READY_GARMENT);
  delete wrappedGarment.frontImage;
  delete wrappedGarment.backImage;
  const wrappedSpec = await writeJson("wrapped.json", { garment: wrappedGarment, locale: "en" });
  const wrappedBefore = await readFile(join(scratch, wrappedSpec), "utf8");

  const { data: missingViews } = await cli(["intent", wrappedSpec], 0);
  const { data: withViews } = await cli(["intent", wrappedSpec, "--front", FRONT_SAMPLE, "--back", BACK_SAMPLE], 0);
  const { data: duplicateViews } = await cli(["intent", wrappedSpec, "--front", FRONT_SAMPLE, "--back", FRONT_SAMPLE], 0);

  assert.equal(withViews.ok, true);
  assert.ok(findItem(missingViews, "back"));
  assert.ok(findItem(withViews, "back"));
  assert.notEqual(findItem(duplicateViews, "back").status, "confirmed");
  assert.equal(await readFile(join(scratch, wrappedSpec), "utf8"), wrappedBefore);
});

test("inspect outputs intent alongside eight-gate evaluation for wrapped and direct specs", async () => {
  const garment = structuredClone(READY_GARMENT);
  delete garment.frontImage;
  delete garment.backImage;
  const spec = await writeJson("inspect-intent.json", { garment, locale: "zh-CN" });

  const { data } = await cli(["inspect", spec, "--front", FRONT_SAMPLE, "--back", BACK_SAMPLE], 0);
  assert.equal(Object.keys(data.gates).length, 8);
  assert.ok(data.intent);
  assert.ok(Array.isArray(data.intent.items));
  assert.equal(typeof data.intent.pending, "number");
  assert.equal(typeof data.intent.ready, "boolean");
  assert.equal(typeof data.intent.locked, "boolean");
  assert.ok(data.intent.profile && typeof data.intent.profile.category === "string");
});

test("intent-apply supports profile, confirm, defer, reopen, lock, and unlock on direct and wrapped specs", async () => {
  const garment = structuredClone(READY_GARMENT);
  delete garment.garmentSpec.measurements.pom.waist;
  const input = await writeJson("workflow-wrapped.json", { garment, locale: "zh-CN" });
  const original = await readFile(join(scratch, input), "utf8");

  const profilePatch = await writeJson("patch-profile.json", {
    profile: { category: "dress", sleeve: "puff" },
  });
  const { data: profiled } = await cli([
    "intent-apply", input, "--decisions", profilePatch, "--out", "step1-profile.json",
  ], 0);
  assert.equal(profiled.ok, true);
  assert.equal(await readFile(join(scratch, input), "utf8"), original);
  assert.equal(profiled.intent.profile.category, "dress");
  assert.equal(profiled.intent.profile.sleeve, "puff");
  const step1Doc = JSON.parse(await readFile(profiled.outPath, "utf8"));
  assert.equal(step1Doc.locale, "zh-CN");
  assert.ok(step1Doc.garment.designIntent);

  const confirmWaist = await writeJson("patch-confirm-waist.json", {
    decisions: {
      waist: { status: "confirmed", value: 74, source: "designer", note: "Tech pack waist" },
    },
  });
  const { data: confirmed } = await cli([
    "intent-apply", "step1-profile.json", "--decisions", confirmWaist, "--out", "step2-confirm.json",
  ], 0);
  assert.equal(findItem(confirmed.intent, "waist").status, "confirmed");
  assert.equal(findItem(confirmed.intent, "waist").value, 74);

  const reopenWaist = await writeJson("patch-reopen-waist.json", {
    decisions: {
      waist: { status: "reopen", note: "Re-measure after silhouette change" },
    },
  });
  const { data: reopened } = await cli([
    "intent-apply", "step2-confirm.json", "--decisions", reopenWaist, "--out", "step3-reopen.json",
  ], 0);
  assert.notEqual(findItem(reopened.intent, "waist").status, "confirmed");

  const deferWaist = await writeJson("patch-defer-waist.json", {
    decisions: {
      waist: { status: "deferred", note: "Verify on first muslin toile" },
    },
  });
  const { data: deferred } = await cli([
    "intent-apply", "step3-reopen.json", "--decisions", deferWaist, "--out", "step4-defer.json",
  ], 0);
  assert.equal(findItem(deferred.intent, "waist").status, "deferred");

  const resolveAndLock = await writeJson("patch-lock.json", {
    decisions: explicitConfirmDecisions(deferred.intent.items),
    lock: true,
  });
  const { data: locked } = await cli([
    "intent-apply", "step4-defer.json", "--decisions", resolveAndLock, "--out", "step5-locked.json",
  ], 0);
  assert.equal(locked.intent.locked, true);
  assert.equal(locked.intent.ready, true);
  assert.equal(locked.intent.pending, 0);

  const unlockPatch = await writeJson("patch-unlock.json", { lock: false });
  const { data: unlocked } = await cli([
    "intent-apply", "step5-locked.json", "--decisions", unlockPatch, "--out", "step6-unlocked.json",
  ], 0);
  assert.equal(unlocked.intent.locked, false);

  const directInput = await writeJson("workflow-direct.json", structuredClone(READY_GARMENT));
  const directProfilePatch = await writeJson("patch-direct-profile.json", {
    profile: { category: "top", sleeve: "flare" },
  });
  const { data: directProfiled } = await cli([
    "intent-apply", directInput, "--front", FRONT_SAMPLE, "--back", BACK_SAMPLE,
    "--decisions", directProfilePatch, "--out", "workflow-direct-profiled.json",
  ], 0);
  const directLockPatch = await writeJson("patch-direct-lock.json", {
    decisions: explicitConfirmDecisions(directProfiled.intent.items),
    lock: true,
  });
  const { data: directLocked } = await cli([
    "intent-apply", "workflow-direct-profiled.json",
    "--decisions", directLockPatch, "--out", "workflow-direct-locked.json",
  ], 0);
  assert.equal(directLocked.intent.locked, true);
  const directDoc = JSON.parse(await readFile(directLocked.outPath, "utf8"));
  assert.equal(Object.hasOwn(directDoc, "garment"), false);
  assert.ok(directDoc.designIntent);
});

test("intent-apply rejects batch auto-confirm, AI-as-human confirmation, and illegal lock without writing output", async () => {
  const incompleteGarment = {
    id: "incomplete-dress",
    title: "Incomplete Dress",
    scopeTarget: "dress_only",
    frontImage: "/samples/01/front.jpg",
  };
  const spec = await writeJson("reject-base.json", incompleteGarment);
  const outName = "reject-out.json";
  const outPath = join(scratch, outName);

  await cli(["intent-apply", spec, "--out", outName], 2);
  await cli(["intent-apply", spec, "--decisions", "does-not-exist.json", "--out", outName], 2);

  for (const [label, patch, expectedError] of [
    ["empty patch", {}, "empty_intent_patch"],
    ["confirmAll flag", { confirmAll: true }, "invalid_intent_patch"],
    ["autoConfirm flag", { autoConfirm: true }, "invalid_intent_patch"],
    ["wildcard id", { decisions: { "*": { status: "confirmed", value: 72, source: "designer" } } }, "batch_confirm_forbidden"],
    ["all id", { decisions: { all: { status: "confirmed", value: 72, source: "designer" } } }, "batch_confirm_forbidden"],
    ["ai source", { decisions: { waist: { status: "confirmed", value: 72, source: "ai" } } }, "ai_source_forbidden"],
    ["ai_suggested source", { decisions: { waist: { status: "confirmed", value: 72, source: "ai_suggested" } } }, "ai_source_forbidden"],
    ["inferred source", { decisions: { waist: { status: "confirmed", value: 72, source: "inferred" } } }, "ai_source_forbidden"],
    ["lock while pending", { lock: true }, null],
    ["invalid profile category", { profile: { category: "invalid_category" } }, null],
  ]) {
    const patchFile = await writeJson(`bad-${label.replace(/\s+/g, "-")}.json`, patch);
    const failed = await cli(["intent-apply", spec, "--decisions", patchFile, "--out", outName], 2);
    assert.equal(failed.data.ok, false, label);
    if (expectedError) assert.equal(failed.data.error, expectedError, label);
    await assert.rejects(readFile(outPath), { code: "ENOENT" }, `${label} must not create --out`);
  }
});

test("gate-check and final handoff enforce locked designIntent without bypassing original gates and preserve legacy specs", async () => {
  const legacyGarment = { ...structuredClone(READY_GARMENT), humanApproved: true };
  const legacySpec = await writeJson("legacy-spec.json", legacyGarment);

  const legacyGate = await cli(["gate-check", legacySpec], 0);
  assert.equal(legacyGate.data.readyToSeal, true);
  assert.equal(legacyGate.data.designIntentRequired, false);
  const legacyHandoff = await cli(["handoff", legacySpec, "--mode", "final"], 0);
  assert.equal(legacyHandoff.data.ok, true);
  assert.equal(legacyHandoff.data.mode, "final");

  const initProfile = await writeJson("gate-profile.json", {
    profile: { category: "top", sleeve: "flare" },
  });
  const { data: unlockedIntent } = await cli([
    "intent-apply", legacySpec, "--decisions", initProfile, "--out", "intent-unlocked.json",
  ], 0);
  assert.equal(unlockedIntent.intent.locked, false);

  const gateUnlocked = await cli(["gate-check", "intent-unlocked.json"], 2);
  assert.equal(gateUnlocked.data.readyToSeal, false);
  assert.equal(gateUnlocked.data.designIntentRequired, true);
  assert.equal(gateUnlocked.data.designIntentLocked, false);
  assert.ok(gateUnlocked.data.blockers.some(({ reason }) => reason === "design_intent_not_locked"));

  const draftWhileUnlocked = await cli(["handoff", "intent-unlocked.json", "--mode", "draft"], 0);
  assert.equal(draftWhileUnlocked.data.ok, true);
  assert.equal(draftWhileUnlocked.data.mode, "draft");

  const finalWhileUnlocked = await cli(["handoff", "intent-unlocked.json", "--mode", "final"], 2);
  assert.equal(finalWhileUnlocked.data.error, "design_intent_not_locked");

  const lockAll = await writeJson("gate-lock.json", {
    decisions: explicitConfirmDecisions(unlockedIntent.intent.items),
    lock: true,
  });
  const { data: lockedIntent } = await cli([
    "intent-apply", "intent-unlocked.json", "--decisions", lockAll, "--out", "intent-locked.json",
  ], 0);
  assert.equal(lockedIntent.intent.locked, true);

  const gateLocked = await cli(["gate-check", "intent-locked.json"], 0);
  assert.equal(gateLocked.data.readyToSeal, true);
  assert.equal(gateLocked.data.designIntentRequired, true);
  assert.equal(gateLocked.data.designIntentLocked, true);

  const finalLocked = await cli(["handoff", "intent-locked.json", "--mode", "final"], 0);
  assert.equal(finalLocked.data.ok, true);
  assert.equal(finalLocked.data.mode, "final");

  const lockedDoc = JSON.parse(await readFile(join(scratch, "intent-locked.json"), "utf8"));
  lockedDoc.garmentSpec.measurements.locked = false;
  const lockedButUnmeasured = await writeJson("intent-locked-unmeasured.json", lockedDoc);
  const bypassGate = await cli(["gate-check", lockedButUnmeasured], 2);
  assert.equal(bypassGate.data.readyToSeal, false);
  assert.equal(bypassGate.data.measurementsLocked, false);
  const bypassHandoff = await cli(["handoff", lockedButUnmeasured, "--mode", "final"], 2);
  assert.equal(bypassHandoff.data.ok, false);

  const lockedUnapprovedDoc = JSON.parse(await readFile(join(scratch, "intent-locked.json"), "utf8"));
  lockedUnapprovedDoc.humanApproved = false;
  const lockedUnapproved = await writeJson("intent-locked-unapproved.json", lockedUnapprovedDoc);
  const bypassApproval = await cli(["handoff", lockedUnapproved, "--mode", "final"], 2);
  assert.equal(bypassApproval.data.ok, false);

  const revokePatch = await writeJson("gate-revoke.json", { lock: false });
  await cli(["intent-apply", "intent-locked.json", "--decisions", revokePatch, "--out", "intent-revoked.json"], 0);
  const gateRevoked = await cli(["gate-check", "intent-revoked.json"], 2);
  assert.ok(gateRevoked.data.blockers.some(({ reason }) => reason === "design_intent_not_locked"));
  const handoffRevoked = await cli(["handoff", "intent-revoked.json", "--mode", "final"], 2);
  assert.equal(handoffRevoked.data.error, "design_intent_not_locked");
});

test("a path and the same photo re-uploaded via --back cannot be confirmed",async()=>{
  const spec=await writeJson("duplicate-photo.json",{id:"look",frontImage:"/samples/01/front.jpg"});
  const file=await writeJson("duplicate-photo-patch.json",{decisions:{back:{status:"confirmed",source:"designer"}}});
  await cli(["intent-apply",spec,"--back",FRONT_SAMPLE,"--decisions",file,"--out","dup.json"],2);
  await assert.rejects(readFile(join(scratch,"dup.json")),{code:"ENOENT"});
});
