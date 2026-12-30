import { ChevronDown, RotateCw, Sparkles, Wind } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { FabricOpticalProfile } from "../../lib/fabricPhysicsPresets";
import { formatTemplate, useI18n } from "../../lib/i18n";
import { drapeCompareEn, drapeCompareZh, type DrapeCompareKey } from "../../lib/i18n/slices/drapeCompare";
import {
  buildCylinderGeo,
  instantiateClothWasm,
  mat4LookAt,
  mat4Mul,
  projectPoint,
} from "../../lib/liteViewer3d";
import {
  BIAS_GRAIN_PAGES,
  createDrapeFixture,
  createEstimatedDrapeSimulation,
  createWasmDrapeSimulation,
  defaultDrapePresets,
  DRAPE_FORMS,
  DRAPE_GRID_WIDTH,
  DRAPE_PRESET_IDS,
  DRAPE_SETTLE_STEPS,
  DRAPE_STEP_SECONDS,
  evaluateBookFabricRules,
  referencePresetFor,
  resolveDrapeMaterial,
  SLEEVE_ARM,
  SLEEVE_AXIS_Z,
  suggestDrapeForm,
  type BookFabricAdvice,
  type DrapeFixture,
  type DrapeForm,
  type DrapeGrain,
  type DrapeMaterial,
  type DrapeMetrics,
  type DrapePresetId,
  type DrapeSimulation,
} from "../../lib/multiFabricDrapeEngine";
import type { FabricDrapeCompareEntry, FabricDrapeCompareReceipt, FabricSelection, GarmentPackage } from "../../lib/types";
import "../../styles/multi-fabric-drape.css";

export type DrapeSetup = {
  form: DrapeForm;
  presets: DrapePresetId[];
  grainPreset: DrapePresetId;
  grainMode: boolean;
  fabricCount: 2 | 3;
};

export interface MultiFabricDrapeStageProps {
  activeFabric?: FabricSelection | null;
  garment?: GarmentPackage;
  setup?: DrapeSetup;
  onSetupChange?: (value: DrapeSetup) => void;
  initialForm?: "flare_skirt" | "lantern_sleeve" | "bias_drape" | "bodice_hem";
  onSelectFabricPreset?: (presetId: string, receipt: FabricDrapeCompareReceipt) => void;
}

type Vec3 = [number, number, number];
type Camera = { yaw: number; pitch: number };
type Slot = { material: DrapeMaterial; grain: DrapeGrain };
type Mesh = { pos: Float32Array; norm: Float32Array; idx: Uint16Array };
type Frame = { mvp: Float32Array; eye: Vec3; width: number; height: number };
type Painter = { render: (frame: Frame, sim: DrapeSimulation, slot: Slot) => void; dispose: () => void };

const CAMERA_SAMPLES = {
  flare_skirt: { yaw: 0.42, pitch: 0.39, target: [0, 0.09, 0], height: 0.56, width: 0.76 },
  lantern_sleeve: { yaw: 0.36, pitch: 0.17, target: [0, 0.04, SLEEVE_AXIS_Z], height: 0.58, width: 0.30 },
  bias_drape: { yaw: 0.30, pitch: 0.08, target: [0, 0.045, 0], height: 0.83, width: 0.57 },
  bodice_hem: { yaw: 1.24, pitch: 0.23, target: [0.01, -0.006, 0], height: 0.49, width: 0.53 },
} satisfies Record<DrapeForm, Camera & { target: Vec3; height: number; width: number }>;

const FORM_OPTICAL: FabricOpticalProfile = {
  color: [0.67, 0.58, 0.48], sheen: 0.05, rough: 0.84, fuzz: 0, alpha: 1, weave: 0, lace: 0,
};

function fitFrame(canvas: HTMLCanvasElement, form: DrapeForm, camera: Camera): Frame {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const aspect = width / height;
  const { target, height: subjectHeight, width: subjectWidth } = CAMERA_SAMPLES[form];
  const halfY = Math.max(subjectHeight, subjectWidth / aspect) / 2;
  const halfX = halfY * aspect;
  const cosPitch = Math.cos(camera.pitch);
  const eye: Vec3 = [
    target[0] + 2 * Math.sin(camera.yaw) * cosPitch,
    target[1] + 2 * Math.sin(camera.pitch),
    target[2] + 2 * Math.cos(camera.yaw) * cosPitch,
  ];
  const projection = new Float32Array([
    1 / halfX, 0, 0, 0,
    0, 1 / halfY, 0, 0,
    0, 0, -0.5, 0,
    0, 0, -1, 1,
  ]);
  return { mvp: mat4Mul(projection, mat4LookAt(eye, target, [0, 1, 0])), eye, width, height };
}

