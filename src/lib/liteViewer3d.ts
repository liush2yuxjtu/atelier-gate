import type { FabricOpticalProfile } from "./fabricPhysicsPresets";
import {
  BaseLiteViewerStage,
  type LiteViewerPluginInput,
} from "./liteViewerPlugins";
export * from "./liteViewerPlugins";

export interface MeshGeometry {
  pos: Float32Array;
  norm: Float32Array;
  idx: Uint16Array;
  boundsMin: [number, number, number];
  boundsMax: [number, number, number];
}

export interface ClothWasmExports {
  memory: WebAssembly.Memory;
  cloth_state_size(): number;
  cloth_offset_pos(): number;
  cloth_offset_norm(): number;
  cloth_offset_strain(): number;
  cloth_offset_curvature(): number;
  cloth_offset_telemetry(): number;
  cloth_init(ptr: number, w: number, h: number, rig: number, sizeM: number): void;
  cloth_set_physics(
    ptr: number,
    stretchWarp: number, stretchWeft: number, shearing: number,
    bendWarp: number, bendWeft: number, bendBias: number,
    buckRWarp: number, buckRWeft: number, buckRBias: number,
    buckSWarp: number, buckSWeft: number, buckSBias: number,
    statFric: number, dynFric: number,
    weightGsm: number, thicknessMm: number,
  ): void;
  cloth_set_modes(ptr: number, grainMode: number, nonlinearMode: number, freeSlip: number): void;
  cloth_set_ruching(ptr: number, style: number, ratio: number, strength: number): void;
  cloth_set_env(ptr: number, gravity: number, wx: number, wy: number, wz: number, turb: number): void;
  cloth_step(ptr: number, dt: number): void;
  cloth_start_grab(ptr: number, idx: number, tx: number, ty: number, tz: number, radius: number): void;
  cloth_move_grab(ptr: number, tx: number, ty: number, tz: number): void;
  cloth_end_grab(ptr: number): void;
  cloth_toggle_pin(ptr: number, idx: number): void;
  cloth_impulse_flick(ptr: number, fx: number, fy: number, fz: number): void;
  cloth_reset_peaks(ptr: number): void;
}

let wasmModulePromise: Promise<WebAssembly.Module> | undefined;
const meshCache = new Map<string, Promise<MeshGeometry>>();

export function loadClothWasmModule(): Promise<WebAssembly.Module> {
  wasmModulePromise ??= (async () => {
    const res = await fetch(import.meta.env.BASE_URL + "data/cloth_solver.wasm");
    if (!res.ok) throw new Error(`cloth_solver.wasm HTTP ${res.status}`);
    const bytes = await res.arrayBuffer();
    return WebAssembly.compile(bytes);
  })().catch((err) => {
    wasmModulePromise = undefined;
    throw err;
  });
  return wasmModulePromise;
}

export async function instantiateClothWasm(): Promise<ClothWasmExports> {
  const mod = await loadClothWasmModule();
  const instance = await WebAssembly.instantiate(mod);
  return instance.exports as unknown as ClothWasmExports;
}

export function loadLv3dMesh(fileName: string): Promise<MeshGeometry> {
  let cached = meshCache.get(fileName);
  if (!cached) {
    cached = (async () => {
      const res = await fetch(import.meta.env.BASE_URL + "data/" + fileName);
      if (!res.ok) throw new Error(`${fileName} HTTP ${res.status}`);
      const buf = await res.arrayBuffer();
      const view = new DataView(buf);
      const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
      if (magic !== "LV3D") throw new Error(`Invalid LV3D magic in ${fileName}`);
      const nv = view.getUint32(4, true);
      const ni = view.getUint32(8, true);
      const bmin: [number, number, number] = [
        view.getFloat32(12, true),
        view.getFloat32(16, true),
        view.getFloat32(20, true),
      ];
      const bmax: [number, number, number] = [
        view.getFloat32(24, true),
        view.getFloat32(28, true),
        view.getFloat32(32, true),
      ];
      const sx = (bmax[0] - bmin[0]) / 65535;
      const sy = (bmax[1] - bmin[1]) / 65535;
      const sz = (bmax[2] - bmin[2]) / 65535;

      let off = 36;
      const qpos = new Uint16Array(buf, off, nv * 3);
      off += nv * 6;
      const qnorm = new Int8Array(buf, off, nv * 3);
      off += nv * 3;
      const idx = new Uint16Array(buf.slice(off, off + ni * 2));

      const pos = new Float32Array(nv * 3);
      const norm = new Float32Array(nv * 3);
      for (let i = 0; i < nv; i++) {
        const o = i * 3;
        pos[o] = bmin[0] + qpos[o] * sx;
        pos[o + 1] = bmin[1] + qpos[o + 1] * sy;
        pos[o + 2] = bmin[2] + qpos[o + 2] * sz;
        const nx = qnorm[o] / 127;
        const ny = qnorm[o + 1] / 127;
        const nz = qnorm[o + 2] / 127;
        const nl = Math.hypot(nx, ny, nz) || 1;
        norm[o] = nx / nl;
        norm[o + 1] = ny / nl;
        norm[o + 2] = nz / nl;
      }
      return { pos, norm, idx, boundsMin: bmin, boundsMax: bmax };
    })().catch((err) => {
      meshCache.delete(fileName);
      throw err;
    });
    meshCache.set(fileName, cached);
  }
  return cached;
}

export function mat4Perspective(fovy: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1.0 / Math.tan(fovy * 0.5);
  const nf = 1.0 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

export function mat4LookAt(
  eye: readonly [number, number, number],
  target: readonly [number, number, number],
  up: readonly [number, number, number],
): Float32Array {
  let zx = eye[0] - target[0];
  let zy = eye[1] - target[1];
  let zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;
  let xx = up[1] * zz - up[2] * zy;
  let xy = up[2] * zx - up[0] * zz;
  let xz = up[0] * zy - up[1] * zx;
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;
  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1,
  ]);
}

export function mat4Mul(a: Float32Array, b: Float32Array): Float32Array {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] =
        a[r] * b[c * 4] +
        a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] +
        a[12 + r] * b[c * 4 + 3];
    }
  }
  return o;
}

export function projectPoint(
  mvp: Float32Array,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
): { sx: number; sy: number; depth: number; w: number } | null {
  const cx = mvp[0] * x + mvp[4] * y + mvp[8] * z + mvp[12];
  const cy = mvp[1] * x + mvp[5] * y + mvp[9] * z + mvp[13];
  const cz = mvp[2] * x + mvp[6] * y + mvp[10] * z + mvp[14];
  const cw = mvp[3] * x + mvp[7] * y + mvp[11] * z + mvp[15];
  if (cw <= 1e-4) return null;
  return {
    sx: ((cx / cw) * 0.5 + 0.5) * w,
    sy: (0.5 - (cy / cw) * 0.5) * h,
    depth: cz / cw,
    w: cw,
  };
}

