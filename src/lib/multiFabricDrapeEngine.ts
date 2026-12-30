import {
  resolveClothPhysics,
  resolveFabricOptical,
  type ClothPhysicsProfile,
  type FabricOpticalProfile,
} from "./fabricPhysicsPresets.ts";
import { buildGarmentFeel } from "./garmentSpec.ts";
import type { ClothWasmExports } from "./liteViewer3d";
import type { FabricChoice, FabricDrapeCompareReceipt, FabricSelection, GarmentPackage } from "./types";

export type DrapeForm = FabricDrapeCompareReceipt["form"];
export type DrapeGrain = 0 | 45;

export const PRESET_CLASSES = {
  "01_chiffon_sheer": "chiffon",
  "02_satin_charmeuse": "satin",
  "03_cotton_poplin_shirt": "poplin",
  "06_woven_twill_suiting": "twill",
  "07_denim_heavy": "denim",
  "09_knit_jersey_tee": "jersey",
  "15_pu_lace_specialty": "lace_mesh",
} as const satisfies Record<string, FabricChoice>;

export type DrapePresetId = keyof typeof PRESET_CLASSES;
export const DRAPE_PRESET_IDS = Object.keys(PRESET_CLASSES) as DrapePresetId[];

export interface DrapeMaterial {
  id: DrapePresetId;
  physics: ClothPhysicsProfile;
  optical: FabricOpticalProfile;
}

const NEUTRAL_FEEL = buildGarmentFeel("fitted", "loose", {
  collarFuse: false,
  placketFuse: false,
  cuffFuse: false,
});

export function resolveDrapeMaterial(id: DrapePresetId): DrapeMaterial {
  const fabricClass = PRESET_CLASSES[id];
  return {
    id,
    physics: resolveClothPhysics(null, NEUTRAL_FEEL, fabricClass),
    optical: resolveFabricOptical(null, fabricClass, "auto"),
  };
}

export const DRAPE_FORMS = {
  flare_skirt: { rig: 0, sizeM: 0.72 },
  lantern_sleeve: { rig: 4, sizeM: 0.44 },
  bias_drape: { rig: 1, sizeM: 0.65 },
  bodice_hem: { rig: 2, sizeM: 0.49 },
} as const satisfies Record<DrapeForm, { rig: number; sizeM: number }>;

const FORM_PRESETS = {
  flare_skirt: ["01_chiffon_sheer", "03_cotton_poplin_shirt", "09_knit_jersey_tee"],
  lantern_sleeve: ["01_chiffon_sheer", "03_cotton_poplin_shirt", "07_denim_heavy"],
  bias_drape: ["02_satin_charmeuse", "03_cotton_poplin_shirt", "09_knit_jersey_tee"],
  bodice_hem: ["03_cotton_poplin_shirt", "09_knit_jersey_tee", "06_woven_twill_suiting"],
} as const satisfies Record<DrapeForm, readonly DrapePresetId[]>;

export function suggestDrapeForm(garment?: GarmentPackage): DrapeForm {
  if (!garment) return "flare_skirt";
  if (garment.sleeveCut === "bishop_puff" || garment.sleeveCut === "bell_flare") return "lantern_sleeve";
  if (garment.silhouette === "draped") return "bias_drape";
  if (garment.garmentSpec?.feel.volumeTier === "full_flare"
    || ["mini", "midi", "maxi", "high_slit"].includes(garment.garmentLength)) return "flare_skirt";
  return "bodice_hem";
}

export function referencePresetFor(fabric?: FabricSelection | null, garment?: GarmentPackage): DrapePresetId | undefined {
  const id = (fabric ?? garment?.garmentSpec?.fabric)?.company?.physicsPresetId;
  if (id && Object.hasOwn(PRESET_CLASSES, id)) return id as DrapePresetId;
  return DRAPE_PRESET_IDS.find((preset) => PRESET_CLASSES[preset] === garment?.fabric);
}

export function defaultDrapePresets(form: DrapeForm, first?: DrapePresetId): DrapePresetId[] {
  return [...new Set(first ? [first, ...FORM_PRESETS[form]] : FORM_PRESETS[form])].slice(0, 3);
}

type PatternPage = { volume: 1 | 2 | 3 | 4; page: number };
export const BIAS_GRAIN_PAGES: readonly PatternPage[] = [{ volume: 1, page: 100 }, { volume: 4, page: 478 }];