function resizeCanvas(canvas: HTMLCanvasElement, frame: Frame): number {
  const dpr = Math.min(1.5, window.devicePixelRatio || 1);
  const width = Math.max(1, Math.round(frame.width * dpr));
  const height = Math.max(1, Math.round(frame.height * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  return dpr;
}

function supportMesh(fixture: DrapeFixture): Mesh {
  const { form, sizeM, supportHeight, waistRadius, initialPositions } = fixture;
  if (form === "flare_skirt") {
    return buildCylinderGeo(waistRadius * 0.63, waistRadius * 0.80, supportHeight - 0.009, supportHeight + 0.105, 40);
  }
  if (form === "lantern_sleeve") {
    const { top, cuff, shoulderRadius, wristRadius } = SLEEVE_ARM;
    const mesh = buildCylinderGeo(shoulderRadius * 0.98, wristRadius * 0.98, cuff, top, 28);
    for (let i = 0; i < mesh.pos.length; i += 3) {
      mesh.pos[i + 2] += SLEEVE_AXIS_Z;
    }
    return mesh;
  }
  if (form === "bodice_hem") {
    const mesh = buildCylinderGeo(sizeM * 0.38, sizeM * 0.43, 0.052, 0.183, 48);
    const torsoDepth = 0.10 / (sizeM * 0.43);
    for (let i = 0; i < mesh.pos.length; i += 3) {
      mesh.pos[i] = mesh.pos[i] * torsoDepth - 0.065;
      mesh.norm[i] /= torsoDepth;
    }
    return mesh;
  }

  const firstX = initialPositions[0];
  const last = (DRAPE_GRID_WIDTH - 1) * 3;
  const lastX = initialPositions[last];
  const slope = (initialPositions[last + 1] - initialPositions[1]) / (lastX - firstX);
  const rail = buildCylinderGeo(0.0065, 0.0065, firstX - 0.014, lastX + 0.014, 16);
  for (let i = 0; i < rail.pos.length; i += 3) {
    const railX = rail.pos[i + 1];
    rail.pos[i + 1] = supportHeight + railX * slope + rail.pos[i];
    rail.pos[i] = railX;
    const nx = rail.norm[i];
    rail.norm[i] = rail.norm[i + 1];
    rail.norm[i + 1] = nx;
  }
  return rail;
}

const VERTEX_SHADER = `
  attribute vec3 aPosition, aNormal;
  attribute vec2 aUv;
  uniform mat4 uMatrix;
  varying vec3 vPosition, vNormal;
  varying vec2 vUv;
  void main() {
    vPosition = aPosition;
    vNormal = aNormal;
    vUv = aUv;
    gl_Position = uMatrix * vec4(aPosition, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  precision mediump float;
  varying vec3 vPosition, vNormal;
  varying vec2 vUv;
  uniform vec3 uEye, uColor;
  uniform vec4 uMaterial;
  uniform vec3 uWeave;
  void main() {
    vec3 normal = normalize(vNormal);
    vec3 view = normalize(uEye - vPosition);
    if (dot(normal, view) < 0.0) normal = -normal;
    vec3 key = normalize(vec3(0.48, 0.82, 0.56));
    vec3 fill = normalize(vec3(-0.62, 0.38, 0.63));
    float lit = 0.36 + 0.52 * max(dot(normal, key), 0.0) + 0.20 * max(dot(normal, fill), 0.0);
    float spec = pow(max(dot(normal, normalize(key + view)), 0.0), mix(40.0, 7.0, uMaterial.y));
    float rim = pow(1.0 - max(dot(normal, view), 0.0), 2.5);
    float c = cos(uWeave.z), s = sin(uWeave.z);
    vec2 weaveUv = mat2(c, -s, s, c) * (vUv - 0.5);
    float thread = sin(weaveUv.x * 209.0) * sin(weaveUv.y * 217.0);
    float weave = 1.0 + thread * uWeave.x * 0.13;
    float opacity = uMaterial.w * mix(1.0, smoothstep(-0.9, 0.24, thread) * 0.76 + 0.24, uWeave.y);
    vec3 color = uColor * lit * weave + vec3(0.97, 0.89, 0.78)
      * (0.44 * spec * uMaterial.x + rim * (0.09 + 0.16 * uMaterial.z));
    gl_FragColor = vec4(pow(clamp(color, 0.0, 1.0), vec3(0.83)), opacity);
  }
`;

function createDrapeProgram(gl: WebGLRenderingContext): WebGLProgram | null {
  const program = gl.createProgram();
  if (!program) return null;
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, VERTEX_SHADER],
    [gl.FRAGMENT_SHADER, FRAGMENT_SHADER],
  ] as const) {
    const shader = gl.createShader(kind);
    if (!shader) {
      gl.deleteProgram(program);
      return null;
    }
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      gl.deleteProgram(program);
      return null;
    }
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
  gl.deleteProgram(program);
  return null;
}