export function buildSphereGeo(radius: number, segsX: number, segsY: number): { pos: Float32Array; norm: Float32Array; idx: Uint16Array } {
  const pos: number[] = [];
  const norm: number[] = [];
  const idx: number[] = [];
  for (let y = 0; y <= segsY; y++) {
    const phi = (y / segsY) * Math.PI;
    for (let x = 0; x <= segsX; x++) {
      const theta = (x / segsX) * Math.PI * 2;
      const nx = Math.sin(phi) * Math.cos(theta);
      const ny = Math.cos(phi);
      const nz = Math.sin(phi) * Math.sin(theta);
      pos.push(nx * radius, ny * radius, nz * radius);
      norm.push(nx, ny, nz);
    }
  }
  for (let y = 0; y < segsY; y++) {
    for (let x = 0; x < segsX; x++) {
      const a = y * (segsX + 1) + x;
      const b = a + segsX + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), idx: new Uint16Array(idx) };
}

export function buildCylinderGeo(
  radiusTop: number,
  radiusBottom: number,
  y0: number,
  y1: number,
  segs = 32,
): { pos: Float32Array; norm: Float32Array; idx: Uint16Array } {
  const pos: number[] = [];
  const norm: number[] = [];
  const idx: number[] = [];

  // Side wall
  for (let i = 0; i <= segs; i++) {
    const th = (i / segs) * Math.PI * 2;
    const c = Math.cos(th);
    const s = Math.sin(th);
    pos.push(c * radiusTop, y1, s * radiusTop);
    norm.push(c, 0, s);
    pos.push(c * radiusBottom, y0, s * radiusBottom);
    norm.push(c, 0, s);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }

  // Top cap
  const topCenter = pos.length / 3;
  pos.push(0, y1, 0);
  norm.push(0, 1, 0);
  const topStart = pos.length / 3;
  for (let i = 0; i <= segs; i++) {
    const th = (i / segs) * Math.PI * 2;
    pos.push(Math.cos(th) * radiusTop, y1, Math.sin(th) * radiusTop);
    norm.push(0, 1, 0);
  }
  for (let i = 0; i < segs; i++) {
    idx.push(topCenter, topStart + i + 1, topStart + i);
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), idx: new Uint16Array(idx) };
}

export function buildBoxGeo(
  x0: number, x1: number, y0: number, y1: number, z0: number, z1: number,
): { pos: Float32Array; norm: Float32Array; idx: Uint16Array } {
  const faces: Array<[[number, number, number], [number, number, number], [number, number, number], [number, number, number], [number, number, number]]> = [
    [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0]],
    [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0]],
    [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]],
    [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]],
    [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]],
  ];
  const pos: number[] = [];
  const norm: number[] = [];
  const idx: number[] = [];
  faces.forEach((f, fi) => {
    const base = fi * 4;
    for (let k = 0; k < 4; k++) {
      pos.push(...f[k]);
      norm.push(...f[4]);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), idx: new Uint16Array(idx) };
}

export interface ClothRenderScene {
  mvp: Float32Array;
  camPos: [number, number, number];
  rig: number; // 0=drape, 1=hang, 2=cantilever, 4=ruching
  viewModeInt: number; // 0=fabric, 1=strain, 2=folds
  dark: boolean;
  pos: Float32Array;
  norm: Float32Array;
  strain: Float32Array;
  curv: Float32Array;
  optical: FabricOpticalProfile;
  grainRad: number;
}

export interface ClothStageRenderer extends BaseLiteViewerStage<ClothRenderScene> {}

interface RawStageBackend<TScene> {
  type: "WebGL" | "Canvas2D";
  render(scene: TScene): void;
  dispose(): void;
}

class ClothLiteViewerStage extends BaseLiteViewerStage<ClothRenderScene> {
  readonly type: "WebGL" | "Canvas2D";
  private readonly backend: RawStageBackend<ClothRenderScene>;

  constructor(backend: RawStageBackend<ClothRenderScene>, pluginInput?: LiteViewerPluginInput) {
    super(pluginInput);
    this.backend = backend;
    this.type = backend.type;
  }

  render(scene: ClothRenderScene): void {
    this.runBeforeRenderHooks(scene);
    this.backend.render(scene);
  }

  override dispose(): void {
    super.dispose();
    this.backend.dispose();
  }
}

class GarmentLiteViewerStage extends BaseLiteViewerStage<GarmentMeshRenderScene> {
  readonly type: "WebGL" | "Canvas2D";
  private readonly backend: RawStageBackend<GarmentMeshRenderScene>;

  constructor(backend: RawStageBackend<GarmentMeshRenderScene>, pluginInput?: LiteViewerPluginInput) {
    super(pluginInput);
    this.backend = backend;
    this.type = backend.type;
  }

  render(scene: GarmentMeshRenderScene): void {
    this.runBeforeRenderHooks(scene);
    this.backend.render(scene);
  }

  override dispose(): void {
    super.dispose();
    this.backend.dispose();
  }
}

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function createProgram(gl: WebGLRenderingContext, vs: string, fs: string): WebGLProgram | null {
  const vsh = compileShader(gl, gl.VERTEX_SHADER, vs);
  const fsh = compileShader(gl, gl.FRAGMENT_SHADER, fs);
  if (!vsh || !fsh) return null;
  const p = gl.createProgram();
  if (!p) return null;
  gl.attachShader(p, vsh);
  gl.attachShader(p, fsh);
  gl.linkProgram(p);
  gl.deleteShader(vsh);
  gl.deleteShader(fsh);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    gl.deleteProgram(p);
    return null;
  }
  return p;
}

export function createClothStageRenderer(
  canvas: HTMLCanvasElement,
  W: number,
  H: number,
  pluginInput?: LiteViewerPluginInput,
): ClothStageRenderer {
  return new ClothLiteViewerStage(createClothStageBackend(canvas, W, H), pluginInput);
}