type BookRuleContext = { presetId: DrapePresetId; pages: readonly PatternPage[] };
export type BookFabricAdvice = BookRuleContext & (
  | { id: "bias_or_zipper_for_non_stretch" | "elastic_drops_waist_dart" | "flare_requires_fluid_fabric" }
  | { id: "sleeve_cap_ease_by_thickness"; easeCm: readonly [number, number] }
);

// Page references describe the construction principles. The material thresholds are studio heuristics.
export function evaluateBookFabricRules(form: DrapeForm, materials: readonly DrapeMaterial[]): BookFabricAdvice[] {
  const advice: BookFabricAdvice[] = [];
  for (const { id: presetId, physics } of materials) {
    if (form === "bias_drape" || form === "bodice_hem") {
      if (physics.stretchWeftRatio >= 120_000 && physics.stretchWarpRatio >= 180_000) {
        advice.push({
          id: "bias_or_zipper_for_non_stretch",
          presetId,
          pages: [{ volume: 4, page: 472 }, { volume: 4, page: 478 }],
        });
      } else if (presetId === "09_knit_jersey_tee") {
        advice.push({ id: "elastic_drops_waist_dart", presetId, pages: [{ volume: 4, page: 484 }] });
      }
    }
    if ((form === "flare_skirt" || form === "bias_drape")
      && Math.max(physics.bendingWarpRatio, physics.bendingWeftRatio) >= 2500) {
      advice.push({ id: "flare_requires_fluid_fabric", presetId, pages: [{ volume: 3, page: 38 }] });
    }
    if (form === "lantern_sleeve") {
      const thick = physics.weight >= 250 || (physics.weight > 240 && physics.thickness >= 0.55);
      const easeCm = physics.weight < 140 ? [0, 2] as const : thick ? [4, 5] as const : [2, 3] as const;
      advice.push({ id: "sleeve_cap_ease_by_thickness", presetId, easeCm, pages: [{ volume: 2, page: 166 }] });
    }
  }
  return advice;
}

export const DRAPE_GRID_WIDTH = 27;
export const DRAPE_GRID_HEIGHT = 25;
export const DRAPE_STEP_SECONDS = 1 / 60;
export const DRAPE_SETTLE_STEPS = 160;
const STATE_PTR = 131072;
const VERTEX_COUNT = DRAPE_GRID_WIDTH * DRAPE_GRID_HEIGHT;
const GRAVITY = 9.81;
const TURN = 2 * Math.PI;
const SLEEVE_GATHER = 0.62;
const SLEEVE_GATHER_STRENGTH = 68;
export const SLEEVE_AXIS_Z = -0.068;
export const SLEEVE_ARM = { top: 0.251, cuff: -0.124, shoulderRadius: 0.043, wristRadius: 0.031 };
const BIAS_GATHER = 0.68;
const BIAS_RAIL_SLOPE = 0.15;