function createWebGlPainter(canvas: HTMLCanvasElement, fixture: DrapeFixture, support: Mesh): Painter | null {
  const gl = canvas.getContext("webgl", { antialias: true, alpha: true });
  if (!gl || gl.isContextLost()) return null;
  const program = createDrapeProgram(gl);
  if (!program) return null;
  const buffers: WebGLBuffer[] = [];
  const buffer = () => {
    const handle = gl.createBuffer();
    if (handle) buffers.push(handle);
    return handle;
  };

  const pos = buffer();
  const norm = buffer();
  const uv = buffer();
  const index = buffer();
  const solidPos = buffer();
  const solidNorm = buffer();
  const solidIndex = buffer();
  if (!pos || !norm || !uv || !index || !solidPos || !solidNorm || !solidIndex) {
    for (const handle of buffers) gl.deleteBuffer(handle);
    gl.deleteProgram(program);
    return null;
  }

  const locPos = gl.getAttribLocation(program, "aPosition");
  const locNorm = gl.getAttribLocation(program, "aNormal");
  const locUv = gl.getAttribLocation(program, "aUv");
  const locMatrix = gl.getUniformLocation(program, "uMatrix");
  const locEye = gl.getUniformLocation(program, "uEye");
  const locColor = gl.getUniformLocation(program, "uColor");
  const locMaterial = gl.getUniformLocation(program, "uMaterial");
  const locWeave = gl.getUniformLocation(program, "uWeave");

  gl.bindBuffer(gl.ARRAY_BUFFER, solidPos);
  gl.bufferData(gl.ARRAY_BUFFER, support.pos, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, solidNorm);
  gl.bufferData(gl.ARRAY_BUFFER, support.norm, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, solidIndex);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, support.idx, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, uv);
  gl.bufferData(gl.ARRAY_BUFFER, fixture.uv, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, fixture.indices, gl.STATIC_DRAW);

  const faces = Array.from({ length: fixture.indices.length / 3 }, (_, i) => i * 3);
  const depths = new Float32Array(fixture.initialPositions.length / 3);
  const ordered = new Uint16Array(fixture.indices.length);
  const draw = (
    material: FabricOpticalProfile,
    positionBuffer: WebGLBuffer,
    normalBuffer: WebGLBuffer,
    indexBuffer: WebGLBuffer,
    count: number,
    grain: DrapeGrain,
  ) => {
    gl.uniform3fv(locColor, material.color);
    gl.uniform4f(locMaterial, material.sheen, material.rough, material.fuzz, material.alpha);
    gl.uniform3f(locWeave, material.weave, material.lace, grain * Math.PI / 180);
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.enableVertexAttribArray(locPos);
    gl.vertexAttribPointer(locPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
    gl.enableVertexAttribArray(locNorm);
    gl.vertexAttribPointer(locNorm, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
  };

  let orderedLastFrame = false;
  return {
    render(frame, sim, slot) {
      resizeCanvas(canvas, frame);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.useProgram(program);
      gl.uniformMatrix4fv(locMatrix, false, frame.mvp);
      gl.uniform3fv(locEye, frame.eye);
      gl.disableVertexAttribArray(locUv);
      gl.vertexAttrib2f(locUv, 0.5, 0.5);
      draw(FORM_OPTICAL, solidPos, solidNorm, solidIndex, support.idx.length, 0);

      const { optical } = slot.material;
      const translucent = optical.alpha < 0.97 || optical.lace > 0;
      if (translucent) {
        // Sort both cloth faces for transmission through the front and back of a fold.
        const { mvp } = frame;
        for (let i = 0; i < depths.length; i++) {
          const j = i * 3;
          depths[i] = sim.positions[j] * mvp[2] + sim.positions[j + 1] * mvp[6] + sim.positions[j + 2] * mvp[10];
        }
        const { indices } = fixture;
        const depth = (i: number) => depths[indices[i]] + depths[indices[i + 1]] + depths[indices[i + 2]];
        faces.sort((a, b) => depth(b) - depth(a));
        for (let i = 0; i < faces.length; i++) {
          const offset = faces[i];
          ordered[i * 3] = indices[offset];
          ordered[i * 3 + 1] = indices[offset + 1];
          ordered[i * 3 + 2] = indices[offset + 2];
        }
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ordered, gl.DYNAMIC_DRAW);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
      } else if (orderedLastFrame) {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, fixture.indices, gl.STATIC_DRAW);
      }
      orderedLastFrame = translucent;

      gl.bindBuffer(gl.ARRAY_BUFFER, pos);
      gl.bufferData(gl.ARRAY_BUFFER, sim.positions, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, norm);
      gl.bufferData(gl.ARRAY_BUFFER, sim.normals, gl.DYNAMIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, uv);
      gl.enableVertexAttribArray(locUv);
      gl.vertexAttribPointer(locUv, 2, gl.FLOAT, false, 0, 0);
      draw(optical, pos, norm, index, fixture.indices.length, slot.grain);
      gl.depthMask(true);
    },
    dispose() {
      for (const handle of buffers) gl.deleteBuffer(handle);
      gl.deleteProgram(program);
    },
  };
}

