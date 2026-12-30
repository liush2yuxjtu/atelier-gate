/**
 * Local 3D Garment Pattern Verification Engine for Atelier Gate.
 *
 * Zero-dependency browser engine supporting:
 *  1. Real WebGPU WGSL Compute + Depth-Buffered Render (`<= 5.0 mm` XPBD cloth solver)
 *  2. Compiled Rust `+simd128` WASM `<= 5.0 mm` XPBD solver & Z-buffer rasterizer (`cloth_xpbd_5mm.wasm`)
 *  3. Fast CPU Quick (~15 mm) geometric preview & pure-TS 5 mm XPBD fallback
 *
 * Strictly on-demand rendering (zero background `requestAnimationFrame` loops).
 */

export type Local3dBackend = "webgpu" | "wasm" | "cpu";
export type Local3dMode = "quick" | "gpu-5mm";

export interface Local3dRenderParams {
  zone: string;
  ratio: number;
  fabricTier: "none" | "slight" | "medium" | "high";
  mode: Local3dMode;
  yaw?: number;
  pitch?: number;
  showStrain?: boolean;
  customOutline?: Array<[number, number]> | null;
}

export interface Local3dRenderResult {
  backend: Local3dBackend;
  precisionMm: number;
  solveMs: number;
  renderMs: number;
  maxStrainPct: number;
  foldCount: number;
  verdict: "PASS" | "ESCALATE_5MM_PHYSICS";
}

/* ==================== MINIMAL WEBGPU TYPE GUARDS (NO @webgpu/types REQUIRED) ==================== */

const GPU_BUFFER_USAGE = {
  MAP_READ: 0x0001,
  COPY_SRC: 0x0004,
  COPY_DST: 0x0008,
  VERTEX: 0x0020,
  UNIFORM: 0x0040,
  STORAGE: 0x0080,
} as const;

const GPU_TEXTURE_USAGE = {
  RENDER_ATTACHMENT: 0x0010,
} as const;

const GPU_MAP_MODE = {
  READ: 0x0001,
} as const;

interface WebGpuBufferLike {
  getMappedRange(): ArrayBuffer;
  unmap(): void;
  mapAsync(mode: number): Promise<void>;
  destroy(): void;
}

interface WebGpuTextureViewLike {
  readonly label?: string;
}

interface WebGpuTextureLike {
  createView(): WebGpuTextureViewLike;
  destroy(): void;
}

interface WebGpuBindGroupLayoutLike {
  readonly label?: string;
}

interface WebGpuBindGroupLike {
  readonly label?: string;
}

interface WebGpuPipelineLike {
  getBindGroupLayout(index: number): WebGpuBindGroupLayoutLike;
}

interface WebGpuComputePassLike {
  setPipeline(pipeline: WebGpuPipelineLike): void;
  setBindGroup(index: number, bindGroup: WebGpuBindGroupLike): void;
  dispatchWorkgroups(workgroupCountX: number): void;
  end(): void;
}

interface WebGpuRenderPassLike {
  setPipeline(pipeline: WebGpuPipelineLike): void;
  setBindGroup(index: number, bindGroup: WebGpuBindGroupLike): void;
  setVertexBuffer(slot: number, buffer: WebGpuBufferLike): void;
  draw(vertexCount: number): void;
  end(): void;
}

interface WebGpuCommandEncoderLike {
  beginComputePass(): WebGpuComputePassLike;
  beginRenderPass(descriptor: {
    colorAttachments: Array<{
      view: WebGpuTextureViewLike;
      loadOp: "clear" | "load";
      storeOp: "store" | "discard";
      clearValue: { r: number; g: number; b: number; a: number };
    }>;
    depthStencilAttachment: {
      view: WebGpuTextureViewLike;
      depthClearValue: number;
      depthLoadOp: "clear" | "load";
      depthStoreOp: "store" | "discard";
    };
  }): WebGpuRenderPassLike;
  copyBufferToBuffer(
    source: WebGpuBufferLike,
    sourceOffset: number,
    destination: WebGpuBufferLike,
    destinationOffset: number,
    size: number,
  ): void;
  finish(): unknown;
}

interface WebGpuQueueLike {
  writeBuffer(
    buffer: WebGpuBufferLike,
    bufferOffset: number,
    data: ArrayBuffer | ArrayBufferView,
  ): void;
  submit(commandBuffers: unknown[]): void;
}

interface WebGpuDeviceLike {
  queue: WebGpuQueueLike;
  lost?: Promise<unknown>;
  pushErrorScope(filter: "validation"): void;
  popErrorScope(): Promise<unknown | null>;
  createShaderModule(descriptor: { code: string }): unknown;
  createComputePipeline(descriptor: {
    layout: "auto";
    compute: { module: unknown; entryPoint: string };
  }): WebGpuPipelineLike;
  createRenderPipeline(descriptor: {
    layout: "auto";
    vertex: {
      module: unknown;
      entryPoint: string;
      buffers: Array<{
        arrayStride: number;
        attributes: Array<{
          shaderLocation: number;
          offset: number;
          format: string;
        }>;
      }>;
    };
    fragment: {
      module: unknown;
      entryPoint: string;
      targets: Array<{ format: string }>;
    };
    primitive: { topology: string; cullMode: string };
    depthStencil: {
      format: string;
      depthWriteEnabled: boolean;
      depthCompare: string;
    };
  }): WebGpuPipelineLike;
  createBuffer(descriptor: {
    size: number;
    usage: number;
    mappedAtCreation?: boolean;
  }): WebGpuBufferLike;
  createBindGroup(descriptor: {
    layout: WebGpuBindGroupLayoutLike;
    entries: Array<{ binding: number; resource: { buffer: WebGpuBufferLike } }>;
  }): WebGpuBindGroupLike;
  createTexture(descriptor: {
    size: [number, number];
    format: string;
    usage: number;
  }): WebGpuTextureLike;
  createCommandEncoder(): WebGpuCommandEncoderLike;
}

interface WebGpuAdapterLike {
  requestDevice(): Promise<WebGpuDeviceLike | null>;
}

interface WebGpuLike {
  requestAdapter(): Promise<WebGpuAdapterLike | null>;
  getPreferredCanvasFormat(): string;
}

interface WebGpuCanvasContextLike {
  configure(config: {
    device: WebGpuDeviceLike;
    format: string;
    alphaMode: "opaque" | "premultiplied";
  }): void;
  getCurrentTexture(): WebGpuTextureLike;
}

interface ClothWasmExports {
  memory: WebAssembly.Memory;
  get_pos_ptr(): number;
  get_strain_ptr(): number;
  get_pinned_ptr(): number;
  get_flags_ptr(): number;
  get_rgba_ptr(): number;
  get_metrics_ptr(): number;
  get_max_verts(): number;
  get_max_pixels(): number;
  simulate_xpbd_5mm(
    nu: number,
    nv: number,
    wrapU: number,
    substeps: number,
    gravity: number,
    stiff: number,
    elasticRatio: number,
    elasticBandV: number,
  ): number;
  render_rgba_zbuf(
    w: number,
    h: number,
    nu: number,
    nv: number,
    cosY: number,
    sinY: number,
    cosP: number,
    sinP: number,
    zoom: number,
    fillFrac: number,
    fr: number,
    fg: number,
    fb: number,
    br: number,
    bg: number,
    bb: number,
    rejected: number,
    hasStrain: number,
  ): number;
}

/* ==================== STUDIO CONSTANTS & MATERIAL PRESETS ==================== */

const STUDIO_BG_HEX = "#f6f4ef";
const STUDIO_BG_TOP = "#faf8f3";
const STUDIO_BG_EDGE = "#f0ece3";

const OPEN_U_ZONES = new Set([
  "local-pleat",
  "collar-stand",
  "collarless-contour",
  "hood-draft",
  "suit-lapel",
  "bra-corset",
]);

interface FabricProfile {
  dropPct: number;
  stiff: number;
  frontRgb: readonly [number, number, number];
  backRgb: readonly [number, number, number];
}

const FABRIC_PROFILES: Record<Local3dRenderParams["fabricTier"], FabricProfile> = {
  none: {
    dropPct: 0.0,
    stiff: 0.85,
    frontRgb: [232, 224, 212], // Structured oatmeal ecru muslin
    backRgb: [207, 197, 183],
  },
  slight: {
    dropPct: 4.2,
    stiff: 0.62,
    frontRgb: [231, 223, 211], // #e7dfd3 studio muslin
    backRgb: [205, 196, 182],
  },
  medium: {
    dropPct: 9.5,
    stiff: 0.4,
    frontRgb: [229, 221, 209],
    backRgb: [202, 193, 179],
  },
  high: {
    dropPct: 16.8,
    stiff: 0.22,
    frontRgb: [227, 220, 208],
    backRgb: [199, 191, 178],
  },
};

const DEFAULT_CAMERA_BY_ZONE: Record<string, readonly [number, number]> = {
  "flare-sleeve": [0.3, 0.24],
  "pleated-collar": [0.34, 0.42],
  "local-pleat": [0.35, 0.2],
  "hem-drape": [0.28, 0.22],
  "elastic-cuff": [0.28, 0.24],
};

/* ==================== REAL WGSL WEBGPU COMPUTE + RENDER SHADERS ==================== */