export interface DrapeFixture {
  form: DrapeForm;
  rig: (typeof DRAPE_FORMS)[DrapeForm]["rig"];
  sizeM: number;
  initialPositions: Float32Array;
  pinned: Uint8Array;
  uv: Float32Array;
  indices: Uint16Array;
  hem: Uint16Array;
  supportHeight: number;
  waistRadius: number;
  cantileverStart: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function createDrapeFixture(form: DrapeForm): DrapeFixture {
  const { rig, sizeM } = DRAPE_FORMS[form];
  const initialPositions = new Float32Array(VERTEX_COUNT * 3);
  const pinned = new Uint8Array(VERTEX_COUNT);
  const uv = new Float32Array(VERTEX_COUNT * 2);
  const hem: number[] = [];
  const indices: number[] = [];
  const waistRadius = sizeM * 0.245;
  const cantileverStart = Math.floor((DRAPE_GRID_WIDTH - 1) * 0.53);
  let supportHeight = 0;
  let supportCount = 0;

  for (let row = 0; row < DRAPE_GRID_HEIGHT; row++) {
    const v = row / (DRAPE_GRID_HEIGHT - 1);
    for (let col = 0; col < DRAPE_GRID_WIDTH; col++) {
      const vertex = row * DRAPE_GRID_WIDTH + col;
      const u = col / (DRAPE_GRID_WIDTH - 1);
      const cross = u - 0.5;
      const across = cross * sizeM;
      const lastCol = col === DRAPE_GRID_WIDTH - 1;
      const lastRow = row === DRAPE_GRID_HEIGHT - 1;
      let x = across;
      let y = 0;
      let z = 0;
      let attached = false;

      if (form === "flare_skirt") {
        // The square is the cut for a four-point skirt. The clamped disk is its gathered waist.
        const radial = Math.hypot(across, (v - 0.5) * sizeM);
        const freeSpan = Math.max(0, radial - waistRadius);
        const angle = Math.atan2(v - 0.5, cross);
        const gather = 1 - 0.2 * Math.min(1, waistRadius / Math.max(0.001, radial));
        x *= gather;
        z = (v - 0.5) * sizeM * gather;
        y = 0.048 + 0.195 * sizeM - 0.08 * freeSpan
          + 0.007 * (Math.sin(10 * angle + 0.6) + 0.35 * Math.sin(17 * angle))
            * Math.min(1, freeSpan / (0.17 * sizeM));
        attached = radial <= waistRadius;
        if (row === 0 || col === 0 || lastRow || lastCol) hem.push(vertex);
      } else if (form === "bias_drape") {
        // The gathered upper edge is mounted obliquely. Only the yarn orientation varies by slot.
        x = across * (0.5 + 0.5 * Math.cos(2 * cross)) * (BIAS_GATHER + 0.18 * v);
        y = (0.5 - v) * sizeM + 0.04 + BIAS_RAIL_SLOPE * across * (1 - v);
        z = 0.033 * Math.sin(3 * TURN * u + 0.35) * (1 - v) + 0.007 * Math.sin(6 * TURN * u) * v;
        attached = row === 0;
        if (lastRow) hem.push(vertex);
      } else if (form === "lantern_sleeve") {
        const angle = TURN * cross;
        const radius = 0.045 - 0.006 * v + 0.052 * Math.sin(Math.PI * v)
          + 0.005 * Math.sin(angle * 5) * Math.sin(Math.PI * v);
        x = col === 0 || lastCol ? 0 : radius * Math.sin(angle);
        y = SLEEVE_ARM.top + (SLEEVE_ARM.cuff - SLEEVE_ARM.top) * v + 0.018 * Math.cos(angle) * (1 - v);
        z = SLEEVE_AXIS_Z + radius * Math.cos(angle);
        attached = row === 0 || (lastRow && (lastCol || col % 4 === 0));
        if (lastRow) hem.push(vertex);
      } else {
        const waistCurve = Math.sin(Math.PI * v);
        x = (col - cantileverStart) * sizeM / (DRAPE_GRID_WIDTH - 1) + 0.005 + 0.042 * waistCurve;
        y = 0.057 + 0.013 * waistCurve + 0.005 * Math.sin(v * 4 * TURN) * Math.max(0, u - 0.5);
        z = (v - 0.5) * sizeM * 0.72;
        attached = col <= cantileverStart;
        if (lastCol) hem.push(vertex);
      }

      initialPositions.set([x, y, z], vertex * 3);
      uv.set([u, v], vertex * 2);
      if (attached) {
        pinned[vertex] = 1;
        if (form !== "lantern_sleeve" || row === 0) {
          supportHeight += y;
          supportCount++;
        }
      }
      if (!lastCol && !lastRow && (rig !== 2 || col >= cantileverStart)) {
        const next = vertex + DRAPE_GRID_WIDTH;
        indices.push(vertex, next, vertex + 1, vertex + 1, next, next + 1);
      }
    }
  }

  return {
    form, rig, sizeM, initialPositions, pinned, uv,
    indices: new Uint16Array(indices),
    hem: new Uint16Array(hem),
    supportHeight: supportHeight / supportCount,
    waistRadius,
    cantileverStart,
  };
}

export interface DrapeMetrics {
  drapeRatio: number;
  hemWidthCm: number;
  foldCount: number;
  verticalDropCm: number;
  sheen: number;
  alpha: number;
}

function radialProfile(positions: Float32Array): number[] {
  const samples: number[] = [];
  for (let bin = 0; bin < 72; bin++) {
    const angle = (bin / 72) * TURN;
    const col = (0.5 + 0.435 * Math.cos(angle)) * (DRAPE_GRID_WIDTH - 1);
    const row = (0.5 + 0.435 * Math.sin(angle)) * (DRAPE_GRID_HEIGHT - 1);
    const left = Math.floor(col);
    const top = Math.floor(row);
    const u = col - left;
    const v = row - top;
    const a = (top * DRAPE_GRID_WIDTH + left) * 3;
    const b = a + DRAPE_GRID_WIDTH * 3;
    const x = (1 - v) * ((1 - u) * positions[a] + u * positions[a + 3])
      + v * ((1 - u) * positions[b] + u * positions[b + 3]);
    const z = (1 - v) * ((1 - u) * positions[a + 2] + u * positions[a + 5])
      + v * ((1 - u) * positions[b + 2] + u * positions[b + 5]);
    samples.push(Math.hypot(x, z));
  }
  return samples;
}

function sleeveHemShape(positions: Float32Array, hem: Uint16Array) {
  const ring = hem.subarray(0, -1);
  let x = 0;
  let z = 0;
  let twiceArea = 0;
  let perimeter = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i] * 3;
    const b = ring[(i + 1) % ring.length] * 3;
    x += positions[a];
    z += positions[a + 2];
    twiceArea += positions[a] * positions[b + 2] - positions[b] * positions[a + 2];
    perimeter += Math.hypot(positions[a] - positions[b], positions[a + 2] - positions[b + 2]);
  }
  x /= ring.length;
  z /= ring.length;
  return {
    profile: Array.from(ring, (vertex) => Math.hypot(positions[vertex * 3] - x, positions[vertex * 3 + 2] - z)),
    // Compare the projected area with a fully open circular hem of the same perimeter.
    reach: Math.sqrt(TURN * Math.abs(twiceArea)) / (perimeter || 1),
  };
}