function createCanvasPainter(canvas: HTMLCanvasElement, fixture: DrapeFixture, support: Mesh): Painter {
  const context = canvas.getContext("2d");
  return {
    render(frame, sim, slot) {
      if (!context) return;
      const dpr = resizeCanvas(canvas, frame);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, frame.width, frame.height);
      const triangles = [
        ...projectTriangles(frame, support, FORM_OPTICAL),
        ...projectTriangles(frame, { pos: sim.positions, norm: sim.normals, idx: fixture.indices }, slot.material.optical),
      ].sort((a, b) => b.depth - a.depth);
      for (const { a, b, c, fill, alpha } of triangles) {
        context.globalAlpha = alpha;
        context.fillStyle = fill;
        const cx = (a.sx + b.sx + c.sx) / 3;
        const cy = (a.sy + b.sy + c.sy) / 3;
        // A subpixel overlap keeps the projected fabric surface continuous in Canvas.
        const padded = ({ sx, sy }: typeof a) => {
          const scale = 0.48 / (Math.hypot(sx - cx, sy - cy) || 1);
          return [sx + (sx - cx) * scale, sy + (sy - cy) * scale] as const;
        };
        context.beginPath();
        context.moveTo(...padded(a));
        context.lineTo(...padded(b));
        context.lineTo(...padded(c));
        context.fill();
      }
      context.globalAlpha = 1;
    },
    dispose() {},
  };
}

function projectTriangles(frame: Frame, { pos, norm, idx }: Mesh, optical: FabricOpticalProfile) {
  const projected = Array.from({ length: pos.length / 3 }, (_, i) =>
    projectPoint(frame.mvp, pos[3 * i], pos[3 * i + 1], pos[3 * i + 2], frame.width, frame.height),
  );
  const triangles = [];
  for (let i = 0; i < idx.length; i += 3) {
    const a = projected[idx[i]];
    const b = projected[idx[i + 1]];
    const c = projected[idx[i + 2]];
    if (!a || !b || !c) continue;
    const vertex = idx[i] * 3;
    const lit = Math.min(1, Math.abs(0.48 * norm[vertex] + 0.72 * norm[vertex + 1] + 0.50 * norm[vertex + 2]));
    const color = optical.color.map((channel) =>
      Math.round(255 * Math.pow(Math.min(1, channel * (0.43 + 0.53 * lit) + 0.28 * optical.sheen * lit ** 6), 0.83)),
    );
    triangles.push({
      a, b, c, depth: (a.depth + b.depth + c.depth) / 3,
      fill: `rgb(${color.join(",")})`, alpha: optical.alpha * (1 - 0.38 * optical.lace),
    });
  }
  return triangles;
}