const WGSL_XPBD_COMPUTE = /* wgsl */ `
struct Uniforms {
  nu: u32,
  nv: u32,
  wrap_u: u32,
  step_idx: u32,
  substeps: u32,
  _pad0: u32,
  _pad1: u32,
  _pad2: u32,
  gravity: f32,
  stiff: f32,
  elastic_ratio: f32,
  elastic_band_v: f32,
};

@group(0) @binding(0) var<storage, read_write> pos: array<vec4<f32>>;
@group(0) @binding(1) var<storage, read_write> prev: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read> rest_u: array<f32>;
@group(0) @binding(3) var<storage, read> rest_v: array<f32>;
@group(0) @binding(4) var<storage, read> pinned: array<u32>;
@group(0) @binding(5) var<uniform> u: Uniforms;
@group(0) @binding(6) var<storage, read_write> relaxed: array<vec4<f32>>;

@compute @workgroup_size(64)
fn xpbd_predict(@builtin(global_invocation_id) id: vec3<u32>) {
  let gid = id.x;
  let row = u.nu + 1u;
  let count = row * (u.nv + 1u);
  if (gid >= count || pinned[gid] != 0u) {
    return;
  }
  let iv = gid / row;
  let iu = gid % row;
  let vf = f32(iv) / f32(u.nv);
  let uf = f32(iu) / f32(u.nu);
  let ramp = f32(u.step_idx + 1u) / f32(u.substeps);
  let step_scale = 90.0 / max(f32(u.substeps), 1.0);

  var p = pos[gid].xyz;
  let pr = prev[gid].xyz;
  let vel = (p - pr) * 0.85;
  prev[gid] = vec4<f32>(p, 1.0);
  p = p + vel;
  p.y = p.y - u.gravity * vf * step_scale * 0.55;

  if (u.elastic_ratio > 0.01 && vf >= 0.48) {
    let rad = sqrt(p.x * p.x + p.z * p.z);
    if (rad > 0.2) {
      let nx = p.x / rad;
      let nz = p.z / rad;
      let freq = 14.0 + 4.0 * u.elastic_ratio;
      let wv = sin(uf * 6.2831853 * freq);
      let er_pos = max(u.elastic_ratio - 1.0, 0.0);
      let db = abs(vf - 0.82);
      if (db < 0.08) {
        let bk = 1.0 - db / 0.08;
        let wr = 2.85 + 0.75 / max(u.elastic_ratio, 1.1);
        let micro = wv * (0.28 + 0.14 * er_pos);
        let delta = ((wr + micro * bk) - rad) * min(0.28 * bk * ramp, 0.65);
        p.x = p.x + nx * delta;
        p.z = p.z + nz * delta;
      } else if (vf < 0.74) {
        let pt = (vf - 0.48) / 0.26;
        let bell = sin(pt * 3.14159265);
        let tp = 5.05 + (0.95 + 0.55 * er_pos) * bell + wv * 0.16 * bell;
        let delta = (tp - rad) * min(0.18 * bell * ramp, 0.45);
        p.x = p.x + nx * delta;
        p.z = p.z + nz * delta;
      } else {
        let ft = (vf - 0.88) / 0.12;
        let fr = 3.55 + ft * (1.25 + 0.45 * er_pos) + wv * (0.55 * ft);
        let delta = (fr - rad) * min(0.24 * ramp, 0.55);
        p.x = p.x + nx * delta;
        p.z = p.z + nz * delta;
      }
    }
  }
  pos[gid] = vec4<f32>(p, 1.0);
}

@compute @workgroup_size(64)
fn xpbd_relax(@builtin(global_invocation_id) id: vec3<u32>) {
  let gid = id.x;
  let row = u.nu + 1u;
  let count = row * (u.nv + 1u);
  if (gid >= count || pinned[gid] != 0u) {
    return;
  }
  let iv = gid / row;
  let iu = gid % row;
  let vf = f32(iv) / f32(u.nv);
  let ramp = f32(u.step_idx + 1u) / f32(u.substeps);
  let struct_k = min(0.95, 0.56 + 0.34 * u.stiff);
  var u_scale = 1.0;
  if (u.elastic_ratio > 0.01 && abs(vf - 0.82) < 0.08) {
    u_scale = 1.0 - 0.36 * (1.0 - abs(vf - 0.82) / 0.08) * ramp;
  }
  let v_scale = 1.0 + (1.0 - u.stiff) * 0.045;

  var p = pos[gid].xyz;
  var corr = vec3<f32>(0.0);
  var wsum = 0.0;

  if (iu > 0u) {
    let d = pos[gid - 1u].xyz - p;
    let l = length(d);
    if (l > 1e-5) {
      corr += d * ((l - rest_u[gid - 1u] * u_scale) / l) * 0.5 * struct_k;
      wsum += 1.0;
    }
  }
  if (iu < u.nu) {
    let d = pos[gid + 1u].xyz - p;
    let l = length(d);
    if (l > 1e-5) {
      corr += d * ((l - rest_u[gid] * u_scale) / l) * 0.5 * struct_k;
      wsum += 1.0;
    }
  }
  if (iv > 0u) {
    let d = pos[gid - row].xyz - p;
    let l = length(d);
    if (l > 1e-5) {
      corr += d * ((l - rest_v[gid - row] * v_scale) / l) * 0.5 * struct_k;
      wsum += 1.0;
    }
  }
  if (iv < u.nv) {
    let d = pos[gid + row].xyz - p;
    let l = length(d);
    if (l > 1e-5) {
      corr += d * ((l - rest_v[gid] * v_scale) / l) * 0.5 * struct_k;
      wsum += 1.0;
    }
  }
  if (wsum > 0.0) {
    p = p + corr / max(1.0, wsum * 0.52);
  }
  if (u.wrap_u != 0u && (iu == 0u || iu == u.nu)) {
    let other = pos[iv * row + select(0u, u.nu, iu == 0u)].xyz;
    p = 0.5 * (p + other);
  }
  relaxed[gid] = vec4<f32>(p, 1.0);
}
`;

const WGSL_RENDER = /* wgsl */ `
struct CamU {
  scaleX: f32,
  scaleY: f32,
  midX: f32,
  midY: f32,
  cosY: f32,
  sinY: f32,
  cosP: f32,
  sinP: f32,
};
@group(0) @binding(0) var<uniform> cam: CamU;

struct VIn {
  @location(0) pos: vec3<f32>,
  @location(1) col: vec3<f32>,
};

struct VOut {
  @builtin(position) clip: vec4<f32>,
  @location(0) col: vec3<f32>,
};

@vertex
fn vs(v: VIn) -> VOut {
  let rx = v.pos.x * cam.cosY - v.pos.z * cam.sinY;
  let rz0 = v.pos.x * cam.sinY + v.pos.z * cam.cosY;
  let ry = v.pos.y * cam.cosP - rz0 * cam.sinP;
  let rz = v.pos.y * cam.sinP + rz0 * cam.cosP;
  let persp = 96.0 / max(24.0, 96.0 - rz);
  let nx = (rx - cam.midX) * cam.scaleX * persp;
  let ny = (ry - cam.midY) * cam.scaleY * persp;
  let nz = clamp(0.5 - rz / 120.0, 0.01, 0.99);
  var o: VOut;
  o.clip = vec4<f32>(nx, ny, nz, 1.0);
  o.col = v.col;
  return o;
}

@fragment
fn fs(i: VOut) -> @location(0) vec4<f32> {
  return vec4<f32>(i.col, 1.0);
}
`;

/* ==================== INTERNAL MESH & RUNTIME STATE ==================== */

interface ClothMesh {
  nu: number;
  nv: number;
  count: number;
  positions: Float32Array; // length = count * 3
  uvs: Float32Array; // length = count * 2
  flags: Uint8Array; // length = nu * nv
  strain: Float32Array | null; // length = count
  wrapU: boolean;
  elasticRatio: number;
  foldCount: number;
  precisionMm: number;
  maxStrainPct: number;
  fabric: FabricProfile;
  mode: Local3dMode;
  backend: Local3dBackend;
  solveMs: number;
}

interface NormalizedOutline {
  wCm: number;
  hCm: number;
  ptsCm: Array<[number, number]>;
}

const runtime = {
  initialized: false,
  initPromise: null as Promise<{
    backend: Local3dBackend;
    hasWebGpu: boolean;
    hasWasm: boolean;
  }> | null,
  wasmExports: null as ClothWasmExports | null,
  wasmReady: false,
  webgpuDevice: null as WebGpuDeviceLike | null,
  webgpuFormat: "bgra8unorm",
  webgpuPredictPipe: null as WebGpuPipelineLike | null,
  webgpuRelaxPipe: null as WebGpuPipelineLike | null,
  webgpuRenderPipe: null as WebGpuPipelineLike | null,
  webgpuReady: false,
  webgpuCanvas: null as HTMLCanvasElement | null,
  webgpuCamBuf: null as WebGpuBufferLike | null,
  webgpuBindGroup: null as WebGpuBindGroupLike | null,
  webgpuDepthTex: null as WebGpuTextureLike | null,
  webgpuDepthW: 0,
  webgpuDepthH: 0,
  webgpuVertBuf: null as WebGpuBufferLike | null,
  webgpuVertCap: 0,
  wasmScratchCanvas: null as HTMLCanvasElement | null,
  thumbCanvas: null as HTMLCanvasElement | null,
  meshCache: new Map<string, ClothMesh>(),
};

const MAX_MESH_CACHE = 16;

function nowMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function normalizeZone(raw: string): string {
  const cleaned = String(raw || "flare-sleeve")
    .trim()
    .toLowerCase()
    .replace(/_/g, "-");
  return cleaned || "flare-sleeve";
}

function getFabricProfile(tier: Local3dRenderParams["fabricTier"]): FabricProfile {
  return FABRIC_PROFILES[tier] ?? FABRIC_PROFILES.slight;
}