function countFolds(profile: number[], loop: boolean, prominence: number): number {
  const n = profile.length;
  const smooth = profile.map((value, i) =>
    (profile[loop ? (i + n - 1) % n : Math.max(0, i - 1)] + 2 * value
      + profile[loop ? (i + 1) % n : Math.min(n - 1, i + 1)]) / 4,
  );
  // Require a ridge to rise above a neighboring trough on both sides of the hem.
  let count = 0;
  for (let i = loop ? 0 : 1; i < (loop ? n : n - 1); i++) {
    const peak = smooth[i];
    if (peak <= smooth[(i + n - 1) % n] || peak < smooth[(i + 1) % n]) continue;
    let left = peak;
    let right = peak;
    for (let j = 1; j <= (loop ? 7 : 5); j++) {
      if (loop || i - j >= 0) left = Math.min(left, smooth[(i + n - j) % n]);
      if (loop || i + j < n) right = Math.min(right, smooth[(i + j) % n]);
    }
    if (peak - Math.max(left, right) >= prominence) count++;
  }
  return count;
}

export function measureDrape(
  fixture: DrapeFixture,
  positions: Float32Array,
  { sheen, alpha }: FabricOpticalProfile,
): DrapeMetrics {
  const { form, hem, sizeM, supportHeight } = fixture;
  let spanSquared = 0;
  let hemHeight = 0;
  for (let i = 0; i < hem.length; i++) {
    const a = hem[i] * 3;
    hemHeight += positions[a + 1];
    for (let j = 0; j < i; j++) {
      const b = hem[j] * 3;
      const dx = positions[a] - positions[b];
      const dz = positions[a + 2] - positions[b + 2];
      spanSquared = Math.max(spanSquared, dx * dx + dz * dz);
    }
  }
  const span = Math.sqrt(spanSquared);
  const radial = form === "flare_skirt";
  const sleeve = form === "lantern_sleeve" ? sleeveHemShape(positions, hem) : null;
  const cantilever = form === "bodice_hem";
  const profile = radial
    ? radialProfile(positions)
    : sleeve
      ? sleeve.profile
      : Array.from(hem, (vertex) => positions[vertex * 3 + (cantilever ? 1 : 2)]);
  let projectedReach = span / sizeM;
  if (radial) {
    const mean = profile.reduce((sum, radius) => sum + radius, 0) / profile.length;
    projectedReach = (mean - fixture.waistRadius * 0.8) / ((0.435 - 0.245) * sizeM);
  } else if (sleeve) {
    projectedReach = sleeve.reach;
  } else if (cantilever) {
    let reach = 0;
    let restReach = 0;
    for (const vertex of hem) {
      const anchor = (vertex - DRAPE_GRID_WIDTH + 1 + fixture.cantileverStart) * 3;
      reach += positions[vertex * 3] - fixture.initialPositions[anchor];
      restReach += fixture.initialPositions[vertex * 3] - fixture.initialPositions[anchor];
    }
    projectedReach = reach / restReach;
  }
  return {
    // Fraction of the flat reach that falls inward under gravity. A smaller footprint gives more drape.
    drapeRatio: clamp(1 - projectedReach, 0, 1),
    hemWidthCm: span * 100,
    foldCount: countFolds(profile, radial || sleeve !== null, sizeM * 0.0035),
    verticalDropCm: Math.max(0, supportHeight - hemHeight / hem.length) * 100,
    sheen,
    alpha,
  };
}