function createDrapeViewport(pane: HTMLElement, fixture: DrapeFixture, support: Mesh) {
  const webgl = pane.querySelector<HTMLCanvasElement>("canvas[data-drape-webgl]")!;
  const canvas2d = pane.querySelector<HTMLCanvasElement>("canvas[data-drape-canvas]")!;
  const backup = createCanvasPainter(canvas2d, fixture, support);
  let primary = createWebGlPainter(webgl, fixture, support);

  const showActiveCanvas = () => {
    webgl.hidden = !primary;
    canvas2d.hidden = Boolean(primary);
  };
  showActiveCanvas();
  return {
    paint(camera: Camera, sim: DrapeSimulation, slot: Slot) {
      if (primary && !webgl.clientWidth) return;
      const canvas = primary ? webgl : canvas2d;
      if (!canvas.clientWidth || !canvas.clientHeight) return;
      const frame = fitFrame(canvas, fixture.form, camera);
      (primary ?? backup).render(frame, sim, slot);
    },
    useCanvas() {
      primary?.dispose();
      primary = null;
      showActiveCanvas();
    },
    restoreWebGl() {
      primary = createWebGlPainter(webgl, fixture, support);
      showActiveCanvas();
    },
    dispose() {
      primary?.dispose();
      backup.dispose();
    },
    webgl,
  };
}

type Snapshot = { slots: readonly Slot[]; form: DrapeForm; source: DrapeSimulation["source"]; metrics: DrapeMetrics[] };
type StageControls = { redraw: () => void; flick: () => void; setWind: (on: boolean) => void; measure: () => DrapeMetrics[] };
type DrapeParams = Record<string, string | number>;

export function MultiFabricDrapeStage(props: MultiFabricDrapeStageProps) {
  return <DrapeComparison key={props.garment?.id} {...props} />;
}