function resolveWasmUrl(): string {
  const metaEnv = (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env;
  const base = metaEnv?.BASE_URL || "/app/";
  const normalizedBase = base.endsWith("/") ? base : `${base}/`;
  return `${normalizedBase}data/cloth_xpbd_5mm.wasm`;
}

/* ==================== ENGINE INITIALIZATION ==================== */

async function initWasmBackend(): Promise<boolean> {
  if (runtime.wasmReady && runtime.wasmExports) return true;
  if (typeof WebAssembly === "undefined" || typeof fetch === "undefined") return false;
  try {
    const url = resolveWasmUrl();
    const response = await fetch(url);
    if (!response.ok) return false;
    let instance: WebAssembly.Instance;
    if (typeof WebAssembly.instantiateStreaming === "function") {
      try {
        const streamed = await WebAssembly.instantiateStreaming(response.clone());
        instance = streamed.instance;
      } catch {
        const bytes = await response.arrayBuffer();
        const fallback = await WebAssembly.instantiate(bytes);
        instance = fallback.instance;
      }
    } else {
      const bytes = await response.arrayBuffer();
      const instantiated = await WebAssembly.instantiate(bytes);
      instance = instantiated.instance;
    }
    const exports = instance.exports as unknown as Partial<ClothWasmExports>;
    if (
      !exports.memory ||
      typeof exports.get_pos_ptr !== "function" ||
      typeof exports.get_strain_ptr !== "function" ||
      typeof exports.get_pinned_ptr !== "function" ||
      typeof exports.get_flags_ptr !== "function" ||
      typeof exports.get_rgba_ptr !== "function" ||
      typeof exports.get_metrics_ptr !== "function" ||
      typeof exports.get_max_verts !== "function" ||
      typeof exports.get_max_pixels !== "function" ||
      typeof exports.simulate_xpbd_5mm !== "function" ||
      typeof exports.render_rgba_zbuf !== "function"
    ) {
      return false;
    }
    runtime.wasmExports = exports as ClothWasmExports;
    runtime.wasmReady = true;
    return true;
  } catch {
    return false;
  }
}

async function initWebGpuBackend(): Promise<boolean> {
  if (runtime.webgpuReady && runtime.webgpuDevice) return true;
  if (typeof navigator === "undefined") return false;
  const gpu = (navigator as Navigator & { gpu?: WebGpuLike }).gpu;
  if (!gpu || typeof gpu.requestAdapter !== "function") return false;
  try {
    const adapter = await gpu.requestAdapter();
    if (!adapter) return false;
    const device = await adapter.requestDevice();
    if (!device) return false;
    const format = gpu.getPreferredCanvasFormat();
    const compMod = device.createShaderModule({ code: WGSL_XPBD_COMPUTE });
    const renMod = device.createShaderModule({ code: WGSL_RENDER });

    const predictPipe = device.createComputePipeline({
      layout: "auto",
      compute: { module: compMod, entryPoint: "xpbd_predict" },
    });
    const relaxPipe = device.createComputePipeline({
      layout: "auto",
      compute: { module: compMod, entryPoint: "xpbd_relax" },
    });
    const renderPipe = device.createRenderPipeline({
      layout: "auto",
      vertex: {
        module: renMod,
        entryPoint: "vs",
        buffers: [
          {
            arrayStride: 24,
            attributes: [
              { shaderLocation: 0, offset: 0, format: "float32x3" },
              { shaderLocation: 1, offset: 12, format: "float32x3" },
            ],
          },
        ],
      },
      fragment: {
        module: renMod,
        entryPoint: "fs",
        targets: [{ format }],
      },
      primitive: { topology: "triangle-list", cullMode: "none" },
      depthStencil: {
        format: "depth24plus",
        depthWriteEnabled: true,
        depthCompare: "less",
      },
    });

    runtime.webgpuDevice = device;
    runtime.webgpuFormat = format;
    runtime.webgpuPredictPipe = predictPipe;
    runtime.webgpuRelaxPipe = relaxPipe;
    runtime.webgpuRenderPipe = renderPipe;
    runtime.webgpuReady = true;

    if (device.lost && typeof device.lost.then === "function") {
      void device.lost.then(() => {
        runtime.webgpuReady = false;
        runtime.webgpuDevice = null;
        runtime.webgpuPredictPipe = null;
        runtime.webgpuRelaxPipe = null;
        runtime.webgpuRenderPipe = null;
        runtime.webgpuCamBuf = null;
        runtime.webgpuBindGroup = null;
        runtime.webgpuDepthTex = null;
        runtime.webgpuVertBuf = null;
        runtime.webgpuVertCap = 0;
      });
    }
    return true;
  } catch {
    return false;
  }
}

export async function initLocal3dEngine(): Promise<{
  backend: Local3dBackend;
  hasWebGpu: boolean;
  hasWasm: boolean;
}> {
  if (runtime.initialized) {
    const backend: Local3dBackend = runtime.webgpuReady
      ? "webgpu"
      : runtime.wasmReady
        ? "wasm"
        : "cpu";
    return {
      backend,
      hasWebGpu: runtime.webgpuReady,
      hasWasm: runtime.wasmReady,
    };
  }
  if (!runtime.initPromise) {
    runtime.initPromise = Promise.all([initWebGpuBackend(), initWasmBackend()]).then(
      ([hasWebGpu, hasWasm]) => {
        runtime.initialized = true;
        const backend: Local3dBackend = hasWebGpu ? "webgpu" : hasWasm ? "wasm" : "cpu";
        return { backend, hasWebGpu, hasWasm };
      },
    );
  }
  return runtime.initPromise;
}

/* ==================== PARAMETRIC & CUSTOM OUTLINE MESH BUILDER ==================== */

function solveWaveAmplitude(
  baseRadius: number,
  targetArcLen: number,
  waveCount: number,
): number {
  const minLen = 2 * Math.PI * baseRadius;
  if (targetArcLen <= minLen * 1.002) return 0;
  let lo = 0;
  let hi = baseRadius * 0.95;
  const samples = 180;
  const dTheta = (2 * Math.PI) / samples;
  for (let iter = 0; iter < 24; iter += 1) {
    const mid = (lo + hi) * 0.5;
    let len = 0;
    let px = baseRadius + mid;
    let pz = 0;
    for (let i = 1; i <= samples; i += 1) {
      const th = i * dTheta;
      const r = baseRadius + mid * Math.cos(waveCount * th);
      const x = r * Math.cos(th);
      const z = r * Math.sin(th);
      len += Math.hypot(x - px, z - pz);
      px = x;
      pz = z;
    }
    if (len < targetArcLen) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

function normalizeCustomOutline(
  raw: Array<[number, number]> | null | undefined,
): NormalizedOutline | null {
  if (!raw || raw.length < 3) return null;
  const clean: Array<[number, number]> = [];
  for (let i = 0; i < raw.length; i += 1) {
    const pt = raw[i];
    if (!pt || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) continue;
    if (
      clean.length === 0 ||
      Math.hypot(pt[0] - clean[clean.length - 1][0], pt[1] - clean[clean.length - 1][1]) > 1e-3
    ) {
      clean.push([pt[0], pt[1]]);
    }
  }
  if (clean.length < 3) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < clean.length; i += 1) {
    const [x, y] = clean[i];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  let w = maxX - minX;
  let h = maxY - minY;
  if (w < 0.5 || h < 0.5) return null;
  const scale = Math.max(w, h) > 140 ? 0.1 : 1.0;
  w *= scale;
  h *= scale;
  const ptsCm: Array<[number, number]> = clean.map(([x, y]) => [
    (x - minX) * scale,
    (y - minY) * scale,
  ]);
  return { wCm: w, hCm: h, ptsCm };
}

function scanlineBounds2D(
  pts: Array<[number, number]>,
  yVal: number,
  fallbackW: number,
): [number, number] {
  let minX = Infinity;
  let maxX = -Infinity;
  let hits = 0;
  const n = pts.length;
  for (let i = 0; i < n; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    if ((a[1] <= yVal && yVal <= b[1]) || (b[1] <= yVal && yVal <= a[1])) {
      const dy = b[1] - a[1];
      if (Math.abs(dy) > 1e-6) {
        const t = (yVal - a[1]) / dy;
        if (t >= 0 && t <= 1) {
          const x = a[0] + t * (b[0] - a[0]);
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          hits += 1;
        }
      }
    }
  }
  return hits >= 2 ? [minX, maxX] : [0, fallbackW];
}

function hashOutline(outline: Array<[number, number]> | null | undefined): string {
  if (!outline || outline.length < 3) return "";
  let h = 2166136261;
  const step = Math.max(1, Math.floor(outline.length / 32));
  for (let i = 0; i < outline.length; i += step) {
    const x = Math.round((outline[i][0] || 0) * 10);
    const y = Math.round((outline[i][1] || 0) * 10);
    h ^= x & 0xffff;
    h = Math.imul(h, 16777619);
    h ^= y & 0xffff;
    h = Math.imul(h, 16777619);
  }
  return `${outline.length}:${h >>> 0}`;
}

function computeMeanParticleSpacingMm(
  positions: Float32Array,
  nu: number,
  nv: number,
): number {
  const row = nu + 1;
  let sum = 0;
  let cnt = 0;
  for (let iv = 0; iv <= nv; iv += 1) {
    const base = iv * row;
    for (let iu = 0; iu <= nu; iu += 1) {
      const idx = base + iu;
      const p = idx * 3;
      const x0 = positions[p];
      const y0 = positions[p + 1];
      const z0 = positions[p + 2];
      if (iu < nu) {
        const q = p + 3;
        sum += Math.hypot(positions[q] - x0, positions[q + 1] - y0, positions[q + 2] - z0);
        cnt += 1;
      }
      if (iv < nv) {
        const q = (idx + row) * 3;
        sum += Math.hypot(positions[q] - x0, positions[q + 1] - y0, positions[q + 2] - z0);
        cnt += 1;
      }
    }
  }
  return cnt > 0 ? +((sum / cnt) * 10).toFixed(2) : 15.0;
}

function buildLocalMesh(
  rawZone: string,
  rawRatio: number,
  fabricTier: Local3dRenderParams["fabricTier"],
  mode: Local3dMode,
  customOutline: Array<[number, number]> | null | undefined,
): ClothMesh {
  const zone = normalizeZone(rawZone);
  const fabric = getFabricProfile(fabricTier);
  const hi = mode === "gpu-5mm";
  const val = Number.isFinite(rawRatio) ? clamp(rawRatio, 0.5, 4.5) : 2.0;
  const outline = normalizeCustomOutline(customOutline);

  // Dimensions sized so `(nu + 1) * (nv + 1) <= 6400` (`MAX_VERTS`) & `nu + 1 <= 160` (`MAX_COLS`)
  // while keeping particle spacing `<= 5.0 mm` in `gpu-5mm` mode and ~15 mm in `quick` mode.
  let nu = hi ? 96 : 36;
  let nv = hi ? 62 : 16;
  let wrapU = !OPEN_U_ZONES.has(zone);
  let elasticRatio = zone === "elastic-cuff" ? Math.max(1.3, val) : 0.0;
  let foldCount = 6;
  let flagFn: (u: number, v: number) => number = (_u, v) => (v > 0.94 ? 1 : 0);

  if (outline) {
    nu = hi ? 92 : 38;
    nv = hi ? 62 : 18;
    const isTube = zone !== "local-pleat";
    wrapU = isTube;
    const count = (nu + 1) * (nv + 1);
    const positions = new Float32Array(count * 3);
    const uvs = new Float32Array(count * 2);
    const flags = new Uint8Array(nu * nv);

    const scaleN = 30.0 / Math.max(outline.wCm, outline.hCm);
    const hS = outline.hCm * scaleN * (1 + fabric.dropPct / 100);

    if (isTube) {
      const rEst = Math.max(2.4, (outline.wCm * scaleN) / (2 * Math.PI));
      const isElastic = zone === "elastic-cuff";
      elasticRatio = isElastic ? Math.max(1.3, val) : 0.0;
      const waves =
        isElastic && hi
          ? 0
          : Math.max(4, Math.min(14, Math.round(4 + 3.0 * Math.max(0, val - 1))));
      foldCount = isElastic
        ? Math.round(14 + 4 * Math.max(1.3, val))
        : Math.max(4, waves);
      const rBotEst = rEst * (1 + Math.max(0, val - 1) * (0.36 + 0.24 * fabric.stiff));
      const ampBot =
        isElastic && hi
          ? 0
          : isElastic
            ? rEst * 0.12
            : solveWaveAmplitude(
                rBotEst,
                2 * Math.PI * rEst * Math.max(1, val),
                Math.max(4, waves),
              );
      flagFn = isElastic
        ? (_u, v) => (Math.abs(v - 0.82) < 0.045 ? 1 : 0)
        : (_u, v) => (v > 0.94 ? 1 : 0);

      for (let iv = 0; iv <= nv; iv += 1) {
        const v = iv / nv;
        const [xl, xr] = scanlineBounds2D(
          outline.ptsCm,
          outline.hCm * (1 - clamp(v, 0.005, 0.995)),
          outline.wCm,
        );
        const rLoc = Math.max(1.8, (Math.max(outline.wCm * 0.18, xr - xl) * scaleN) / (2 * Math.PI));
        const rBase =
          rLoc *
          (isElastic
            ? 1
            : 1 + Math.max(0, val - 1) * (0.34 + 0.24 * fabric.stiff) * Math.pow(v, 1.15));
        const amp = ampBot * Math.pow(v, 1.45);
        const y = (0.5 - v) * hS;
        for (let iu = 0; iu <= nu; iu += 1) {
          const u = iu / nu;
          const th = u * Math.PI * 2;
          const r = rBase + (waves > 0 ? amp * Math.cos(waves * th) : 0);
          const idx = iv * (nu + 1) + iu;
          positions[idx * 3] = r * Math.cos(th);
          positions[idx * 3 + 1] = y;
          positions[idx * 3 + 2] = r * Math.sin(th);
          uvs[idx * 2] = u;
          uvs[idx * 2 + 1] = v;
        }
      }
    } else {
      foldCount = 4;
      flagFn = (_u, v) => (v > 0.94 || v < 0.05 ? 1 : 0);
      const flare = Math.max(0, val - 1);
      for (let iv = 0; iv <= nv; iv += 1) {
        const v = iv / nv;
        const [xl, xr] = scanlineBounds2D(
          outline.ptsCm,
          outline.hCm * (1 - clamp(v, 0.005, 0.995)),
          outline.wCm,
        );
        const cxL = ((xl + xr) * 0.5 - outline.wCm * 0.5) * scaleN;
        const rw =
          Math.max(outline.wCm * 0.14, xr - xl) *
          scaleN *
          (1 + flare * 0.38 * Math.pow(v, 1.25));
        const y = (0.5 - v) * hS;
        for (let iu = 0; iu <= nu; iu += 1) {
          const u = iu / nu;
          const bx = cxL + (u - 0.5) * rw;
          const az = 3.6 * Math.cos((u - 0.5) * Math.PI * 0.86);
          const rip = flare * 1.45 * Math.pow(v, 1.45) * Math.cos(6 * Math.PI * u);
          const idx = iv * (nu + 1) + iu;
          positions[idx * 3] = bx;
          positions[idx * 3 + 1] = y;
          positions[idx * 3 + 2] = az + rip;
          uvs[idx * 2] = u;
          uvs[idx * 2 + 1] = v;
        }
      }
    }

    for (let iv = 0; iv < nv; iv += 1) {
      for (let iu = 0; iu < nu; iu += 1) {
        flags[iv * nu + iu] = flagFn(iu / nu, iv / nv);
      }
    }
    return {
      nu,
      nv,
      count,
      positions,
      uvs,
      flags,
      strain: null,
      wrapU,
      elasticRatio,
      foldCount,
      precisionMm: computeMeanParticleSpacingMm(positions, nu, nv),
      maxStrainPct: 0,
      fabric,
      mode,
      backend: "cpu",
      solveMs: 0,
    };
  }

  // Built-in parametric garment zones
  if (zone === "flare-sleeve" || zone === "elastic-cuff") {
    nu = hi ? 104 : 36;
    nv = hi ? 59 : 16;
  } else if (zone === "pleated-collar") {
    nu = hi ? 132 : 44;
    nv = hi ? 34 : 12;
  } else if (zone === "local-pleat") {
    nu = hi ? 96 : 44;
    nv = hi ? 60 : 16;
  } else if (zone === "hem-drape" || zone === "skirt-flare") {
    nu = hi ? 104 : 40;
    nv = hi ? 59 : 18;
  } else {
    nu = hi ? 96 : 36;
    nv = hi ? 60 : 16;
  }

  const count = (nu + 1) * (nv + 1);
  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const flags = new Uint8Array(nu * nv);

  if (zone === "flare-sleeve" || zone === "elastic-cuff") {
    const cTop = 27.0;
    const rTop = cTop / (2 * Math.PI);
    const len = 27.0 * (1 + fabric.dropPct * 0.004);
    let rBot: number;
    let waves: number;
    let ampBot: number;

    if (zone === "elastic-cuff" && hi) {
      rBot = rTop * (1.04 + (val - 1) * 0.12);
      waves = 0;
      ampBot = 0;
      foldCount = Math.round(14 + 4 * Math.max(1.3, val));
      flagFn = (_u, v) => (Math.abs(v - 0.82) < 0.042 ? 1 : 0);
    } else if (zone === "elastic-cuff") {
      rBot = rTop * 0.66;
      waves = 14;
      ampBot = rTop * 0.12;
      foldCount = 14;
      flagFn = (_u, v) => (Math.abs(v - 0.82) < 0.05 ? 1 : 0);
    } else {
      rBot = rTop * (1 + Math.max(0, val - 1) * (0.34 + 0.24 * fabric.stiff));
      waves = Math.max(4, Math.min(14, Math.round(4 + 3.0 * Math.max(0, val - 1))));
      ampBot = solveWaveAmplitude(rBot, cTop * Math.max(1.0, val), waves);
      foldCount = waves;
      flagFn = (_u, v) => (v > 0.94 ? 1 : 0);
    }

    for (let iv = 0; iv <= nv; iv += 1) {
      const v = iv / nv;
      const y = (0.5 - v) * len;
      const rBase = rTop + (rBot - rTop) * Math.pow(v, 1.15);
      const amp = ampBot * Math.pow(v, 1.48);
      for (let iu = 0; iu <= nu; iu += 1) {
        const u = iu / nu;
        const th = u * Math.PI * 2;
        const w = waves > 0 ? Math.cos(waves * th) : 0;
        const r = rBase + amp * w;
        const droop =
          zone === "elastic-cuff"
            ? 0
            : -amp * 0.24 * Math.abs(w) * (1 - fabric.stiff * 0.5);
        const idx = iv * (nu + 1) + iu;
        positions[idx * 3] = r * Math.cos(th);
        positions[idx * 3 + 1] = y + droop;
        positions[idx * 3 + 2] = r * Math.sin(th);
        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = v;
      }
    }
  } else if (zone === "pleated-collar") {
    const cNeck = 40.0;
    const rNeck = cNeck / (2 * Math.PI);
    const waves = Math.max(6, Math.min(18, Math.round(6 + 5.2 * Math.max(0, val - 1))));
    foldCount = waves;
    const rTop = rNeck * (1.07 + Math.max(0, val - 1) * 0.15 * fabric.stiff);
    const ampTop = solveWaveAmplitude(rTop, cNeck * Math.max(1.0, val), waves);
    flagFn = (_u, v) => (v < 0.08 ? 1 : 0);

    for (let iv = 0; iv <= nv; iv += 1) {
      const v = iv / nv;
      const y = (v - 0.42) * 13.5;
      const rBase = rNeck + (rTop - rNeck) * v;
      const amp = ampTop * Math.pow(v, 1.25);
      for (let iu = 0; iu <= nu; iu += 1) {
        const u = iu / nu;
        const th = u * Math.PI * 2;
        const w = Math.cos(waves * th);
        const r = rBase + amp * w;
        const ty = y - Math.pow(v, 1.8) * (1.2 - fabric.stiff) * 2.2 + amp * 0.15 * w;
        const idx = iv * (nu + 1) + iu;
        positions[idx * 3] = r * Math.cos(th);
        positions[idx * 3 + 1] = ty;
        positions[idx * 3 + 2] = r * Math.sin(th);
        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = v;
      }
    }
  } else if (zone === "local-pleat") {
    wrapU = false;
    const pleatCount = 4;
    foldCount = pleatCount;
    const panelW = 25.6;
    const panelH = 26.0 * (1 + fabric.dropPct * 0.003);
    const depth = val * 1.15;
    flagFn = (_u, v) => (v < 0.06 ? 1 : 0);

    for (let iv = 0; iv <= nv; iv += 1) {
      const v = iv / nv;
      const y = (0.5 - v) * panelH;
      const relax = 1 - v * (0.28 + (1 - fabric.stiff) * 0.35);
      const spread = 1 + v * (0.08 + val * 0.065) * (0.55 + 0.45 * fabric.stiff);
      for (let iu = 0; iu <= nu; iu += 1) {
        const u = iu / nu;
        const bx = (u - 0.5) * panelW * spread;
        const frac = u * pleatCount - Math.floor(u * pleatCount);
        const saw =
          Math.sin(frac * Math.PI * 2) * 0.55 + Math.sin(frac * Math.PI * 4) * 0.22;
        const zf = depth * relax * saw + Math.cos((u - 0.5) * Math.PI) * 1.8;
        const xs = -depth * 0.24 * relax * Math.cos(frac * Math.PI * 2);
        const idx = iv * (nu + 1) + iu;
        positions[idx * 3] = bx + xs;
        positions[idx * 3 + 1] = y;
        positions[idx * 3 + 2] = zf;
        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = v;
      }
    }
  } else {
    // hem-drape (and general flared skirt/drape fallback)
    const len = 24.0 * (1 + fabric.dropPct / 100);
    const rTop = 4.6;
    const rBot = rTop * (1 + Math.max(0, val - 1) * (0.48 + 0.38 * fabric.stiff));
    const waves = Math.max(5, Math.min(14, Math.round(5 + 3.3 * Math.max(0, val - 1))));
    foldCount = waves;
    const ampBot = solveWaveAmplitude(
      rBot,
      2 * Math.PI * rTop * (1 + Math.max(0, val - 1) * 1.12),
      waves,
    );
    flagFn = (_u, v) => (v > 0.94 ? 1 : 0);

    for (let iv = 0; iv <= nv; iv += 1) {
      const v = iv / nv;
      const y = 12.5 - v * len;
      const rBase = rTop + (rBot - rTop) * Math.pow(v, 1.08);
      const amp = ampBot * Math.pow(v, 1.42) * (0.72 + 0.28 * (1 - fabric.stiff));
      for (let iu = 0; iu <= nu; iu += 1) {
        const u = iu / nu;
        const th = u * Math.PI * 2;
        const w = Math.cos(waves * th);
        const r = rBase + amp * w;
        const idx = iv * (nu + 1) + iu;
        positions[idx * 3] = r * Math.cos(th);
        positions[idx * 3 + 1] = y;
        positions[idx * 3 + 2] = r * Math.sin(th);
        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = v;
      }
    }
  }

  for (let iv = 0; iv < nv; iv += 1) {
    for (let iu = 0; iu < nu; iu += 1) {
      flags[iv * nu + iu] = flagFn(iu / nu, iv / nv);
    }
  }

  return {
    nu,
    nv,
    count,
    positions,
    uvs,
    flags,
    strain: null,
    wrapU,
    elasticRatio,
    foldCount,
    precisionMm: computeMeanParticleSpacingMm(positions, nu, nv),
    maxStrainPct: 0,
    fabric,
    mode,
    backend: "cpu",
    solveMs: 0,
  };
}

/* ==================== 5MM XPBD SOLVERS (WEBGPU / RUST WASM / CPU) ==================== */

async function solveMeshWithWebGpu(mesh: ClothMesh): Promise<ClothMesh | null> {
  if (
    !runtime.webgpuReady ||
    !runtime.webgpuDevice ||
    !runtime.webgpuPredictPipe ||
    !runtime.webgpuRelaxPipe
  ) {
    return null;
  }
  const dev = runtime.webgpuDevice;
  const { nu, nv, count, positions, fabric, wrapU, elasticRatio } = mesh;
  const row = nu + 1;

  const posArr = new Float32Array(count * 4);
  const restU = new Float32Array(count);
  const restV = new Float32Array(count);
  const pinArr = new Uint32Array(count);

  let pdSum = 0;
  let pdCnt = 0;
  for (let iv = 0; iv <= nv; iv += 1) {
    const base = iv * row;
    for (let iu = 0; iu <= nu; iu += 1) {
      const i = base + iu;
      const p = i * 3;
      const x0 = positions[p];
      const y0 = positions[p + 1];
      const z0 = positions[p + 2];
      posArr[i * 4] = x0;
      posArr[i * 4 + 1] = y0;
      posArr[i * 4 + 2] = z0;
      posArr[i * 4 + 3] = 1.0;
      pinArr[i] = iv === 0 ? 1 : 0;

      if (iu < nu) {
        const q = p + 3;
        const d = Math.hypot(positions[q] - x0, positions[q + 1] - y0, positions[q + 2] - z0);
        restU[i] = d;
        pdSum += d;
        pdCnt += 1;
      }
      if (iv < nv) {
        const q = (i + row) * 3;
        const d = Math.hypot(positions[q] - x0, positions[q + 1] - y0, positions[q + 2] - z0);
        restV[i] = d;
        pdSum += d;
        pdCnt += 1;
      }
    }
  }

  const mkFloatBuf = (arr: Float32Array, usage: number): WebGpuBufferLike => {
    const buf = dev.createBuffer({
      size: Math.max(16, arr.byteLength),
      usage,
      mappedAtCreation: true,
    });
    new Float32Array(buf.getMappedRange()).set(arr);
    buf.unmap();
    return buf;
  };
  const mkUintBuf = (arr: Uint32Array, usage: number): WebGpuBufferLike => {
    const buf = dev.createBuffer({
      size: Math.max(16, arr.byteLength),
      usage,
      mappedAtCreation: true,
    });
    new Uint32Array(buf.getMappedRange()).set(arr);
    buf.unmap();
    return buf;
  };

  const storageRw =
    GPU_BUFFER_USAGE.STORAGE | GPU_BUFFER_USAGE.COPY_SRC | GPU_BUFFER_USAGE.COPY_DST;
  const bufPos = mkFloatBuf(posArr, storageRw);
  const bufPrev = mkFloatBuf(posArr, storageRw);
  // Seed the pinned row in both buffers. Each relaxation reads a stable set of neighbours.
  const bufRelaxed = mkFloatBuf(posArr, GPU_BUFFER_USAGE.STORAGE);
  const bufRU = mkFloatBuf(restU, GPU_BUFFER_USAGE.STORAGE);
  const bufRV = mkFloatBuf(restV, GPU_BUFFER_USAGE.STORAGE);
  const bufPin = mkUintBuf(pinArr, GPU_BUFFER_USAGE.STORAGE);
  const bufUni = dev.createBuffer({
    size: 48,
    usage: GPU_BUFFER_USAGE.UNIFORM | GPU_BUFFER_USAGE.COPY_DST,
  });
  const readBuf = dev.createBuffer({
    size: posArr.byteLength,
    usage: GPU_BUFFER_USAGE.COPY_DST | GPU_BUFFER_USAGE.MAP_READ,
  });

  dev.pushErrorScope("validation");
  let scopeOpen = true;
  try {
    // Automatic layouts include only the bindings used by that WGSL entry point.
    const bgPred = dev.createBindGroup({
      layout: runtime.webgpuPredictPipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: bufPos } },
        { binding: 1, resource: { buffer: bufPrev } },
        { binding: 4, resource: { buffer: bufPin } },
        { binding: 5, resource: { buffer: bufUni } },
      ],
    });
    const relaxLayout = runtime.webgpuRelaxPipe.getBindGroupLayout(0);
    const relaxGroup = (input: WebGpuBufferLike, output: WebGpuBufferLike) => dev.createBindGroup({
      layout: relaxLayout,
      entries: [
        { binding: 0, resource: { buffer: input } },
        { binding: 2, resource: { buffer: bufRU } },
        { binding: 3, resource: { buffer: bufRV } },
        { binding: 4, resource: { buffer: bufPin } },
        { binding: 5, resource: { buffer: bufUni } },
        { binding: 6, resource: { buffer: output } },
      ],
    });
    const relaxOut = relaxGroup(bufPos, bufRelaxed);
    const relaxBack = relaxGroup(bufRelaxed, bufPos);

    const gravity = 0.012 + (fabric.dropPct / 100) * 0.065;
    const substeps = 36;
    const wg = Math.ceil(count / 64);
    const uBuf = new ArrayBuffer(48);
    const u32 = new Uint32Array(uBuf);
    const f32 = new Float32Array(uBuf);
    const t0 = nowMs();

    for (let s = 0; s < substeps; s += 1) {
      u32[0] = nu;
      u32[1] = nv;
      u32[2] = wrapU ? 1 : 0;
      u32[3] = s;
      u32[4] = substeps;
      u32[5] = 0;
      u32[6] = 0;
      u32[7] = 0;
      f32[8] = gravity;
      f32[9] = fabric.stiff;
      f32[10] = elasticRatio;
      f32[11] = 0.72;
      dev.queue.writeBuffer(bufUni, 0, uBuf);

      const enc = dev.createCommandEncoder();
      const pass = enc.beginComputePass();
      pass.setPipeline(runtime.webgpuPredictPipe);
      pass.setBindGroup(0, bgPred);
      pass.dispatchWorkgroups(wg);
      pass.setPipeline(runtime.webgpuRelaxPipe);
      pass.setBindGroup(0, relaxOut);
      pass.dispatchWorkgroups(wg);
      pass.setBindGroup(0, relaxBack);
      pass.dispatchWorkgroups(wg);
      pass.end();
      dev.queue.submit([enc.finish()]);
    }

    const cpEnc = dev.createCommandEncoder();
    cpEnc.copyBufferToBuffer(bufPos, 0, readBuf, 0, posArr.byteLength);
    dev.queue.submit([cpEnc.finish()]);
    // Validation failures can leave the original cylinder in bufPos without throwing.
    // Pop before yielding so concurrent thumbnails cannot consume this scope.
    const validation = dev.popErrorScope();
    scopeOpen = false;
    if (await validation) return null;
    await readBuf.mapAsync(GPU_MAP_MODE.READ);
    const outArr = new Float32Array(readBuf.getMappedRange().slice(0));
    readBuf.unmap();
    const solveMs = nowMs() - t0;
    if (!outArr.every(Number.isFinite) || !outArr.some((value, i) => value !== posArr[i])) return null;

    const solvedPos = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      solvedPos[i * 3] = outArr[i * 4];
      solvedPos[i * 3 + 1] = outArr[i * 4 + 1];
      solvedPos[i * 3 + 2] = outArr[i * 4 + 2];
    }

    const strain = new Float32Array(count);
    let maxStrain = 0;
    for (let iv = 0; iv <= nv; iv += 1) {
      const base = iv * row;
      for (let iu = 0; iu < nu; iu += 1) {
        const idx = base + iu;
        const pa = idx * 3;
        const pb = pa + 3;
        const d = Math.hypot(
          solvedPos[pb] - solvedPos[pa],
          solvedPos[pb + 1] - solvedPos[pa + 1],
          solvedPos[pb + 2] - solvedPos[pa + 2],
        );
        const st = (Math.abs(d - restU[idx]) / Math.max(restU[idx], 1e-4)) * 100;
        strain[idx] = st;
        if (st > maxStrain) maxStrain = st;
      }
      strain[base + nu] = strain[base + nu - 1];
    }

    return {
      ...mesh,
      positions: solvedPos,
      strain,
      precisionMm: pdCnt > 0 ? +((pdSum / pdCnt) * 10).toFixed(2) : mesh.precisionMm,
      maxStrainPct: +maxStrain.toFixed(1),
      backend: "webgpu",
      solveMs: +solveMs.toFixed(2),
    };
  } catch {
    return null;
  } finally {
    if (scopeOpen) void dev.popErrorScope();
    bufPos.destroy();
    bufPrev.destroy();
    bufRelaxed.destroy();
    bufRU.destroy();
    bufRV.destroy();
    bufPin.destroy();
    bufUni.destroy();
    readBuf.destroy();
  }
}