export interface DrapeSimulation {
  source: "simulated" | "estimated";
  positions: Float32Array;
  normals: Float32Array;
  step(): void;
  setWind(on: boolean): void;
  flick(): void;
  measure(): DrapeMetrics;
}

function computeDrapeNormals(positions: Float32Array, normals: Float32Array, indices: Uint16Array): void {
  normals.fill(0);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3;
    const b = indices[i + 1] * 3;
    const c = indices[i + 2] * 3;
    const bx = positions[b] - positions[a];
    const by = positions[b + 1] - positions[a + 1];
    const bz = positions[b + 2] - positions[a + 2];
    const cx = positions[c] - positions[a];
    const cy = positions[c + 1] - positions[a + 1];
    const cz = positions[c + 2] - positions[a + 2];
    const x = by * cz - bz * cy;
    const y = bz * cx - bx * cz;
    const z = bx * cy - by * cx;
    for (const j of [a, b, c]) {
      normals[j] += x;
      normals[j + 1] += y;
      normals[j + 2] += z;
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    normals[i] /= length;
    normals[i + 1] /= length;
    normals[i + 2] /= length;
  }
}

type DrapingExports = ClothWasmExports & { cloth_offset_inv_mass(): number };

function constrainSleeve(positions: Float32Array, pinned: Uint8Array): void {
  // The sleeve falls around a tapered arm form. Keep free vertices outside it.
  const { top, cuff, shoulderRadius, wristRadius } = SLEEVE_ARM;
  for (let i = 0; i < pinned.length; i++) {
    if (pinned[i]) continue;
    const o = i * 3;
    const y = positions[o + 1];
    if (y < cuff || y > top) continue;
    const z = positions[o + 2] - SLEEVE_AXIS_Z;
    const radius = Math.hypot(positions[o], z);
    const contact = wristRadius + (shoulderRadius - wristRadius) * (y - cuff) / (top - cuff);
    if (radius < contact && radius > 0) {
      positions[o] *= contact / radius;
      positions[o + 2] = SLEEVE_AXIS_Z + z * contact / radius;
    }
  }
  // The sleeve is cut as one panel with an underarm seam. Join the two free edges
  // after each solver step so the same seam is present in all material samples.
  for (let row = 1; row < DRAPE_GRID_HEIGHT; row++) {
    const left = row * DRAPE_GRID_WIDTH * 3;
    const right = left + (DRAPE_GRID_WIDTH - 1) * 3;
    for (let axis = 0; axis < 3; axis++) {
      const midpoint = (positions[left + axis] + positions[right + axis]) * 0.5;
      positions[left + axis] = midpoint;
      positions[right + axis] = midpoint;
    }
  }
}