function DrapeComparison({
  activeFabric,
  garment,
  initialForm,
  setup,
  onSetupChange,
  onSelectFabricPreset,
}: MultiFabricDrapeStageProps) {
  const { t, locale } = useI18n();
  const tx = (key: DrapeCompareKey, params?: DrapeParams) => {
    const translated = (t as (key: string, params?: DrapeParams) => string)(key, params);
    if (translated !== key) return translated;
    return formatTemplate((locale === "zh-CN" ? drapeCompareZh : drapeCompareEn)[key], params);
  };

  const [local, setLocal] = useState<DrapeSetup>(() => {
    const form = initialForm ?? suggestDrapeForm(garment);
    const reference = referencePresetFor(activeFabric, garment);
    return { form, presets: defaultDrapePresets(form, reference), grainPreset: reference ?? "02_satin_charmeuse",
      grainMode: false, fabricCount: 3 };
  });
  const { form, presets, grainPreset, grainMode, fabricCount } = setup ?? local;
  function configure(changes: Partial<DrapeSetup>) {
    const next = { ...(setup ?? local), ...changes };
    if (onSetupChange) onSetupChange(next);
    else setLocal(next);
  }
  const [wind, setWind] = useState(false);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [focusedPreset, setFocusedPreset] = useState<DrapePresetId>();
  const activeWind = useRef(false);
  const root = useRef<HTMLElement>(null);
  const controls = useRef<StageControls | null>(null);
  const camera = useRef<Camera>({ ...CAMERA_SAMPLES[form] });
  const drag = useRef<{ pointer: number; x: number; y: number } | null>(null);
  const slots = useMemo<Slot[]>(() => {
    if (grainMode) {
      const material = resolveDrapeMaterial(grainPreset);
      return [{ material, grain: 0 }, { material, grain: 45 }];
    }
    return presets.slice(0, fabricCount).map((id) => ({ material: resolveDrapeMaterial(id), grain: 0 }));
  }, [fabricCount, grainMode, grainPreset, presets]);

  useEffect(() => {
    const stage = root.current;
    if (!stage) return;
    const fixture = createDrapeFixture(form);
    const support = supportMesh(fixture);
    const viewports = Array.from(stage.querySelectorAll<HTMLElement>("[data-drape-pane]"), (pane) =>
      createDrapeViewport(pane, fixture, support),
    );
    let simulations = slots.map(({ material, grain }) => createEstimatedDrapeSimulation(fixture, material, grain));
    let publishedSource: DrapeSimulation["source"] | null = null;
    let running = false;
    let pendingFlick = false;
    let disposed = false;
    let inView = true;
    let dirty = true;
    let remaining = 0;
    let steps = 0;
    let frameId = 0;
    let previousTime = 0;
    let accumulator = 0;

    function publish() {
      if (!publishedSource) return;
      setSnapshot({ slots, form, source: publishedSource, metrics: simulations.map((sim) => sim.measure()) });
    }

    function schedule() {
      if (frameId || disposed || !inView || document.hidden) return;
      frameId = requestAnimationFrame(tick);
    }

    function redraw() {
      dirty = true;
      schedule();
    }

    function stopFrame() {
      if (frameId) cancelAnimationFrame(frameId);
      frameId = 0;
      previousTime = 0;
      accumulator = 0;
    }

    function tick(now: number) {
      frameId = 0;
      if (disposed || !inView || document.hidden) return;
      if (running && (remaining > 0 || activeWind.current)) {
        accumulator += Math.min(2 * DRAPE_STEP_SECONDS, Math.max(0, (now - (previousTime || now)) / 1000));
        previousTime = now;
        while (accumulator >= DRAPE_STEP_SECONDS && (remaining > 0 || activeWind.current)) {
          for (const sim of simulations) sim.step();
          accumulator -= DRAPE_STEP_SECONDS;
          remaining = Math.max(0, remaining - 1);
          steps++;
          dirty = true;
          if (steps % 14 === 0 || (remaining === 0 && !activeWind.current)) publish();
        }
      }
      if (dirty) {
        viewports.forEach((viewport, index) => viewport.paint(camera.current, simulations[index], slots[index]));
        dirty = false;
      }
      if (running && (remaining > 0 || activeWind.current)) schedule();
      else stopFrame();
    }

    const observer = typeof IntersectionObserver === "function" ? new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      if (inView) redraw();
      else stopFrame();
    }) : null;
    observer?.observe(stage);
    const resize = new ResizeObserver(redraw);
    resize.observe(stage);
    const onVisibility = () => {
      if (document.hidden) stopFrame();
      else redraw();
    };
    document.addEventListener("visibilitychange", onVisibility);
    const contextCleanup = viewports.map((viewport) => {
      const lost = (event: Event) => {
        event.preventDefault();
        viewport.useCanvas();
        redraw();
      };
      const restored = () => {
        viewport.restoreWebGl();
        redraw();
      };
      viewport.webgl.addEventListener("webglcontextlost", lost);
      viewport.webgl.addEventListener("webglcontextrestored", restored);
      return () => {
        viewport.webgl.removeEventListener("webglcontextlost", lost);
        viewport.webgl.removeEventListener("webglcontextrestored", restored);
      };
    });

    controls.current = {
      redraw,
      flick() {
        if (!running) {
          pendingFlick = true;
          return;
        }
        for (const sim of simulations) sim.flick();
        remaining = Math.max(remaining, 110);
        schedule();
      },
      setWind(on) {
        for (const sim of simulations) sim.setWind(on);
        remaining = Math.max(remaining, 95);
        schedule();
      },
      measure: () => simulations.map((sim) => sim.measure()),
    };
    redraw();

    function startSimulations(source: DrapeSimulation["source"], settle: number) {
      publishedSource = source;
      remaining = settle;
      running = true;
      for (const sim of simulations) {
        sim.setWind(activeWind.current);
        if (pendingFlick) sim.flick();
      }
      if (pendingFlick) remaining = Math.max(remaining, 110);
      if (source === "estimated") publish();
      redraw();
    }

    void Promise.all(slots.map(async ({ material, grain }) =>
      createWasmDrapeSimulation(await instantiateClothWasm(), fixture, material, grain),
    )).then((native) => {
      if (disposed) return;
      simulations = native;
      startSimulations("simulated", DRAPE_SETTLE_STEPS);
    }).catch(() => {
      if (disposed) return;
      startSimulations("estimated", 0);
    });

    return () => {
      disposed = true;
      controls.current = null;
      stopFrame();
      observer?.disconnect();
      resize.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      contextCleanup.forEach((cleanup) => cleanup());
      viewports.forEach((viewport) => viewport.dispose());
    };
  }, [form, slots]);

  const current = snapshot?.slots === slots && snapshot.form === form ? snapshot : undefined;
  const rules = evaluateBookFabricRules(form, [...new Set(slots.map(({ material }) => material))]);
  const primaryAdvice = rules.find((rule) => rule.presetId === focusedPreset) ?? rules[0];
  const activeReference = referencePresetFor(activeFabric, garment);
  const applied = garment?.garmentSpec?.fabricDrapeCompare;
  function selected(id: DrapePresetId, grain: DrapeGrain) {
    return applied ? applied.selectedPresetId === id && applied.grainDeg === grain && applied.form === form
      : activeReference === id && grain === 0;
  }
  const name = (id: DrapePresetId) => tx(`drapeCompare.fabric.${id}`);
  const grainLabel = (grain: DrapeGrain) => tx(grain === 0 ? "drapeCompare.straight" : "drapeCompare.bias");
  const pages = (items: BookFabricAdvice["pages"]) => items.map(({ volume, page }) =>
    tx("drapeCompare.page", { volume, page }),
  ).join(" · ");
  const adviceText = (rule: BookFabricAdvice) => tx(`drapeCompare.advice.${rule.id}`, {
    fabric: name(rule.presetId),
    ...(rule.id === "sleeve_cap_ease_by_thickness" ? { min: rule.easeCm[0], max: rule.easeCm[1] } : {}),
  });

  function rotate(yaw: number, pitch: number) {
    camera.current = {
      yaw: (camera.current.yaw + yaw) % (2 * Math.PI),
      pitch: Math.max(-0.20, Math.min(1.31, camera.current.pitch + pitch)),
    };
    controls.current?.redraw();
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const previous = drag.current;
    if (!previous || previous.pointer !== event.pointerId) return;
    rotate((previous.x - event.clientX) * 0.009, (event.clientY - previous.y) * 0.008);
    drag.current = { ...previous, x: event.clientX, y: event.clientY };
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointer === event.pointerId) drag.current = null;
  }

  function keyOrbit(event: KeyboardEvent<HTMLDivElement>) {
    const deltas: Record<string, [number, number]> = {
      ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, 0.12], ArrowDown: [0, -0.12],
    };
    const delta = deltas[event.key];
    if (!delta) return;
    event.preventDefault();
    rotate(...delta);
  }

  function selectPreset(slot: number, id: DrapePresetId) {
    setFocusedPreset(id);
    if (grainMode) {
      configure({ grainPreset: id });
      return;
    }
    const occupied = presets.indexOf(id);
    configure({ presets: presets.map((preset, i) => i === slot ? id : i === occupied ? presets[slot] : preset) });
  }

  function useFabric(index: number) {
    if (!current || !onSelectFabricPreset) return;
    const metrics = controls.current?.measure() ?? current.metrics;
    const entries: FabricDrapeCompareEntry[] = slots.map(({ material, grain }, slot) => ({
      slot,
      presetId: material.id,
      label: name(material.id),
      grainDeg: grain,
      drapeRatio: metrics[slot].drapeRatio,
      hemWidthCm: metrics[slot].hemWidthCm,
      foldCount: metrics[slot].foldCount,
      verticalDropCm: metrics[slot].verticalDropCm,
    }));
    const selected = entries[index];
    onSelectFabricPreset(selected.presetId, {
      form,
      selectedPresetId: selected.presetId,
      grainDeg: selected.grainDeg,
      entries,
      bookAdviceIds: [...new Set(rules.map(({ id }) => id))],
      comparedAt: new Date().toISOString(),
    });
  }

  function spread(metric: keyof DrapeMetrics): number {
    const values = current?.metrics.map((item) => item[metric]) ?? [0];
    return Math.max(...values) - Math.min(...values);
  }

  const groupedAdvice = primaryAdvice ? [primaryAdvice, ...rules.filter((rule) => rule !== primaryAdvice)] : [];
  const nextCount = fabricCount === 3 ? 2 : 3;

  return (
    <section ref={root} className="multi-drape" aria-label={tx("drapeCompare.title")}>
      <header className="multi-drape__top">
        <label className="multi-drape__select multi-drape__form">
          <select aria-label={tx("drapeCompare.form")} value={form} onChange={(event) => {
            const next = event.target.value as DrapeForm;
            camera.current = { ...CAMERA_SAMPLES[next] };
            configure({ form: next });
          }}>
            {(Object.keys(DRAPE_FORMS) as DrapeForm[]).map((value) => (
              <option key={value} value={value}>{tx(`drapeCompare.form.${value}`)}</option>
            ))}
          </select>
          <ChevronDown aria-hidden="true" />
        </label>
      </header>

      <div className="multi-drape__visual">
        <div className="multi-drape__gallery" data-count={slots.length}>
          {slots.map(({ material, grain }, index) => (
            <article className="multi-drape__pane" data-drape-pane key={index}>
              <div
                className="multi-drape__viewport"
                role="group"
                tabIndex={0}
                aria-label={tx("drapeCompare.viewport", { fabric: name(material.id), grain })}
                onPointerDown={startDrag}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                onLostPointerCapture={endDrag}
                onKeyDown={keyOrbit}
              >
                <canvas data-drape-webgl aria-hidden="true" />
                <canvas data-drape-canvas aria-hidden="true" hidden />
              </div>

              <div
                className="multi-drape__material"
                onPointerEnter={() => setFocusedPreset(material.id)}
                onFocus={() => setFocusedPreset(material.id)}
              >
                {!grainMode || index === 0 ? (
                  <label className="multi-drape__select">
                    <select
                      aria-label={tx("drapeCompare.fabricSelect", { slot: index + 1 })}
                      value={material.id}
                      onChange={(event) => selectPreset(index, event.target.value as DrapePresetId)}
                    >
                      {DRAPE_PRESET_IDS.map((id) => <option key={id} value={id}>{name(id)}</option>)}
                    </select>
                    <ChevronDown aria-hidden="true" />
                  </label>
                ) : <span className="multi-drape__fabric-name">{name(material.id)}</span>}
                {grainMode ? <span className="multi-drape__grain">{grainLabel(grain)}</span> : null}
              </div>

              {onSelectFabricPreset ? (
                <button
                  type="button"
                  className="multi-drape__apply"
                  aria-label={tx("drapeCompare.useNamed", { fabric: name(material.id), grain })}
                  data-active={selected(material.id, grain)}
                  aria-pressed={selected(material.id, grain)}
                  disabled={!current}
                  onClick={() => useFabric(index)}
                >
                  {tx("drapeCompare.use")}
                </button>
              ) : null}
            </article>
          ))}
        </div>

        <div className="multi-drape__capsule" role="group" aria-label={tx("drapeCompare.tools")}>
          <button type="button" aria-label={tx("drapeCompare.orbitLabel")} onClick={() => rotate(Math.PI / 2, 0)}>
            <RotateCw aria-hidden="true" /><span>{tx("drapeCompare.orbit")}</span>
          </button>
          <button type="button" aria-pressed={wind} onClick={() => {
            activeWind.current = !wind;
            setWind(!wind);
            controls.current?.setWind(!wind);
          }}>
            <Wind aria-hidden="true" /><span>{tx("drapeCompare.wind")}</span>
          </button>
          <button type="button" onClick={() => controls.current?.flick()}>
            <Sparkles aria-hidden="true" /><span>{tx("drapeCompare.flick")}</span>
          </button>
          <button
            type="button"
            aria-label={tx("drapeCompare.grainToggle")}
            aria-pressed={grainMode}
            title={tx("drapeCompare.biasReference", { pages: pages(BIAS_GRAIN_PAGES) })}
            onClick={() => configure({ grainMode: !grainMode })}
          >
            {tx("drapeCompare.straightVsBias")}
          </button>
          {!grainMode ? (
            <button type="button" aria-label={tx("drapeCompare.changeCount", { count: nextCount })}
              onClick={() => configure({ fabricCount: nextCount })}>
              {tx("drapeCompare.fabricCount", { count: fabricCount })}
            </button>
          ) : null}
        </div>
      </div>

      <footer className="multi-drape__footer">
        <div className="multi-drape__takeaway" title={tx("drapeCompare.span")} data-source={current?.source ?? "settling"}>
          {current ? (
            <>
              {current.source === "estimated" ? <strong>{tx("drapeCompare.estimated")}</strong> : null}
              <span>{tx(spread("foldCount") === 1 ? "drapeCompare.deltaFold" : "drapeCompare.deltaFolds", {
                folds: spread("foldCount"),
              })}</span>
              <span>{tx("drapeCompare.deltaDrape", { drape: (100 * spread("drapeRatio")).toFixed(1) })}</span>
              <span>{tx("drapeCompare.deltaWidth", { width: spread("hemWidthCm").toFixed(1) })}</span>
              <span>{tx("drapeCompare.deltaDrop", { drop: spread("verticalDropCm").toFixed(1) })}</span>
            </>
          ) : <span role="status">{tx("drapeCompare.settling")}</span>}
        </div>
        {primaryAdvice ? (
          <details className="multi-drape__advice" key={form}>
            <summary title={adviceText(primaryAdvice)}>{adviceText(primaryAdvice)}</summary>
            <ul>
              {groupedAdvice.map((rule) => (
                <li key={`${rule.presetId}/${rule.id}`}>
                  {adviceText(rule)} <span>{pages(rule.pages)}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </footer>
    </section>
  );
}