function solveMeshWithWasm(mesh: ClothMesh): ClothMesh | null {
  if (!runtime.wasmReady || !runtime.wasmExports) return null;
  const ex = runtime.wasmExports;
  const { nu, nv, count, positions, flags, fabric, wrapU, elasticRatio } = mesh;
  if (count > ex.get_max_verts()) return null;

  const mem = ex.memory.buffer;
  const posView = new Float32Array(mem, ex.get_pos_ptr(), count * 3);
  posView.set(positions);

  const pinView = new Uint8Array(mem, ex.get_pinned_ptr(), count);
  const row = nu + 1;
  pinView.fill(0);
  for (let iu = 0; iu <= nu; iu += 1) {
    pinView[iu] = 1;
  }

  const gravity = 0.012 + (fabric.dropPct / 100) * 0.065;
  const t0 = nowMs();
  const solvedCount = ex.simulate_xpbd_5mm(
    nu,
    nv,
    wrapU ? 1 : 0,
    36,
    gravity,
    fabric.stiff,
    elasticRatio,
    0.72,
  );
  const solveMs = nowMs() - t0;
  if (solvedCount !== count) return null;

  const flgView = new Uint8Array(mem, ex.get_flags_ptr(), flags.length);
  flgView.set(flags);

  const metView = new Float32Array(mem, ex.get_metrics_ptr(), 4);
  const strainView = new Float32Array(mem, ex.get_strain_ptr(), count);

  const solvedPos = new Float32Array(count * 3);
  solvedPos.set(posView);
  const strain = new Float32Array(count);
  strain.set(strainView);
  for (let iv = 0; iv <= nv; iv += 1) {
    const base = iv * row;
    strain[base + nu] = strain[base + nu - 1];
  }

  return {
    ...mesh,
    positions: solvedPos,
    strain,
    precisionMm: +(metView[0] > 0 ? metView[0] : mesh.precisionMm).toFixed(2),
    maxStrainPct: +metView[1].toFixed(1),
    backend: "wasm",
    solveMs: +solveMs.toFixed(2),
  };
}