export function createWasmDrapeSimulation(
  exports: ClothWasmExports,
  fixture: DrapeFixture,
  { physics: p, optical }: DrapeMaterial,
  grain: DrapeGrain,
): DrapeSimulation {
  const ex = exports as DrapingExports;
  if (typeof ex.cloth_offset_inv_mass !== "function" || STATE_PTR + ex.cloth_state_size() > ex.memory.buffer.byteLength) {
    throw new Error("The drape solver does not expose a compatible cloth state");
  }

  ex.cloth_init(STATE_PTR, DRAPE_GRID_WIDTH, DRAPE_GRID_HEIGHT, fixture.rig, fixture.sizeM);
  ex.cloth_set_physics(
    STATE_PTR,
    p.stretchWarpRatio, p.stretchWeftRatio, p.shearing,
    p.bendingWarpRatio, p.bendingWeftRatio, p.bendingBiasRatio,
    p.bucklingRatio, p.bucklingRatio, p.bucklingRatio,
    p.bucklingStiff, p.bucklingStiff, p.bucklingStiff,
    p.friction, p.friction, p.weight, p.thickness,
  );
  ex.cloth_set_modes(STATE_PTR, grain === 45 ? 1 : 0, 1, 0);
  if (fixture.rig === 4) ex.cloth_set_ruching(STATE_PTR, 0, SLEEVE_GATHER, SLEEVE_GATHER_STRENGTH);

  const positions = new Float32Array(ex.memory.buffer, STATE_PTR + ex.cloth_offset_pos(), VERTEX_COUNT * 3);
  const normals = new Float32Array(ex.memory.buffer, STATE_PTR + ex.cloth_offset_norm(), VERTEX_COUNT * 3);
  const inverseMass = new Float32Array(ex.memory.buffer, STATE_PTR + ex.cloth_offset_inv_mass(), VERTEX_COUNT);
  const freeMass = inverseMass.find((value) => value > 0);
  if (!freeMass) throw new Error("The drape solver has no free vertices");
  positions.set(fixture.initialPositions);
  for (let i = 0; i < VERTEX_COUNT; i++) inverseMass[i] = fixture.pinned[i] ? 0 : freeMass;
  computeDrapeNormals(positions, normals, fixture.indices);

  const setWind = (on: boolean) => {
    ex.cloth_set_env(STATE_PTR, -GRAVITY, on ? 2 : 0, on ? 0.32 : 0, on ? 3.1 : 0, on ? 0.72 : 0);
  };
  setWind(false);
  return {
    source: "simulated",
    positions,
    normals,
    step: () => {
      ex.cloth_step(STATE_PTR, DRAPE_STEP_SECONDS);
      if (fixture.form === "lantern_sleeve") {
        constrainSleeve(positions, fixture.pinned);
        computeDrapeNormals(positions, normals, fixture.indices);
      }
    },
    setWind,
    flick: () => ex.cloth_impulse_flick(STATE_PTR, 0.36, 0.86, 0.66),
    measure: () => measureDrape(fixture, positions, optical),
  };
}