function createClothStageBackend(canvas: HTMLCanvasElement, W: number, H: number): RawStageBackend<ClothRenderScene> {
  const gl = canvas.getContext("webgl", { antialias: true, alpha: true, preserveDrawingBuffer: true });
  if (!gl) return createClothCanvas2DRenderer(canvas, W, H);

  const clothVS = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec2 aUV;
    attribute float aStrain;
    attribute float aCurv;
    uniform mat4 uMVP;
    varying vec3 vWorld;
    varying vec3 vNorm;
    varying vec2 vUV;
    varying float vStrain;
    varying float vCurv;
    void main() {
      vWorld = aPos; vNorm = aNorm; vUV = aUV; vStrain = aStrain; vCurv = aCurv;
      gl_Position = uMVP * vec4(aPos, 1.0);
    }
  `;

  const clothFS = `
    precision mediump float;
    varying vec3 vWorld;
    varying vec3 vNorm;
    varying vec2 vUV;
    varying float vStrain;
    varying float vCurv;
    uniform vec3 uCamPos;
    uniform vec3 uBaseColor;
    uniform float uSheen;
    uniform float uRough;
    uniform float uFuzz;
    uniform float uAlpha;
    uniform float uWeave;
    uniform float uLace;
    uniform float uGrainRad;
    uniform int uViewMode;
    uniform int uRuchHighlight;

    vec3 heatmap(float t) {
      t = clamp(t, 0.0, 1.0);
      vec3 c0 = vec3(0.18, 0.44, 0.86);
      vec3 c1 = vec3(0.12, 0.78, 0.82);
      vec3 c2 = vec3(0.28, 0.84, 0.34);
      vec3 c3 = vec3(0.98, 0.76, 0.14);
      vec3 c4 = vec3(0.92, 0.18, 0.16);
      if (t < 0.25) return mix(c0, c1, t * 4.0);
      if (t < 0.50) return mix(c1, c2, (t - 0.25) * 4.0);
      if (t < 0.75) return mix(c2, c3, (t - 0.50) * 4.0);
      return mix(c3, c4, (t - 0.75) * 4.0);
    }
    vec3 foldmap(float t) {
      t = clamp(t, 0.0, 1.0);
      vec3 c0 = vec3(0.14, 0.18, 0.28);
      vec3 c1 = vec3(0.12, 0.54, 0.64);
      vec3 c2 = vec3(0.95, 0.70, 0.22);
      vec3 c3 = vec3(1.00, 0.94, 0.82);
      if (t < 0.38) return mix(c0, c1, t / 0.38);
      if (t < 0.76) return mix(c1, c2, (t - 0.38) / 0.38);
      return mix(c2, c3, (t - 0.76) / 0.24);
    }

    void main() {
      vec3 N = normalize(vNorm);
      vec3 V = normalize(uCamPos - vWorld);
      bool back = dot(N, V) < 0.0;
      if (back) N = -N;

      float cg = cos(uGrainRad), sg = sin(uGrainRad);
      vec2 rUV = mat2(cg, -sg, sg, cg) * (vUV - 0.5) + 0.5;

      float gx = sin(rUV.x * 260.0);
      float gy = sin(rUV.y * 260.0);
      float twill = sin((rUV.x + rUV.y) * 190.0);
      float weaveMod = 1.0 + (gx * gy * 0.55 + twill * 0.45) * 0.06 * uWeave;

      float alphaOut = uAlpha;
      if (uLace > 0.5 && uViewMode == 0) {
        // Silky fine micro-tulle & sheer organza luster (no chunky grid or cartoon stars)
        float microA = 0.5 + 0.5 * sin((rUV.x + rUV.y) * 280.0);
        float microB = 0.5 + 0.5 * sin((rUV.x - rUV.y) * 280.0);
        float fineNet = microA * microB;
        float silkEdge = pow(1.0 - abs(dot(N, V)), 1.6);
        weaveMod *= mix(0.92, 1.08, fineNet);
        alphaOut = clamp(mix(0.76, 0.94, fineNet * 0.45 + silkEdge * 0.65), 0.72, 0.96);
      }

      vec3 L1 = normalize(vec3(0.56, 0.84, 0.55));
      vec3 L2 = normalize(vec3(-0.70, 0.38, 0.42));
      vec3 L3 = normalize(vec3(-0.15, 0.55, -0.82));
      float ndl1 = max(dot(N, L1), 0.0);
      float wrap1 = max((dot(N, L1) + 0.40) / 1.40, 0.0);
      float ndl2 = max(dot(N, L2), 0.0);
      float ndl3 = max(dot(N, L3), 0.0);
      vec3 H1 = normalize(L1 + V);
      float specExp = mix(76.0, 10.0, uRough);
      float spec = pow(max(dot(N, H1), 0.0), specExp) * uSheen;
      float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.4);

      vec3 col;
      if (uViewMode == 1) {
        vec3 base = heatmap(vStrain * 3.8);
        col = base * (0.50 + 0.56 * wrap1 + 0.16 * ndl2) + vec3(0.10) * fresnel;
        alphaOut = 0.98;
      } else if (uViewMode == 2) {
        vec3 base = foldmap(vCurv * 1.18);
        col = base * (0.54 + 0.50 * wrap1) + vec3(0.08) * fresnel;
        alphaOut = 0.98;
      } else {
        vec3 albedo = uBaseColor * weaveMod;
        if (back) albedo *= 0.85;
        vec3 diff = albedo * (vec3(0.28, 0.28, 0.30) + vec3(0.86, 0.83, 0.78) * wrap1 + vec3(0.28, 0.31, 0.36) * ndl2 + vec3(0.18, 0.20, 0.23) * ndl3);
        vec3 velvetRim = mix(albedo, vec3(1.0, 0.96, 0.86), 0.36) * fresnel * (0.12 + uFuzz * 0.74);
        vec3 sheenSpec = mix(vec3(1.0, 0.98, 0.94), albedo, 0.24) * spec * (0.35 + 0.65 * ndl1);
        col = diff + velvetRim + sheenSpec;
      }

      if (uRuchHighlight == 1 && vUV.y < 0.055) {
        float stitch = step(0.5, fract(vUV.x * 38.0));
        col = mix(col, vec3(0.95, 0.92, 0.82), 0.30 * stitch);
      }

      float gridU = abs(fract(rUV.x * 6.0 + 0.5) - 0.5);
      float gridV = abs(fract(rUV.y * 6.0 + 0.5) - 0.5);
      float lineMask = max(1.0 - smoothstep(0.0, 0.014, gridU), (1.0 - smoothstep(0.0, 0.010, gridV)) * 0.65);
      col = mix(col, col * 0.84 + vec3(0.04), lineMask * (uViewMode == 0 ? 0.14 : 0.24));

      col = col / (col + vec3(0.72));
      col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.02));
      gl_FragColor = vec4(col, alphaOut);
    }
  `;

  const solidVS = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    uniform mat4 uMVP;
    uniform vec3 uOffset;
    varying vec3 vNorm;
    varying vec3 vWorld;
    void main() {
      vec3 wp = aPos + uOffset; vWorld = wp; vNorm = aNorm;
      gl_Position = uMVP * vec4(wp, 1.0);
    }
  `;

  const solidFS = `
    precision mediump float;
    varying vec3 vNorm;
    varying vec3 vWorld;
    uniform vec3 uColor;
    uniform vec3 uCamPos;
    uniform float uFloorGrid;
    uniform float uDark;
    void main() {
      vec3 N = normalize(vNorm);
      vec3 V = normalize(uCamPos - vWorld);
      vec3 L1 = normalize(vec3(0.55, 0.86, 0.48));
      vec3 L2 = normalize(vec3(-0.65, 0.35, -0.45));
      float d = max(dot(N, L1), 0.0) * 0.72 + max(dot(N, L2), 0.0) * 0.22;
      float rim = pow(1.0 - max(dot(N, V), 0.0), 2.8);
      vec3 c = uColor * (0.42 + 0.68 * d) + vec3(0.10) * rim;
      float a = 1.0;
      if (uFloorGrid > 0.5) {
        float gx = abs(fract(vWorld.x * 5.0 + 0.5) - 0.5);
        float gz = abs(fract(vWorld.z * 5.0 + 0.5) - 0.5);
        float g = 1.0 - smoothstep(0.0, 0.018, min(gx, gz));
        float distFade = exp(-dot(vWorld.xz, vWorld.xz) * 2.2);
        float shadowDisk = exp(-dot(vWorld.xz, vWorld.xz) * 26.0);
        if (uDark > 0.5) {
          c = mix(vec3(0.12, 0.13, 0.16), vec3(0.28, 0.30, 0.35), g * distFade);
          c *= (1.0 - 0.38 * shadowDisk);
          a = clamp(distFade * 0.85 + shadowDisk * 0.4, 0.0, 0.92);
        } else {
          c = mix(vec3(0.89, 0.88, 0.85), vec3(0.76, 0.75, 0.71), g * distFade);
          c *= (1.0 - 0.16 * shadowDisk);
          a = clamp(distFade * 0.65 + shadowDisk * 0.35, 0.0, 0.78);
        }
      }
      gl_FragColor = vec4(c, a);
    }
  `;

  const clothProg = createProgram(gl, clothVS, clothFS);
  const solidProg = createProgram(gl, solidVS, solidFS);
  if (!clothProg || !solidProg) return createClothCanvas2DRenderer(canvas, W, H);

  const uvs = new Float32Array(W * H * 2);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      uvs[(j * W + i) * 2] = i / (W - 1);
      uvs[(j * W + i) * 2 + 1] = j / (H - 1);
    }
  }
  const indices: number[] = [];
  for (let j = 0; j < H - 1; j++) {
    for (let i = 0; i < W - 1; i++) {
      const a = j * W + i;
      const b = a + 1;
      const c = a + W;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const clothIdxBuf = gl.createBuffer()!;
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, clothIdxBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);

  const uvBuf = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
  gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);

  const posBuf = gl.createBuffer()!;
  const normBuf = gl.createBuffer()!;
  const strainBuf = gl.createBuffer()!;
  const curvBuf = gl.createBuffer()!;

  const uploaded: Array<{ pb: WebGLBuffer; nb: WebGLBuffer; ib: WebGLBuffer; count: number }> = [];
  function uploadSolid(geo: { pos: Float32Array; norm: Float32Array; idx: Uint16Array }) {
    const pb = gl!.createBuffer()!; gl!.bindBuffer(gl!.ARRAY_BUFFER, pb); gl!.bufferData(gl!.ARRAY_BUFFER, geo.pos, gl!.STATIC_DRAW);
    const nb = gl!.createBuffer()!; gl!.bindBuffer(gl!.ARRAY_BUFFER, nb); gl!.bufferData(gl!.ARRAY_BUFFER, geo.norm, gl!.STATIC_DRAW);
    const ib = gl!.createBuffer()!; gl!.bindBuffer(gl!.ELEMENT_ARRAY_BUFFER, ib); gl!.bufferData(gl!.ELEMENT_ARRAY_BUFFER, geo.idx, gl!.STATIC_DRAW);
    const entry = { pb, nb, ib, count: geo.idx.length };
    uploaded.push(entry);
    return entry;
  }

  const sphereMesh = uploadSolid(buildSphereGeo(0.44 * 0.193, 32, 24));
  const shoulderFormMesh = uploadSolid(buildSphereGeo(0.086, 28, 20));
  const stemMesh = uploadSolid(buildCylinderGeo(0.011, 0.014, -0.273, 0.04, 24));
  const baseMesh = uploadSolid(buildCylinderGeo(0.088, 0.095, -0.273, -0.256, 36));
  const tableMesh = uploadSolid(buildBoxGeo(-0.24, -0.02, -0.27, 0.05, -0.20, 0.20));
  const floorMesh = uploadSolid(buildBoxGeo(-1.6, 1.6, -0.282, -0.273, -1.6, 1.6));
  const rodMesh = uploadSolid(buildBoxGeo(-0.24, 0.24, 0.258, 0.270, -0.008, 0.008));

  function drawSolid(
    mesh: { pb: WebGLBuffer; nb: WebGLBuffer; ib: WebGLBuffer; count: number },
    mvp: Float32Array,
    camPos: [number, number, number],
    offset: [number, number, number],
    color: [number, number, number],
    isFloor: boolean,
    dark: boolean,
  ) {
    gl!.useProgram(solidProg);
    gl!.uniformMatrix4fv(gl!.getUniformLocation(solidProg!, "uMVP"), false, mvp);
    gl!.uniform3fv(gl!.getUniformLocation(solidProg!, "uOffset"), offset);
    gl!.uniform3fv(gl!.getUniformLocation(solidProg!, "uColor"), color);
    gl!.uniform3fv(gl!.getUniformLocation(solidProg!, "uCamPos"), camPos);
    gl!.uniform1f(gl!.getUniformLocation(solidProg!, "uFloorGrid"), isFloor ? 1.0 : 0.0);
    gl!.uniform1f(gl!.getUniformLocation(solidProg!, "uDark"), dark ? 1.0 : 0.0);
    const locP = gl!.getAttribLocation(solidProg!, "aPos");
    const locN = gl!.getAttribLocation(solidProg!, "aNorm");
    gl!.bindBuffer(gl!.ARRAY_BUFFER, mesh.pb); gl!.enableVertexAttribArray(locP); gl!.vertexAttribPointer(locP, 3, gl!.FLOAT, false, 0, 0);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, mesh.nb); gl!.enableVertexAttribArray(locN); gl!.vertexAttribPointer(locN, 3, gl!.FLOAT, false, 0, 0);
    gl!.bindBuffer(gl!.ELEMENT_ARRAY_BUFFER, mesh.ib);
    gl!.drawElements(gl!.TRIANGLES, mesh.count, gl!.UNSIGNED_SHORT, 0);
  }

  return {
    type: "WebGL",
    render(scene: ClothRenderScene) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const ch = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      gl.viewport(0, 0, cw, ch);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      const propTone: [number, number, number] = scene.dark ? [0.36, 0.38, 0.43] : [0.76, 0.74, 0.70];
      const stemTone: [number, number, number] = scene.dark ? [0.25, 0.27, 0.31] : [0.58, 0.56, 0.52];
      drawSolid(floorMesh, scene.mvp, scene.camPos, [0, 0, 0], propTone, true, scene.dark);

      if (scene.rig === 0) {
        drawSolid(sphereMesh, scene.mvp, scene.camPos, [0, 0.04, 0], propTone, false, scene.dark);
        drawSolid(stemMesh, scene.mvp, scene.camPos, [0, 0, 0], stemTone, false, scene.dark);
        drawSolid(baseMesh, scene.mvp, scene.camPos, [0, 0, 0], stemTone, false, scene.dark);
      } else if (scene.rig === 2) {
        drawSolid(tableMesh, scene.mvp, scene.camPos, [0, 0, 0], propTone, false, scene.dark);
      } else if (scene.rig === 1) {
        drawSolid(rodMesh, scene.mvp, scene.camPos, [0, 0, 0], stemTone, false, scene.dark);
      } else if (scene.rig === 4) {
        drawSolid(shoulderFormMesh, scene.mvp, scene.camPos, [0, 0.145, -0.068], [0.76, 0.71, 0.64], false, scene.dark);
      }

      gl.useProgram(clothProg);
      gl.uniformMatrix4fv(gl.getUniformLocation(clothProg, "uMVP"), false, scene.mvp);
      gl.uniform3fv(gl.getUniformLocation(clothProg, "uCamPos"), scene.camPos);
      gl.uniform3fv(gl.getUniformLocation(clothProg, "uBaseColor"), scene.optical.color);
      gl.uniform1f(gl.getUniformLocation(clothProg, "uSheen"), scene.optical.sheen);
      gl.uniform1f(gl.getUniformLocation(clothProg, "uRough"), scene.optical.rough);
      gl.uniform1f(gl.getUniformLocation(clothProg, "uFuzz"), scene.optical.fuzz);
      gl.uniform1f(gl.getUniformLocation(clothProg, "uAlpha"), scene.optical.alpha);
      gl.uniform1f(gl.getUniformLocation(clothProg, "uWeave"), scene.optical.weave);
      gl.uniform1f(gl.getUniformLocation(clothProg, "uLace"), scene.optical.lace);
      gl.uniform1f(gl.getUniformLocation(clothProg, "uGrainRad"), scene.grainRad);
      gl.uniform1i(gl.getUniformLocation(clothProg, "uViewMode"), scene.viewModeInt);
      gl.uniform1i(gl.getUniformLocation(clothProg, "uRuchHighlight"), scene.rig === 4 ? 1 : 0);

      const bind = (name: string, buf: WebGLBuffer, data: Float32Array | null, size: number) => {
        const loc = gl.getAttribLocation(clothProg, name);
        if (loc < 0) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        if (data) gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      };
      bind("aPos", posBuf, scene.pos, 3);
      bind("aNorm", normBuf, scene.norm, 3);
      bind("aUV", uvBuf, null, 2);
      bind("aStrain", strainBuf, scene.strain, 1);
      bind("aCurv", curvBuf, scene.curv, 1);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, clothIdxBuf);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
    },
    dispose() {
      for (const b of [clothIdxBuf, uvBuf, posBuf, normBuf, strainBuf, curvBuf]) gl.deleteBuffer(b);
      for (const u of uploaded) { gl.deleteBuffer(u.pb); gl.deleteBuffer(u.nb); gl.deleteBuffer(u.ib); }
      gl.deleteProgram(clothProg);
      gl.deleteProgram(solidProg);
    },
  };
}