function solveMeshWithCpu5mm(mesh: ClothMesh): ClothMesh {
  const { nu, nv, count, positions, fabric, wrapU, elasticRatio } = mesh;
  const row = nu + 1;
  const pos = new Float32Array(positions);
  const prev = new Float32Array(positions);
  const restU = new Float32Array(count);
  const restV = new Float32Array(count);
  const pinned = new Uint8Array(count);
  for (let iu = 0; iu <= nu; iu += 1) pinned[iu] = 1;

  let pdSum = 0;
  let pdCnt = 0;
  for (let iv = 0; iv <= nv; iv += 1) {
    const base = iv * row;
    for (let iu = 0; iu <= nu; iu += 1) {
      const idx = base + iu;
      const p = idx * 3;
      const x0 = pos[p];
      const y0 = pos[p + 1];
      const z0 = pos[p + 2];
      if (iu < nu) {
        const q = p + 3;
        const d = Math.hypot(pos[q] - x0, pos[q + 1] - y0, pos[q + 2] - z0);
        restU[idx] = d;
        pdSum += d;
        pdCnt += 1;
      }
      if (iv < nv) {
        const q = (idx + row) * 3;
        const d = Math.hypot(pos[q] - x0, pos[q + 1] - y0, pos[q + 2] - z0);
        restV[idx] = d;
        pdSum += d;
        pdCnt += 1;
      }
    }
  }

  const solveDist = (a: number, b: number, rest: number, k: number): void => {
    const pa = a * 3;
    const pb = b * 3;
    const dx = pos[pb] - pos[pa];
    const dy = pos[pb + 1] - pos[pa + 1];
    const dz = pos[pb + 2] - pos[pa + 2];
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < 1e-10) return;
    const d = Math.sqrt(d2);
    const pinA = pinned[a];
    const pinB = pinned[b];
    if (pinA && pinB) return;
    const diff = ((d - rest) / d) * k;
    if (!pinA && !pinB) {
      const h = diff * 0.5;
      pos[pa] += dx * h;
      pos[pa + 1] += dy * h;
      pos[pa + 2] += dz * h;
      pos[pb] -= dx * h;
      pos[pb + 1] -= dy * h;
      pos[pb + 2] -= dz * h;
    } else if (!pinA) {
      pos[pa] += dx * diff;
      pos[pa + 1] += dy * diff;
      pos[pa + 2] += dz * diff;
    } else {
      pos[pb] -= dx * diff;
      pos[pb + 1] -= dy * diff;
      pos[pb + 2] -= dz * diff;
    }
  };

  const hasElastic = elasticRatio > 0.01;
  const waveLut = new Float32Array(nu + 1);
  if (hasElastic) {
    const freq = 14.0 + 4.0 * elasticRatio;
    for (let iu = 0; iu <= nu; iu += 1) {
      waveLut[iu] = Math.sin((iu / nu) * Math.PI * 2 * freq);
    }
  }

  const gravity = 0.012 + (fabric.dropPct / 100) * 0.065;
  const steps = 36;
  const stepScale = 90.0 / steps;
  const structK = Math.min(0.95, 0.62 + 0.3 * fabric.stiff);
  const bendK = 0.16 + 0.32 * fabric.stiff;
  const vStretch = 1.0 + (1.0 - fabric.stiff) * 0.045;
  const erPos = Math.max(0, elasticRatio - 1.0);
  const wristR = 2.85 + 0.75 / Math.max(elasticRatio, 1.1);
  const t0 = nowMs();

  for (let step = 0; step < steps; step += 1) {
    const ramp = (step + 1) / steps;
    for (let iv = 0; iv <= nv; iv += 1) {
      const v = iv / nv;
      const gv = gravity * v * stepScale * 0.55;
      const base = iv * row;
      const distBand = Math.abs(v - 0.82);
      const zoneId =
        !hasElastic || v < 0.48 ? 0 : distBand < 0.08 ? 1 : v < 0.74 ? 2 : 3;
      const bandK = 1.0 - distBand * 12.5;
      const puffBell = zoneId === 2 ? Math.sin(((v - 0.48) / 0.26) * Math.PI) : 0;
      const frillT = (v - 0.88) / 0.12;

      for (let iu = 0; iu <= nu; iu += 1) {
        const i = base + iu;
        if (pinned[i]) continue;
        const p = i * 3;
        const cx = pos[p];
        const cy = pos[p + 1];
        const cz = pos[p + 2];
        const vx = (cx - prev[p]) * 0.84;
        const vy = (cy - prev[p + 1]) * 0.84;
        const vz = (cz - prev[p + 2]) * 0.84;
        prev[p] = cx;
        prev[p + 1] = cy;
        prev[p + 2] = cz;
        let nx = cx + vx;
        const ny = cy + vy - gv;
        let nz = cz + vz;

        if (zoneId !== 0) {
          const rad = Math.hypot(nx, nz);
          if (rad > 0.2) {
            const invR = 1.0 / rad;
            const wv = waveLut[iu];
            let delta = 0;
            if (zoneId === 1) {
              const targetR = wristR + wv * (0.28 + 0.14 * erPos) * bandK;
              delta = (targetR - rad) * Math.min(0.28 * bandK * ramp, 0.65);
            } else if (zoneId === 2) {
              const targetPuff =
                5.05 + (0.95 + 0.55 * erPos) * puffBell + wv * 0.16 * puffBell;
              delta = (targetPuff - rad) * Math.min(0.18 * puffBell * ramp, 0.45);
            } else {
              const frillR =
                3.55 + frillT * (1.25 + 0.45 * erPos) + wv * (0.55 * frillT);
              delta = (frillR - rad) * Math.min(0.24 * ramp, 0.55);
            }
            nx += nx * invR * delta;
            nz += nz * invR * delta;
          }
        }
        pos[p] = nx;
        pos[p + 1] = ny;
        pos[p + 2] = nz;
      }
    }

    for (let iv = 0; iv <= nv; iv += 1) {
      const v = iv / nv;
      const base = iv * row;
      const uScale =
        hasElastic && Math.abs(v - 0.82) < 0.08
          ? 1.0 - 0.36 * (1.0 - Math.abs(v - 0.82) * 12.5) * ramp
          : 1.0;
      for (let iu = 0; iu < nu; iu += 1) {
        const idx = base + iu;
        solveDist(idx, idx + 1, restU[idx] * uScale, structK);
      }
      if (wrapU) {
        const a = base * 3;
        const b = (base + nu) * 3;
        const mx = 0.5 * (pos[a] + pos[b]);
        const my = 0.5 * (pos[a + 1] + pos[b + 1]);
        const mz = 0.5 * (pos[a + 2] + pos[b + 2]);
        pos[a] = mx;
        pos[a + 1] = my;
        pos[a + 2] = mz;
        pos[b] = mx;
        pos[b + 1] = my;
        pos[b + 2] = mz;
      }
    }
    for (let iv = 0; iv < nv; iv += 1) {
      const base = iv * row;
      for (let iu = 0; iu <= nu; iu += 1) {
        const idx = base + iu;
        solveDist(idx, idx + row, restV[idx] * vStretch, structK);
      }
    }
    if ((step & 1) === 0) {
      for (let iv = 0; iv <= nv; iv += 1) {
        const base = iv * row;
        for (let iu = 0; iu < nu - 1; iu += 1) {
          const idx = base + iu;
          solveDist(idx, idx + 2, (restU[idx] + restU[idx + 1]) * 0.985, bendK);
        }
      }
    }
  }

  const solveMs = nowMs() - t0;
  const strain = new Float32Array(count);
  let maxStrain = 0;
  for (let iv = 0; iv <= nv; iv += 1) {
    const base = iv * row;
    for (let iu = 0; iu < nu; iu += 1) {
      const idx = base + iu;
      const pa = idx * 3;
      const pb = pa + 3;
      const d = Math.hypot(
        pos[pb] - pos[pa],
        pos[pb + 1] - pos[pa + 1],
        pos[pb + 2] - pos[pa + 2],
      );
      const st = (Math.abs(d - restU[idx]) / Math.max(restU[idx], 1e-4)) * 100;
      strain[idx] = st;
      if (st > maxStrain) maxStrain = st;
    }
    strain[base + nu] = strain[base + nu - 1];
  }

  return {
    ...mesh,
    positions: pos,
    strain,
    precisionMm: pdCnt > 0 ? +((pdSum / pdCnt) * 10).toFixed(2) : mesh.precisionMm,
    maxStrainPct: +maxStrain.toFixed(1),
    backend: "cpu",
    solveMs: +solveMs.toFixed(2),
  };
}