// A reduced elastogravity model used when the native solver cannot load. It keeps the
// same cut and anchors. Cube-root bending length sets overhang and wrinkle wavelength.
// The yarn-axis tensile stiffness becomes shear-dominated on the bias.
export function createEstimatedDrapeSimulation(
  fixture: DrapeFixture,
  { physics: p, optical }: DrapeMaterial,
  grain: DrapeGrain,
): DrapeSimulation {
  const { sizeM, form, initialPositions, pinned } = fixture;
  const bias = grain === 45;
  const cantilever = form === "bodice_hem";
  const radial = form === "flare_skirt";
  const sleeve = form === "lantern_sleeve";
  const massPerArea = p.weight * 0.001;
  const bend = bias ? p.bendingBiasRatio : Math.sqrt(p.bendingWarpRatio * p.bendingWeftRatio);
  const bendingLength = Math.cbrt((bend * 3.2e-7) / (massPerArea * GRAVITY));
  const axialStiffness = (bias ? p.shearing * 0.9 : cantilever ? p.stretchWeftRatio : p.stretchWarpRatio) * 0.0012;
  const extension = clamp((massPerArea * GRAVITY * sizeM) / axialStiffness, 0, 0.16);
  const foldRadius = fixture.waistRadius * 0.8;
  const freeLength = radial ? 0.435 * sizeM - fixture.waistRadius : sizeM;
  const fall = clamp(0.22 + bendingLength / (freeLength * (1 + 4 * extension)), 0.22, 0.94);
  const wavelength = 3.1 * bendingLength * (1 + p.bucklingRatio * 0.35);
  const waves = radial
    ? clamp(Math.round((TURN * foldRadius) / wavelength), 3, 12)
    : clamp(Math.round(sizeM * 0.66 / wavelength), 1, 9);
  const positions = initialPositions.slice();
  const normals = new Float32Array(positions.length);
  const staticShape = positions.slice();
  const motionWeight = new Float32Array(VERTEX_COUNT);
  const phase = new Float32Array(VERTEX_COUNT);

  for (let vertex = 0; vertex < VERTEX_COUNT; vertex++) {
    if (pinned[vertex]) continue;
    const o = vertex * 3;
    const x = initialPositions[o];
    const y = initialPositions[o + 1];
    const z = initialPositions[o + 2];
    const col = vertex % DRAPE_GRID_WIDTH;
    const u = col / (DRAPE_GRID_WIDTH - 1);
    const v = Math.floor(vertex / DRAPE_GRID_WIDTH) / (DRAPE_GRID_HEIGHT - 1);
    let release = v;

    if (radial) {
      const angle = Math.atan2(v - 0.5, u - 0.5);
      const restRadius = Math.hypot(u - 0.5, v - 0.5) * sizeM;
      const span = Math.max(0, restRadius - fixture.waistRadius);
      release = Math.min(1, span / (0.45 * sizeM));
      const fan = clamp(fall + Math.sin(waves * angle + 0.55) * (0.12 + 0.10 * (1 - fall)), 0, 0.995);
      const reach = foldRadius + span * fan;
      staticShape[o] = reach * Math.cos(angle);
      staticShape[o + 1] = fixture.supportHeight - span * Math.sqrt(1 - fan * fan) * (1 + extension);
      staticShape[o + 2] = reach * Math.sin(angle);
    } else if (cantilever) {
      const rowStart = vertex - col;
      const anchor = initialPositions[(rowStart + fixture.cantileverStart) * 3];
      const span = x - anchor;
      release = span / (initialPositions[(rowStart + DRAPE_GRID_WIDTH - 1) * 3] - anchor);
      const tilt = (Math.PI / 2) * (1 - Math.exp(-span / (2 * bendingLength)));
      staticShape[o] = anchor + span * Math.cos(tilt * 0.85);
      staticShape[o + 1] = y - span * Math.sin(tilt * 0.85) * (1 + extension);
    } else if (sleeve) {
      const angle = TURN * (u - 0.5);
      const shape = (0.19 + 0.27 * fall) * Math.sin(Math.PI * v)
        + (fall * 0.32 - 0.14) * v + 0.10 * Math.sin(waves * angle) * v;
      const radius = Math.hypot(x, z - SLEEVE_AXIS_Z) + shape * sizeM / TURN;
      staticShape[o] = radius * Math.sin(angle);
      staticShape[o + 1] = y - sizeM * extension * v;
      staticShape[o + 2] = SLEEVE_AXIS_Z + radius * Math.cos(angle);
    } else {
      const anchor = initialPositions[col * 3];
      const widthFactor = 0.66 + 0.34 * fall - 1.5 * extension;
      const wave = Math.sin(waves * TURN * u + 0.5 * v);
      staticShape[o] = anchor * (1 - v) + (u - 0.5) * sizeM * widthFactor * v;
      staticShape[o + 1] = y - sizeM * extension * v + sizeM * (fall - 0.22) * 0.025 * v;
      staticShape[o + 2] = z * (1 - v) + release * wave * (0.016 + 0.024 * (1 - fall));
    }
    motionWeight[vertex] = release;
    phase[vertex] = (sleeve ? TURN : 4) * u + 2 * v;
  }

  let wind = false;
  let load = 0;
  let velocity = 0;
  let time = 0;
  const returnRate = 18 + 300 * bendingLength;
  const drag = 4.5 + 3.5 * p.friction;
  const applyShape = () => {
    positions.set(staticShape);
    for (let vertex = 0; vertex < VERTEX_COUNT; vertex++) {
      const displacement = load * motionWeight[vertex] * Math.sin(phase[vertex] + time * 3.8);
      positions[vertex * 3 + 1] += 0.28 * displacement;
      positions[vertex * 3 + 2] += displacement;
    }
    computeDrapeNormals(positions, normals, fixture.indices);
  };
  applyShape();

  return {
    source: "estimated",
    positions,
    normals,
    step: () => {
      time += DRAPE_STEP_SECONDS;
      const force = wind ? (0.19 + 0.08 * Math.sin(time * 5)) / massPerArea : 0;
      velocity += (force - returnRate * load - drag * velocity) * DRAPE_STEP_SECONDS;
      load += velocity * DRAPE_STEP_SECONDS;
      applyShape();
    },
    setWind: (on) => { wind = on; },
    flick: () => { velocity += 0.038 / massPerArea; },
    measure: () => measureDrape(fixture, positions, optical),
  };
}

export function estimateDrape(fixture: DrapeFixture, material: DrapeMaterial, grain: DrapeGrain): DrapeMetrics {
  return createEstimatedDrapeSimulation(fixture, material, grain).measure();
}