function createClothCanvas2DRenderer(canvas: HTMLCanvasElement, W: number, H: number): RawStageBackend<ClothRenderScene> {
  const ctx = canvas.getContext("2d");
  const lerp3 = (a: number[], b: number[], t: number) => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
  const strainRgb = (val: number) => {
    const t = Math.max(0, Math.min(1, val * 3.8));
    const c = [[0.18, 0.44, 0.86], [0.12, 0.78, 0.82], [0.28, 0.84, 0.34], [0.98, 0.76, 0.14], [0.92, 0.18, 0.16]];
    const s = t * 4;
    const i = Math.min(3, Math.floor(s));
    return lerp3(c[i], c[i + 1], s - i);
  };
  const foldRgb = (val: number) => {
    const t = Math.max(0, Math.min(1, val * 1.18));
    const c = [[0.14, 0.18, 0.28], [0.12, 0.54, 0.64], [0.95, 0.70, 0.22], [1.0, 0.94, 0.82]];
    if (t < 0.38) return lerp3(c[0], c[1], t / 0.38);
    if (t < 0.76) return lerp3(c[1], c[2], (t - 0.38) / 0.38);
    return lerp3(c[2], c[3], (t - 0.76) / 0.24);
  };

  return {
    type: "Canvas2D",
    render(scene: ClothRenderScene) {
      if (!ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const ch = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      ctx.clearRect(0, 0, w, h);

      if (scene.rig === 0 || scene.rig === 4) {
        const cy = scene.rig === 0 ? 0.04 : 0.145;
        const cz = scene.rig === 0 ? 0.0 : -0.068;
        const rad = 0.085;
        const cPr = projectPoint(scene.mvp, 0, cy, cz, w, h);
        const ePr = projectPoint(scene.mvp, rad, cy, cz, w, h);
        if (cPr && ePr) {
          ctx.fillStyle = scene.dark ? "rgba(110,118,132,0.75)" : "rgba(182,175,164,0.82)";
          ctx.beginPath();
          ctx.arc(cPr.sx, cPr.sy, Math.max(6, Math.abs(ePr.sx - cPr.sx)), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const pts = new Array(W * H);
      for (let k = 0; k < W * H; k++) {
        pts[k] = projectPoint(scene.mvp, scene.pos[k * 3], scene.pos[k * 3 + 1], scene.pos[k * 3 + 2], w, h);
      }
      const tris: Array<{ z: number; s0: { sx: number; sy: number }; s1: { sx: number; sy: number }; s2: { sx: number; sy: number }; fill: string }> = [];
      for (let j = 0; j < H - 1; j++) {
        for (let i = 0; i < W - 1; i++) {
          const a = j * W + i;
          const b = a + 1;
          const c = a + W;
          const d = c + 1;
          for (const [p0, p1, p2] of [[a, c, b], [b, c, d]]) {
            const s0 = pts[p0];
            const s1 = pts[p1];
            const s2 = pts[p2];
            if (!s0 || !s1 || !s2) continue;
            const nx = (scene.norm[p0 * 3] + scene.norm[p1 * 3] + scene.norm[p2 * 3]) / 3;
            const ny = (scene.norm[p0 * 3 + 1] + scene.norm[p1 * 3 + 1] + scene.norm[p2 * 3 + 1]) / 3;
            const nz = (scene.norm[p0 * 3 + 2] + scene.norm[p1 * 3 + 2] + scene.norm[p2 * 3 + 2]) / 3;
            const l = Math.max(0.32, Math.min(1.0, 0.42 + 0.58 * Math.abs(nx * 0.55 + ny * 0.8 + nz * 0.45)));
            let col: number[] = [...scene.optical.color];
            if (scene.viewModeInt === 1) {
              col = strainRgb((scene.strain[p0] + scene.strain[p1] + scene.strain[p2]) / 3);
            } else if (scene.viewModeInt === 2) {
              col = foldRgb((scene.curv[p0] + scene.curv[p1] + scene.curv[p2]) / 3);
            }
            tris.push({
              z: (s0.depth + s1.depth + s2.depth) / 3,
              s0, s1, s2,
              fill: `rgb(${Math.round(col[0] * l * 255)},${Math.round(col[1] * l * 255)},${Math.round(col[2] * l * 255)})`,
            });
          }
        }
      }
      tris.sort((a, b) => b.z - a.z);
      for (const t of tris) {
        ctx.fillStyle = t.fill;
        ctx.beginPath();
        ctx.moveTo(t.s0.sx, t.s0.sy);
        ctx.lineTo(t.s1.sx, t.s1.sy);
        ctx.lineTo(t.s2.sx, t.s2.sy);
        ctx.closePath();
        ctx.fill();
      }
    },
    dispose() {},
  };
}

export interface GarmentMeshRenderScene {
  mvp: Float32Array;
  camPos: [number, number, number];
  dark: boolean;
  avatar: MeshGeometry | null;
  garmentPos: Float32Array | null;
  garmentNorm: Float32Array | null;
  garmentIdx: Uint16Array | null;
  garmentEase: Float32Array | null; // 0..1 normalized ease score for fit-map mode
  showGarment: boolean;
  fitMapMode: boolean;
  optical: FabricOpticalProfile;
  pomRibbon: Float32Array | null; // 3D polyline points (xyz...) for active POM measurement
}

export interface GarmentStageRenderer extends BaseLiteViewerStage<GarmentMeshRenderScene> {}

export function createGarmentStageRenderer(
  canvas: HTMLCanvasElement,
  pluginInput?: LiteViewerPluginInput,
): GarmentStageRenderer {
  return new GarmentLiteViewerStage(createGarmentStageBackend(canvas), pluginInput);
}

function createGarmentStageBackend(canvas: HTMLCanvasElement): RawStageBackend<GarmentMeshRenderScene> {
  const gl = canvas.getContext("webgl", { antialias: true, alpha: true, preserveDrawingBuffer: true });
  if (!gl) return createGarmentCanvas2DRenderer(canvas);

  const meshVS = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute float aEase;
    uniform mat4 uMVP;
    varying vec3 vWorld;
    varying vec3 vNorm;
    varying float vEase;
    void main() {
      vWorld = aPos; vNorm = aNorm; vEase = aEase;
      gl_Position = uMVP * vec4(aPos, 1.0);
    }
  `;

  const meshFS = `
    precision mediump float;
    varying vec3 vWorld;
    varying vec3 vNorm;
    varying float vEase;
    uniform vec3 uCamPos;
    uniform vec3 uColor;
    uniform float uSheen;
    uniform float uRough;
    uniform float uFuzz;
    uniform float uAlpha;
    uniform int uMode; // 0=avatar alabaster, 1=garment PBR, 2=garment fitmap

    vec3 fitColor(float t) {
      // 0.0 = tight red/orange, 0.35 = fitted yellow-green, 0.65 = relaxed teal, 1.0 = loose sky blue
      t = clamp(t, 0.0, 1.0);
      vec3 c0 = vec3(0.92, 0.22, 0.18);
      vec3 c1 = vec3(0.98, 0.78, 0.14);
      vec3 c2 = vec3(0.20, 0.78, 0.44);
      vec3 c3 = vec3(0.16, 0.68, 0.84);
      vec3 c4 = vec3(0.28, 0.52, 0.92);
      if (t < 0.25) return mix(c0, c1, t * 4.0);
      if (t < 0.52) return mix(c1, c2, (t - 0.25) / 0.27);
      if (t < 0.78) return mix(c2, c3, (t - 0.52) / 0.26);
      return mix(c3, c4, (t - 0.78) / 0.22);
    }

    void main() {
      vec3 N = normalize(vNorm);
      vec3 V = normalize(uCamPos - vWorld);
      bool back = dot(N, V) < 0.0;
      if (back) N = -N;

      vec3 L1 = normalize(vec3(0.54, 0.82, 0.62));
      vec3 L2 = normalize(vec3(-0.68, 0.42, 0.44));
      vec3 L3 = normalize(vec3(-0.15, 0.55, -0.84));
      float ndl1 = max(dot(N, L1), 0.0);
      float wrap1 = max((dot(N, L1) + 0.42) / 1.42, 0.0);
      float ndl2 = max(dot(N, L2), 0.0);
      float ndl3 = max(dot(N, L3), 0.0);
      vec3 H1 = normalize(L1 + V);
      float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.5);

      vec3 col;
      float alphaOut = uAlpha;
      if (uMode == 0) {
        // Warm museum alabaster mannequin (CLO3D / Style3D Lite Viewer tone)
        vec3 stone = uColor;
        col = stone * (vec3(0.32, 0.32, 0.34) + vec3(0.76, 0.74, 0.70) * wrap1 + vec3(0.22, 0.25, 0.30) * ndl2 + vec3(0.18, 0.20, 0.24) * ndl3)
          + vec3(0.14) * fresnel;
        alphaOut = 1.0;
      } else if (uMode == 2) {
        vec3 base = fitColor(vEase);
        col = base * (0.48 + 0.58 * wrap1 + 0.16 * ndl2) + vec3(0.12) * fresnel;
        alphaOut = 0.94;
      } else {
        vec3 albedo = uColor;
        if (back) albedo *= 0.84;
        float wv = 1.0 + sin(vWorld.x * 480.0) * sin(vWorld.y * 480.0) * 0.025;
        albedo *= wv;
        float specExp = mix(72.0, 12.0, uRough);
        float spec = pow(max(dot(N, H1), 0.0), specExp) * uSheen;
        vec3 diff = albedo * (vec3(0.28, 0.28, 0.30) + vec3(0.84, 0.81, 0.77) * wrap1 + vec3(0.26, 0.29, 0.35) * ndl2 + vec3(0.18, 0.20, 0.24) * ndl3);
        vec3 rim = mix(albedo, vec3(1.0, 0.96, 0.88), 0.35) * fresnel * (0.12 + uFuzz * 0.65);
        col = diff + rim + vec3(1.0, 0.98, 0.94) * spec * (0.35 + 0.65 * ndl1);
      }

      col = col / (col + vec3(0.74));
      col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.04));
      gl_FragColor = vec4(col, alphaOut);
    }
  `;

  const ribbonVS = `
    attribute vec3 aPos;
    uniform mat4 uMVP;
    void main() {
      gl_Position = uMVP * vec4(aPos, 1.0);
    }
  `;
  const ribbonFS = `
    precision mediump float;
    uniform vec3 uColor;
    uniform float uAlpha;
    void main() {
      gl_FragColor = vec4(uColor, uAlpha);
    }
  `;

  const meshProg = createProgram(gl, meshVS, meshFS);
  const ribbonProg = createProgram(gl, ribbonVS, ribbonFS);
  if (!meshProg || !ribbonProg) return createGarmentCanvas2DRenderer(canvas);

  const avPosBuf = gl.createBuffer()!;
  const avNormBuf = gl.createBuffer()!;
  const avIdxBuf = gl.createBuffer()!;
  const gPosBuf = gl.createBuffer()!;
  const gNormBuf = gl.createBuffer()!;
  const gEaseBuf = gl.createBuffer()!;
  const gIdxBuf = gl.createBuffer()!;
  const ribBuf = gl.createBuffer()!;

  let uploadedAvatar: MeshGeometry | null = null;
  let uploadedGarmentIdx: Uint16Array | null = null;

  return {
    type: "WebGL",
    render(scene: GarmentMeshRenderScene) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const ch = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      gl.viewport(0, 0, cw, ch);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      const locP = gl.getAttribLocation(meshProg, "aPos");
      const locN = gl.getAttribLocation(meshProg, "aNorm");
      const locE = gl.getAttribLocation(meshProg, "aEase");

      if (scene.avatar) {
        if (uploadedAvatar !== scene.avatar) {
          gl.bindBuffer(gl.ARRAY_BUFFER, avPosBuf);
          gl.bufferData(gl.ARRAY_BUFFER, scene.avatar.pos, gl.STATIC_DRAW);
          gl.bindBuffer(gl.ARRAY_BUFFER, avNormBuf);
          gl.bufferData(gl.ARRAY_BUFFER, scene.avatar.norm, gl.STATIC_DRAW);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, avIdxBuf);
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, scene.avatar.idx, gl.STATIC_DRAW);
          uploadedAvatar = scene.avatar;
        }
        gl.useProgram(meshProg);
        gl.uniformMatrix4fv(gl.getUniformLocation(meshProg, "uMVP"), false, scene.mvp);
        gl.uniform3fv(gl.getUniformLocation(meshProg, "uCamPos"), scene.camPos);
        gl.uniform3fv(gl.getUniformLocation(meshProg, "uColor"), scene.dark ? [0.68, 0.66, 0.64] : [0.85, 0.83, 0.80]);
        gl.uniform1f(gl.getUniformLocation(meshProg, "uSheen"), 0.14);
        gl.uniform1f(gl.getUniformLocation(meshProg, "uRough"), 0.72);
        gl.uniform1f(gl.getUniformLocation(meshProg, "uFuzz"), 0.08);
        gl.uniform1f(gl.getUniformLocation(meshProg, "uAlpha"), 1.0);
        gl.uniform1i(gl.getUniformLocation(meshProg, "uMode"), 0);

        gl.bindBuffer(gl.ARRAY_BUFFER, avPosBuf); gl.enableVertexAttribArray(locP); gl.vertexAttribPointer(locP, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, avNormBuf); gl.enableVertexAttribArray(locN); gl.vertexAttribPointer(locN, 3, gl.FLOAT, false, 0, 0);
        if (locE >= 0) { gl.disableVertexAttribArray(locE); gl.vertexAttrib1f(locE, 0.5); }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, avIdxBuf);
        gl.drawElements(gl.TRIANGLES, scene.avatar.idx.length, gl.UNSIGNED_SHORT, 0);
      }

      if (scene.showGarment && scene.garmentPos && scene.garmentNorm && scene.garmentIdx) {
        if (uploadedGarmentIdx !== scene.garmentIdx) {
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gIdxBuf);
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, scene.garmentIdx, gl.STATIC_DRAW);
          uploadedGarmentIdx = scene.garmentIdx;
        }
        gl.useProgram(meshProg);
        gl.uniformMatrix4fv(gl.getUniformLocation(meshProg, "uMVP"), false, scene.mvp);
        gl.uniform3fv(gl.getUniformLocation(meshProg, "uCamPos"), scene.camPos);
        gl.uniform3fv(gl.getUniformLocation(meshProg, "uColor"), scene.optical.color);
        gl.uniform1f(gl.getUniformLocation(meshProg, "uSheen"), scene.optical.sheen);
        gl.uniform1f(gl.getUniformLocation(meshProg, "uRough"), scene.optical.rough);
        gl.uniform1f(gl.getUniformLocation(meshProg, "uFuzz"), scene.optical.fuzz);
        gl.uniform1f(gl.getUniformLocation(meshProg, "uAlpha"), Math.max(0.86, scene.optical.alpha));
        gl.uniform1i(gl.getUniformLocation(meshProg, "uMode"), scene.fitMapMode ? 2 : 1);

        gl.bindBuffer(gl.ARRAY_BUFFER, gPosBuf); gl.bufferData(gl.ARRAY_BUFFER, scene.garmentPos, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(locP); gl.vertexAttribPointer(locP, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, gNormBuf); gl.bufferData(gl.ARRAY_BUFFER, scene.garmentNorm, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(locN); gl.vertexAttribPointer(locN, 3, gl.FLOAT, false, 0, 0);
        if (locE >= 0) {
          if (scene.garmentEase) {
            gl.bindBuffer(gl.ARRAY_BUFFER, gEaseBuf); gl.bufferData(gl.ARRAY_BUFFER, scene.garmentEase, gl.DYNAMIC_DRAW);
            gl.enableVertexAttribArray(locE); gl.vertexAttribPointer(locE, 1, gl.FLOAT, false, 0, 0);
          } else {
            gl.disableVertexAttribArray(locE); gl.vertexAttrib1f(locE, 0.5);
          }
        }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gIdxBuf);
        gl.drawElements(gl.TRIANGLES, scene.garmentIdx.length, gl.UNSIGNED_SHORT, 0);
      }

      if (scene.pomRibbon && scene.pomRibbon.length >= 6) {
        gl.useProgram(ribbonProg);
        gl.uniformMatrix4fv(gl.getUniformLocation(ribbonProg, "uMVP"), false, scene.mvp);
        gl.uniform3fv(gl.getUniformLocation(ribbonProg, "uColor"), scene.dark ? [1.0, 0.45, 0.32] : [0.85, 0.22, 0.12]);
        const locRP = gl.getAttribLocation(ribbonProg, "aPos");
        gl.bindBuffer(gl.ARRAY_BUFFER, ribBuf);
        gl.bufferData(gl.ARRAY_BUFFER, scene.pomRibbon, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(locRP);
        gl.vertexAttribPointer(locRP, 3, gl.FLOAT, false, 0, 0);
        // Subtle ghosted pass through occluded back, then razor-crisp depth-tested front wrap
        gl.disable(gl.DEPTH_TEST);
        gl.uniform1f(gl.getUniformLocation(ribbonProg, "uAlpha"), 0.24);
        gl.drawArrays(gl.TRIANGLES, 0, scene.pomRibbon.length / 3);
        gl.enable(gl.DEPTH_TEST);
        gl.uniform1f(gl.getUniformLocation(ribbonProg, "uAlpha"), 0.98);
        gl.drawArrays(gl.TRIANGLES, 0, scene.pomRibbon.length / 3);
      }
    },
    dispose() {
      for (const b of [avPosBuf, avNormBuf, avIdxBuf, gPosBuf, gNormBuf, gEaseBuf, gIdxBuf, ribBuf]) {
        gl.deleteBuffer(b);
      }
      gl.deleteProgram(meshProg);
      gl.deleteProgram(ribbonProg);
    },
  };
}

function createGarmentCanvas2DRenderer(canvas: HTMLCanvasElement): RawStageBackend<GarmentMeshRenderScene> {
  const ctx = canvas.getContext("2d");
  return {
    type: "Canvas2D",
    render(scene: GarmentMeshRenderScene) {
      if (!ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const ch = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      ctx.clearRect(0, 0, w, h);

      const drawMesh = (pos: Float32Array, norm: Float32Array, idx: Uint16Array, baseCol: [number, number, number], step: number) => {
        const tris: Array<{ z: number; x0: number; y0: number; x1: number; y1: number; x2: number; y2: number; l: number }> = [];
        for (let t = 0; t < idx.length; t += 3 * step) {
          const a = idx[t];
          const b = idx[t + 1];
          const c = idx[t + 2];
          const p0 = projectPoint(scene.mvp, pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2], w, h);
          const p1 = projectPoint(scene.mvp, pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2], w, h);
          const p2 = projectPoint(scene.mvp, pos[c * 3], pos[c * 3 + 1], pos[c * 3 + 2], w, h);
          if (!p0 || !p1 || !p2) continue;
          const nx = (norm[a * 3] + norm[b * 3] + norm[c * 3]) / 3;
          const ny = (norm[a * 3 + 1] + norm[b * 3 + 1] + norm[c * 3 + 1]) / 3;
          const nz = (norm[a * 3 + 2] + norm[b * 3 + 2] + norm[c * 3 + 2]) / 3;
          const l = Math.max(0.35, Math.min(1.0, 0.42 + 0.58 * Math.abs(nx * 0.5 + ny * 0.8 + nz * 0.4)));
          tris.push({ z: (p0.depth + p1.depth + p2.depth) / 3, x0: p0.sx, y0: p0.sy, x1: p1.sx, y1: p1.sy, x2: p2.sx, y2: p2.sy, l });
        }
        tris.sort((x, y) => y.z - x.z);
        for (const tr of tris) {
          ctx.fillStyle = `rgb(${Math.round(baseCol[0] * tr.l * 255)},${Math.round(baseCol[1] * tr.l * 255)},${Math.round(baseCol[2] * tr.l * 255)})`;
          ctx.beginPath();
          ctx.moveTo(tr.x0, tr.y0);
          ctx.lineTo(tr.x1, tr.y1);
          ctx.lineTo(tr.x2, tr.y2);
          ctx.closePath();
          ctx.fill();
        }
      };

      if (scene.avatar) {
        drawMesh(scene.avatar.pos, scene.avatar.norm, scene.avatar.idx, scene.dark ? [0.68, 0.66, 0.64] : [0.84, 0.82, 0.79], 2);
      }
      if (scene.showGarment && scene.garmentPos && scene.garmentNorm && scene.garmentIdx) {
        drawMesh(scene.garmentPos, scene.garmentNorm, scene.garmentIdx, scene.fitMapMode ? [0.22, 0.78, 0.46] : scene.optical.color, 1);
      }
      if (scene.pomRibbon && scene.pomRibbon.length >= 6) {
        ctx.fillStyle = scene.dark ? "#ff7352" : "#d9381e";
        for (let i = 0; i < scene.pomRibbon.length; i += 9) {
          const p0 = projectPoint(scene.mvp, scene.pomRibbon[i], scene.pomRibbon[i + 1], scene.pomRibbon[i + 2], w, h);
          const p1 = projectPoint(scene.mvp, scene.pomRibbon[i + 3], scene.pomRibbon[i + 4], scene.pomRibbon[i + 5], w, h);
          const p2 = projectPoint(scene.mvp, scene.pomRibbon[i + 6], scene.pomRibbon[i + 7], scene.pomRibbon[i + 8], w, h);
          if (!p0 || !p1 || !p2) continue;
          ctx.beginPath();
          ctx.moveTo(p0.sx, p0.sy);
          ctx.lineTo(p1.sx, p1.sy);
          ctx.lineTo(p2.sx, p2.sy);
          ctx.closePath();
          ctx.fill();
        }
      }
    },
    dispose() {},
  };
}