async function resolveSimulatedMesh(params: Local3dRenderParams): Promise<ClothMesh> {
  const zone = normalizeZone(params.zone);
  const ratioKey = Number.isFinite(params.ratio) ? params.ratio.toFixed(3) : "2.000";
  const outlineKey = hashOutline(params.customOutline);
  const cacheKey = `${zone}|${ratioKey}|${params.fabricTier}|${params.mode}|${outlineKey}`;
  const cached = runtime.meshCache.get(cacheKey);
  if (cached) {
    // Keep LRU order fresh
    runtime.meshCache.delete(cacheKey);
    runtime.meshCache.set(cacheKey, cached);
    return cached;
  }

  const tBuild0 = nowMs();
  const rawMesh = buildLocalMesh(
    zone,
    params.ratio,
    params.fabricTier,
    params.mode,
    params.customOutline,
  );
  const buildMs = nowMs() - tBuild0;

  let solved: ClothMesh;
  if (params.mode === "quick") {
    // Estimate lightweight geometry strain so showStrain still displays informative feedback
    const estStrain = new Float32Array(rawMesh.count);
    let maxS = 0;
    const baseS =
      zone === "elastic-cuff"
        ? 18 + Math.max(0, params.ratio - 1.3) * 10
        : Math.max(0, params.ratio - 1.2) * 5.2;
    for (let i = 0; i < rawMesh.count; i += 1) {
      const v = rawMesh.uvs[i * 2 + 1];
      const s =
        zone === "elastic-cuff"
          ? baseS * Math.exp(-Math.pow((v - 0.82) / 0.12, 2))
          : baseS * (0.25 + 0.75 * v);
      estStrain[i] = s;
      if (s > maxS) maxS = s;
    }
    solved = {
      ...rawMesh,
      strain: estStrain,
      maxStrainPct: +maxS.toFixed(1),
      backend: "cpu",
      solveMs: +buildMs.toFixed(2),
    };
  } else {
    await initLocal3dEngine();
    let res: ClothMesh | null = null;
    if (runtime.webgpuReady) {
      res = await solveMeshWithWebGpu(rawMesh);
    }
    if (!res && runtime.wasmReady) {
      res = solveMeshWithWasm(rawMesh);
    }
    solved = res ?? solveMeshWithCpu5mm(rawMesh);
  }

  if (runtime.meshCache.size >= MAX_MESH_CACHE) {
    const oldest = runtime.meshCache.keys().next().value;
    if (oldest !== undefined) runtime.meshCache.delete(oldest);
  }
  runtime.meshCache.set(cacheKey, solved);
  return solved;
}

/* ==================== STUDIO SHADING, FOLD AO & STRAIN PALETTE ==================== */

/**
 * Official CLO3D-inspired calm-to-warning strain ramp:
 *   0% -> 5% : soft sage/teal (#4e9a8e -> #82bca6)
 *   5% -> 14%: warm amber (#e5a93c)
 *  14% -> 26%+: crisp vermilion (#d9381e)
 */
function sampleStrainColor(strainPct: number): [number, number, number] {
  const s = clamp(strainPct, 0, 28);
  if (s <= 5) {
    const t = s / 5;
    return [
      78 + (130 - 78) * t,
      154 + (188 - 154) * t,
      142 + (166 - 142) * t,
    ];
  }
  if (s <= 14) {
    const t = (s - 5) / 9;
    return [
      130 + (229 - 130) * t,
      188 + (169 - 188) * t,
      166 + (60 - 166) * t,
    ];
  }
  const t = clamp((s - 14) / 12, 0, 1);
  return [
    229 + (217 - 229) * t,
    169 + (56 - 169) * t,
    60 + (30 - 60) * t,
  ];
}

/**
 * Computes subtle fold ambient occlusion per vertex from local curvature along u.
 * Valleys in pleats, flare waves, and elastic gathers darken gently (0.80..1.03)
 * so architectural cloth structure reads crisply in thumbnails and hero stage.
 */
function computeVertexFoldAo(mesh: ClothMesh): Float32Array {
  const { nu, nv, count, positions, wrapU } = mesh;
  const row = nu + 1;
  const ao = new Float32Array(count);
  ao.fill(1.0);

  for (let iv = 0; iv <= nv; iv += 1) {
    const base = iv * row;
    for (let iu = 0; iu <= nu; iu += 1) {
      const idx = base + iu;
      const prevU = iu > 0 ? iu - 1 : wrapU ? nu - 1 : 0;
      const nextU = iu < nu ? iu + 1 : wrapU ? 1 : nu;
      const p0 = idx * 3;
      const pl = (base + prevU) * 3;
      const pr = (base + nextU) * 3;

      const cx = positions[p0];
      const cz = positions[p0 + 2];
      const mx = 0.5 * (positions[pl] + positions[pr]);
      const mz = 0.5 * (positions[pl + 2] + positions[pr + 2]);

      let concavity = 0;
      if (wrapU) {
        const rCur = Math.hypot(cx, cz);
        const rMid = Math.hypot(mx, mz);
        // Positive when vertex sits deeper inside a fold trough than its neighbors
        concavity = clamp((rMid - rCur) * 1.45, -0.18, 0.42);
      } else {
        concavity = clamp((mz - cz) * 0.72, -0.14, 0.36);
      }
      ao[idx] = clamp(1.0 - concavity * 0.52, 0.76, 1.04);
    }
  }
  return ao;
}

function paintStudioBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  shadowCx: number,
  shadowY: number,
  shadowRx: number,
): void {
  // Warm alabaster studio sweep (#f6f4ef base)
  ctx.fillStyle = STUDIO_BG_HEX;
  ctx.fillRect(0, 0, w, h);

  const bgGrad = ctx.createRadialGradient(
    w * 0.48,
    h * 0.24,
    Math.min(w, h) * 0.05,
    w * 0.5,
    h * 0.52,
    Math.max(w, h) * 0.78,
  );
  bgGrad.addColorStop(0, STUDIO_BG_TOP);
  bgGrad.addColorStop(0.58, STUDIO_BG_HEX);
  bgGrad.addColorStop(1, STUDIO_BG_EDGE);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Soft studio ground contact shadow
  const clampedY = clamp(shadowY, h * 0.58, h - Math.max(8, h * 0.05));
  const rx = Math.max(12, Math.min(w * 0.36, shadowRx));
  const ry = Math.max(4, rx * 0.22);
  const shGrad = ctx.createRadialGradient(shadowCx, clampedY, 2, shadowCx, clampedY, rx);
  shGrad.addColorStop(0, "rgba(44, 37, 29, 0.13)");
  shGrad.addColorStop(0.55, "rgba(44, 37, 29, 0.05)");
  shGrad.addColorStop(1, "rgba(44, 37, 29, 0)");
  ctx.fillStyle = shGrad;
  ctx.beginPath();
  ctx.ellipse(shadowCx, clampedY, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

interface ProjectedBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  midX: number;
  midY: number;
  spanX: number;
  spanY: number;
  cosY: number;
  sinY: number;
  cosP: number;
  sinP: number;
}

function computeCameraBounds(
  mesh: ClothMesh,
  yaw: number,
  pitch: number,
): ProjectedBounds {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const pos = mesh.positions;
  for (let i = 0; i < mesh.count; i += 1) {
    const p = i * 3;
    const vx = pos[p];
    const vy = pos[p + 1];
    const vz = pos[p + 2];
    const rx = vx * cosY - vz * sinY;
    const rz0 = vx * sinY + vz * cosY;
    const ry = vy * cosP - rz0 * sinP;
    if (rx < minX) minX = rx;
    if (rx > maxX) maxX = rx;
    if (ry < minY) minY = ry;
    if (ry > maxY) maxY = ry;
  }
  return {
    minX,
    maxX,
    minY,
    maxY,
    midX: 0.5 * (minX + maxX),
    midY: 0.5 * (minY + maxY),
    spanX: Math.max(1, maxX - minX),
    spanY: Math.max(1, maxY - minY),
    cosY,
    sinY,
    cosP,
    sinP,
  };
}

function shadeStudioQuadRgb(
  nx: number,
  ny: number,
  nz: number,
  isFront: boolean,
  flag: number,
  ao: number,
  fabric: FabricProfile,
  showStrain: boolean,
  strainVal: number,
  escalated: boolean,
): [number, number, number] {
  const lnx = isFront ? nx : -nx;
  const lny = isFront ? ny : -ny;
  const lnz = isFront ? nz : -nz;

  // Soft 3-point architectural studio lighting (warm key, cool fill, crisp rim)
  const dKey = Math.max(0, lnx * -0.46 + lny * 0.66 + lnz * 0.59);
  const dFill = Math.max(0, lnx * 0.58 + lny * -0.18 + lnz * 0.48);
  const dRim = Math.max(0, lnx * 0.08 + lny * 0.42 + lnz * -0.9);
  const sheen = Math.pow(Math.max(0, lnz * 0.8 + lny * 0.42), 10) * 0.09;
  const lum = clamp((0.46 + dKey * 0.54 + dFill * 0.17 + dRim * 0.13 + sheen) * ao, 0.34, 1.12);

  let r: number;
  let g: number;
  let b: number;

  if (showStrain) {
    const [sr, sg, sb] = sampleStrainColor(strainVal);
    // Slightly mute backfaces so front/inside silhouette stays legible in strain view
    const backMul = isFront ? 1.0 : 0.86;
    r = sr * backMul;
    g = sg * backMul;
    b = sb * backMul;
  } else if (flag === 1) {
    if (escalated) {
      r = 216;
      g = 158;
      b = 148;
    } else {
      r = 166;
      g = 182;
      b = 204;
    }
  } else if (isFront) {
    r = fabric.frontRgb[0];
    g = fabric.frontRgb[1];
    b = fabric.frontRgb[2];
  } else {
    r = fabric.backRgb[0];
    g = fabric.backRgb[1];
    b = fabric.backRgb[2];
  }

  return [
    Math.min(255, Math.round(r * lum)),
    Math.min(255, Math.round(g * lum)),
    Math.min(255, Math.round(b * lum)),
  ];
}

/* ==================== RENDER BACKENDS (WEBGPU / WASM ZBUF / 2D CANVAS) ==================== */

function renderMeshWithWebGpuComposite(
  targetCtx: CanvasRenderingContext2D,
  w: number,
  h: number,
  mesh: ClothMesh,
  bounds: ProjectedBounds,
  showStrain: boolean,
  escalated: boolean,
  compact: boolean,
): boolean {
  if (!runtime.webgpuReady || !runtime.webgpuDevice || !runtime.webgpuRenderPipe) {
    return false;
  }
  if (typeof document === "undefined") return false;

  try {
    const dev = runtime.webgpuDevice;
    if (!runtime.webgpuCanvas) {
      runtime.webgpuCanvas = document.createElement("canvas");
    }
    const gpuCanvas = runtime.webgpuCanvas;
    if (gpuCanvas.width !== w || gpuCanvas.height !== h) {
      gpuCanvas.width = w;
      gpuCanvas.height = h;
    }
    const gpuCtx = gpuCanvas.getContext("webgpu") as unknown as WebGpuCanvasContextLike | null;
    if (!gpuCtx) return false;
    gpuCtx.configure({
      device: dev,
      format: runtime.webgpuFormat,
      alphaMode: "premultiplied",
    });

    const fillFrac = compact ? 0.66 : 0.74;
    const aspect = w / h;
    const clipSpan = fillFrac * 2.0;
    const s = Math.min((clipSpan * aspect) / bounds.spanX, clipSpan / bounds.spanY);
    const scaleX = s / aspect;
    const scaleY = s;

    const { nu, nv, positions, flags, strain, fabric } = mesh;
    const row = nu + 1;
    const ao = computeVertexFoldAo(mesh);
    const quadCount = nu * nv;
    const triFloats = new Float32Array(quadCount * 6 * 6);
    let ptr = 0;

    for (let iv = 0; iv < nv; iv += 1) {
      const base = iv * row;
      for (let iu = 0; iu < nu; iu += 1) {
        const ia = base + iu;
        const ib = ia + 1;
        const ic = ia + row + 1;
        const id = ia + row;
        const pa = ia * 3;
        const pb = ib * 3;
        const pc = ic * 3;
        const pd = id * 3;

        const ux = positions[pb] - positions[pa];
        const uy = positions[pb + 1] - positions[pa + 1];
        const uz = positions[pb + 2] - positions[pa + 2];
        const vx = positions[pd] - positions[pa];
        const vy = positions[pd + 1] - positions[pa + 1];
        const vz = positions[pd + 2] - positions[pa + 2];

        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl;
        ny /= nl;
        nz /= nl;

        const vnx = nx * bounds.cosY - nz * bounds.sinY;
        const vnz0 = nx * bounds.sinY + nz * bounds.cosY;
        const vny = ny * bounds.cosP - vnz0 * bounds.sinP;
        const vnz = ny * bounds.sinP + vnz0 * bounds.cosP;
        const isFront = vnz >= 0;

        const flag = flags[iv * nu + iu];
        const avgAo = 0.25 * (ao[ia] + ao[ib] + ao[ic] + ao[id]);
        const st = strain ? strain[ia] : 0;
        const [r, g, b] = shadeStudioQuadRgb(
          vnx,
          vny,
          vnz,
          isFront,
          flag,
          avgAo,
          fabric,
          showStrain,
          st,
          escalated,
        );
        const cr = r / 255;
        const cg = g / 255;
        const cb = b / 255;

        const indices = [pa, pb, pc, pa, pc, pd];
        for (let k = 0; k < 6; k += 1) {
          const p = indices[k];
          triFloats[ptr++] = positions[p];
          triFloats[ptr++] = positions[p + 1];
          triFloats[ptr++] = positions[p + 2];
          triFloats[ptr++] = cr;
          triFloats[ptr++] = cg;
          triFloats[ptr++] = cb;
        }
      }
    }

    if (!runtime.webgpuVertBuf || runtime.webgpuVertCap < triFloats.byteLength) {
      if (runtime.webgpuVertBuf) runtime.webgpuVertBuf.destroy();
      runtime.webgpuVertCap = Math.max(triFloats.byteLength, 65536);
      runtime.webgpuVertBuf = dev.createBuffer({
        size: runtime.webgpuVertCap,
        usage: GPU_BUFFER_USAGE.VERTEX | GPU_BUFFER_USAGE.COPY_DST,
      });
    }
    dev.queue.writeBuffer(runtime.webgpuVertBuf, 0, triFloats);

    if (!runtime.webgpuCamBuf || !runtime.webgpuBindGroup) {
      runtime.webgpuCamBuf = dev.createBuffer({
        size: 32,
        usage: GPU_BUFFER_USAGE.UNIFORM | GPU_BUFFER_USAGE.COPY_DST,
      });
      runtime.webgpuBindGroup = dev.createBindGroup({
        layout: runtime.webgpuRenderPipe.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: { buffer: runtime.webgpuCamBuf } }],
      });
    }
    const camData = new Float32Array([
      scaleX,
      scaleY,
      bounds.midX,
      bounds.midY,
      bounds.cosY,
      bounds.sinY,
      bounds.cosP,
      bounds.sinP,
    ]);
    dev.queue.writeBuffer(runtime.webgpuCamBuf, 0, camData);

    if (
      !runtime.webgpuDepthTex ||
      runtime.webgpuDepthW !== w ||
      runtime.webgpuDepthH !== h
    ) {
      if (runtime.webgpuDepthTex) runtime.webgpuDepthTex.destroy();
      runtime.webgpuDepthTex = dev.createTexture({
        size: [w, h],
        format: "depth24plus",
        usage: GPU_TEXTURE_USAGE.RENDER_ATTACHMENT,
      });
      runtime.webgpuDepthW = w;
      runtime.webgpuDepthH = h;
    }

    const enc = dev.createCommandEncoder();
    const pass = enc.beginRenderPass({
      colorAttachments: [
        {
          view: gpuCtx.getCurrentTexture().createView(),
          loadOp: "clear",
          storeOp: "store",
          clearValue: { r: 0, g: 0, b: 0, a: 0 },
        },
      ],
      depthStencilAttachment: {
        view: runtime.webgpuDepthTex.createView(),
        depthClearValue: 1.0,
        depthLoadOp: "clear",
        depthStoreOp: "store",
      },
    });
    pass.setPipeline(runtime.webgpuRenderPipe);
    pass.setBindGroup(0, runtime.webgpuBindGroup);
    pass.setVertexBuffer(0, runtime.webgpuVertBuf);
    pass.draw(quadCount * 6);
    pass.end();
    dev.queue.submit([enc.finish()]);

    const shadowY = h * 0.5 + bounds.spanY * 0.5 * (scaleY * h * 0.5) + h * 0.03;
    const shadowRx = Math.min(w * 0.34, bounds.spanX * 0.5 * (scaleX * w * 0.5) * 0.85);
    paintStudioBackdrop(targetCtx, w, h, w * 0.5, shadowY, shadowRx);
    targetCtx.drawImage(gpuCanvas, 0, 0, w, h);
    return true;
  } catch {
    return false;
  }
}

function renderMeshWithWasmZBufComposite(
  targetCtx: CanvasRenderingContext2D,
  w: number,
  h: number,
  mesh: ClothMesh,
  bounds: ProjectedBounds,
  escalated: boolean,
  compact: boolean,
): boolean {
  if (!runtime.wasmReady || !runtime.wasmExports) return false;
  if (typeof document === "undefined") return false;
  const ex = runtime.wasmExports;
  if (mesh.count > ex.get_max_verts()) return false;

  // Fit inside WASM's MAX_PIXELS (960 x 640 = 614,400) while preserving exact aspect ratio
  let rw = Math.max(64, Math.round(w));
  let rh = Math.max(64, Math.round(h));
  const maxPix = ex.get_max_pixels();
  if (rw > 960 || rh > 640 || rw * rh > maxPix) {
    const scaleDown = Math.min(960 / rw, 640 / rh, Math.sqrt(maxPix / (rw * rh)));
    rw = Math.max(64, Math.floor(rw * scaleDown));
    rh = Math.max(64, Math.floor(rh * scaleDown));
  }

  const mem = ex.memory.buffer;
  const posView = new Float32Array(mem, ex.get_pos_ptr(), mesh.count * 3);
  posView.set(mesh.positions);
  const flgView = new Uint8Array(mem, ex.get_flags_ptr(), mesh.flags.length);
  flgView.set(mesh.flags);
  if (mesh.strain) {
    const stView = new Float32Array(mem, ex.get_strain_ptr(), mesh.count);
    stView.set(mesh.strain);
  }

  const fillFrac = compact ? 0.66 : 0.74;
  const frontRgb = escalated ? [232, 218, 214] : mesh.fabric.frontRgb;
  const backRgb = escalated ? [206, 190, 186] : mesh.fabric.backRgb;

  const npix = ex.render_rgba_zbuf(
    rw,
    rh,
    mesh.nu,
    mesh.nv,
    bounds.cosY,
    bounds.sinY,
    bounds.cosP,
    bounds.sinP,
    1.0,
    fillFrac,
    frontRgb[0],
    frontRgb[1],
    frontRgb[2],
    backRgb[0],
    backRgb[1],
    backRgb[2],
    escalated ? 1 : 0,
    0,
  );
  if (!npix) return false;

  if (!runtime.wasmScratchCanvas) {
    runtime.wasmScratchCanvas = document.createElement("canvas");
  }
  const scratch = runtime.wasmScratchCanvas;
  if (scratch.width !== rw || scratch.height !== rh) {
    scratch.width = rw;
    scratch.height = rh;
  }
  const sCtx = scratch.getContext("2d");
  if (!sCtx) return false;
  // Copy linear-memory RGBA view into a standalone Uint8ClampedArray for ImageData safety
  const rgbaSlice = new Uint8ClampedArray(
    new Uint8Array(mem, ex.get_rgba_ptr(), rw * rh * 4),
  );
  sCtx.putImageData(new ImageData(rgbaSlice, rw, rh), 0, 0);

  const scale = Math.min((w * fillFrac) / bounds.spanX, (h * fillFrac) / bounds.spanY);
  const shadowY = h * 0.49 + bounds.spanY * 0.5 * scale + h * 0.035;
  const shadowRx = Math.min(w * 0.34, bounds.spanX * 0.5 * scale * 0.85);
  paintStudioBackdrop(targetCtx, w, h, w * 0.5, shadowY, shadowRx);
  targetCtx.drawImage(scratch, 0, 0, w, h);
  return true;
}

function renderMeshWithSoftware2D(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  mesh: ClothMesh,
  bounds: ProjectedBounds,
  showStrain: boolean,
  escalated: boolean,
  compact: boolean,
): void {
  const { nu, nv, count, positions, flags, strain, fabric } = mesh;
  const row = nu + 1;
  const fillFrac = compact ? 0.66 : 0.74;
  const scale = Math.min((w * fillFrac) / bounds.spanX, (h * fillFrac) / bounds.spanY);
  const cx = w * 0.5;
  const cy = h * 0.49;
  const fov = 96;

  const rotX = new Float32Array(count);
  const rotY = new Float32Array(count);
  const rotZ = new Float32Array(count);
  const projX = new Float32Array(count);
  const projY = new Float32Array(count);
  let maxSy = 0;

  for (let i = 0; i < count; i += 1) {
    const p = i * 3;
    const vx = positions[p];
    const vy = positions[p + 1];
    const vz = positions[p + 2];
    const rx = vx * bounds.cosY - vz * bounds.sinY;
    const rz0 = vx * bounds.sinY + vz * bounds.cosY;
    const ry = vy * bounds.cosP - rz0 * bounds.sinP;
    const rz = vy * bounds.sinP + rz0 * bounds.cosP;
    rotX[i] = rx;
    rotY[i] = ry;
    rotZ[i] = rz;
    const persp = fov / Math.max(24, fov - rz);
    const sx = cx + (rx - bounds.midX) * scale * persp;
    const sy = cy - (ry - bounds.midY) * scale * persp;
    projX[i] = sx;
    projY[i] = sy;
    if (sy > maxSy) maxSy = sy;
  }

  const shadowRx = Math.min(w * 0.34, bounds.spanX * 0.5 * scale * 0.85);
  paintStudioBackdrop(ctx, w, h, cx, maxSy + Math.max(8, h * 0.03), shadowRx);

  const ao = computeVertexFoldAo(mesh);
  const quadCount = nu * nv;

  // Painter's algorithm sorted by quad center depth (fast & silky anti-aliased)
  const depths = new Float32Array(quadCount);
  const order = new Int32Array(quadCount);
  for (let iv = 0; iv < nv; iv += 1) {
    const base = iv * row;
    for (let iu = 0; iu < nu; iu += 1) {
      const q = iv * nu + iu;
      const ia = base + iu;
      depths[q] = 0.25 * (rotZ[ia] + rotZ[ia + 1] + rotZ[ia + row + 1] + rotZ[ia + row]);
      order[q] = q;
    }
  }
  order.sort((a, b) => depths[a] - depths[b]);

  const isDense = mesh.mode === "gpu-5mm";
  ctx.save();
  if (escalated && !isDense) {
    ctx.globalAlpha = 0.52;
  }

  for (let k = 0; k < quadCount; k += 1) {
    const q = order[k];
    const iv = Math.floor(q / nu);
    const iu = q - iv * nu;
    const ia = iv * row + iu;
    const ib = ia + 1;
    const ic = ia + row + 1;
    const id = ia + row;

    const ux = rotX[ib] - rotX[ia];
    const uy = rotY[ib] - rotY[ia];
    const uz = rotZ[ib] - rotZ[ia];
    const vx = rotX[id] - rotX[ia];
    const vy = rotY[id] - rotY[ia];
    const vz = rotZ[id] - rotZ[ia];

    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;

    const isFront = nz >= 0;
    const flag = flags[q];
    const avgAo = 0.25 * (ao[ia] + ao[ib] + ao[ic] + ao[id]);
    const st = strain ? strain[ia] : 0;
    const [r, g, b] = shadeStudioQuadRgb(
      nx,
      ny,
      nz,
      isFront,
      flag,
      avgAo,
      fabric,
      showStrain,
      st,
      escalated,
    );

    ctx.beginPath();
    ctx.moveTo(projX[ia], projY[ia]);
    ctx.lineTo(projX[ib], projY[ib]);
    ctx.lineTo(projX[ic], projY[ic]);
    ctx.lineTo(projX[id], projY[id]);
    ctx.closePath();
    const color = `rgb(${r},${g},${b})`;
    ctx.fillStyle = color;
    ctx.fill();

    // Subtle anti-seam edge stroke so dense or coarse quads never show subpixel cracks
    if (flag === 1 && !showStrain) {
      ctx.strokeStyle = escalated
        ? "rgba(185, 62, 46, 0.42)"
        : "rgba(92, 114, 146, 0.34)";
      ctx.lineWidth = 0.75;
      ctx.stroke();
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = isDense ? 0.5 : 0.4;
      ctx.stroke();
    }
  }
  ctx.restore();
}

/* ==================== PUBLIC RENDER APIS ==================== */

function paintResolvedMeshToCanvas(
  canvas: HTMLCanvasElement,
  mesh: ClothMesh,
  params: Local3dRenderParams,
  explicitSize?: { width: number; height: number },
): Local3dRenderResult {
  const zone = normalizeZone(params.zone);
  const verdict: Local3dRenderResult["verdict"] =
    zone === "elastic-cuff" && params.mode === "quick"
      ? "ESCALATE_5MM_PHYSICS"
      : "PASS";
  const escalated = verdict === "ESCALATE_5MM_PHYSICS";
  const showStrain = Boolean(params.showStrain);

  const [defYaw, defPitch] = DEFAULT_CAMERA_BY_ZONE[zone] ?? [0.3, 0.24];
  const yaw = Number.isFinite(params.yaw) ? (params.yaw as number) : defYaw;
  const pitch = Number.isFinite(params.pitch) ? (params.pitch as number) : defPitch;

  let pixelW: number;
  let pixelH: number;
  if (explicitSize) {
    pixelW = explicitSize.width;
    pixelH = explicitSize.height;
    if (canvas.width !== pixelW) canvas.width = pixelW;
    if (canvas.height !== pixelH) canvas.height = pixelH;
  } else {
    const dpr =
      typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1;
    const rect =
      typeof canvas.getBoundingClientRect === "function"
        ? canvas.getBoundingClientRect()
        : { width: 0, height: 0 };

    if (rect.width > 0 && rect.height > 0) {
      pixelW = Math.max(96, Math.round(rect.width * dpr));
      pixelH = Math.max(96, Math.round(rect.height * dpr));
    } else {
      pixelW = Math.max(96, canvas.width || 480);
      pixelH = Math.max(96, canvas.height || 360);
    }
    if (canvas.width !== pixelW) canvas.width = pixelW;
    if (canvas.height !== pixelH) canvas.height = pixelH;
  }

  const ctx = canvas.getContext("2d");
  const tRender0 = nowMs();

  if (ctx) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const bounds = computeCameraBounds(mesh, yaw, pitch);
    const compact = Math.min(pixelW, pixelH) <= 260;

    let rendered = false;
    if (params.mode === "gpu-5mm" && runtime.webgpuReady) {
      rendered = renderMeshWithWebGpuComposite(
        ctx,
        pixelW,
        pixelH,
        mesh,
        bounds,
        showStrain,
        escalated,
        compact,
      );
    }

    if (!rendered && params.mode === "gpu-5mm" && runtime.wasmReady && !showStrain) {
      rendered = renderMeshWithWasmZBufComposite(
        ctx,
        pixelW,
        pixelH,
        mesh,
        bounds,
        escalated,
        compact,
      );
    }

    if (!rendered) {
      renderMeshWithSoftware2D(
        ctx,
        pixelW,
        pixelH,
        mesh,
        bounds,
        showStrain,
        escalated,
        compact,
      );
    }
  }

  const renderMs = +(nowMs() - tRender0).toFixed(2);
  return {
    backend: mesh.backend,
    precisionMm: mesh.precisionMm,
    solveMs: mesh.solveMs,
    renderMs,
    maxStrainPct: mesh.maxStrainPct,
    foldCount: mesh.foldCount,
    verdict,
  };
}

export async function renderLocal3dToCanvas(
  canvas: HTMLCanvasElement,
  params: Local3dRenderParams,
): Promise<Local3dRenderResult> {
  const mesh = await resolveSimulatedMesh(params);
  return paintResolvedMeshToCanvas(canvas, mesh, params);
}

export async function renderLocal3dThumbnailDataUrl(
  params: Local3dRenderParams & { width?: number; height?: number },
): Promise<{ dataUrl: string; result: Local3dRenderResult }> {
  const width = Math.max(96, Math.round(params.width ?? 240));
  const height = Math.max(96, Math.round(params.height ?? 180));
  const mesh = await resolveSimulatedMesh(params);

  if (typeof document === "undefined") {
    const zone = normalizeZone(params.zone);
    return {
      dataUrl: "",
      result: {
        backend: mesh.backend,
        precisionMm: mesh.precisionMm,
        solveMs: mesh.solveMs,
        renderMs: 0,
        maxStrainPct: mesh.maxStrainPct,
        foldCount: mesh.foldCount,
        verdict:
          zone === "elastic-cuff" && params.mode === "quick"
            ? "ESCALATE_5MM_PHYSICS"
            : "PASS",
      },
    };
  }

  if (!runtime.thumbCanvas) {
    runtime.thumbCanvas = document.createElement("canvas");
  }
  const canvas = runtime.thumbCanvas;
  // Synchronous paint + toDataURL after async solve makes parallel Promise.all calls race-free
  const result = paintResolvedMeshToCanvas(canvas, mesh, params, { width, height });
  const dataUrl = canvas.toDataURL("image/png");
  return { dataUrl, result };
}
