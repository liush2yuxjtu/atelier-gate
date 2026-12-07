import type { DxfPreviewData, DxfSegment } from "./types";

export function parseDxfText(name: string, text: string): DxfPreviewData {
  const lines = text.split(/\r?\n/);
  const segments: DxfSegment[] = [];
  let entityCount = 0;

  let i = 0;
  while (i < lines.length - 1) {
    const code = lines[i].trim();
    const val = lines[i + 1].trim();
    if (code === "0" && val === "LINE") {
      entityCount++;
      let x1 = 0;
      let y1 = 0;
      let x2 = 0;
      let y2 = 0;
      let hasStart = false;
      let hasEnd = false;
      i += 2;
      while (i < lines.length - 1 && lines[i].trim() !== "0") {
        const c = lines[i].trim();
        const v = Number(lines[i + 1].trim());
        if (c === "10" && !Number.isNaN(v)) {
          x1 = v;
          hasStart = true;
        } else if (c === "20" && !Number.isNaN(v)) {
          y1 = v;
        } else if (c === "11" && !Number.isNaN(v)) {
          x2 = v;
          hasEnd = true;
        } else if (c === "21" && !Number.isNaN(v)) {
          y2 = v;
        }
        i += 2;
      }
      if (hasStart && hasEnd) {
        segments.push({ x1, y1, x2, y2 });
      }
      continue;
    }

    if (code === "0" && val === "LWPOLYLINE") {
      entityCount++;
      const pts: Array<{ x: number; y: number }> = [];
      let closed = false;
      let curX: number | null = null;
      i += 2;
      while (i < lines.length - 1 && lines[i].trim() !== "0") {
        const c = lines[i].trim();
        const v = Number(lines[i + 1].trim());
        if (c === "70" && !Number.isNaN(v)) {
          closed = (v & 1) === 1;
        } else if (c === "10" && !Number.isNaN(v)) {
          curX = v;
        } else if (c === "20" && !Number.isNaN(v) && curX !== null) {
          pts.push({ x: curX, y: v });
          curX = null;
        }
        i += 2;
      }
      for (let p = 0; p < pts.length - 1; p++) {
        segments.push({
          x1: pts[p].x,
          y1: pts[p].y,
          x2: pts[p + 1].x,
          y2: pts[p + 1].y,
        });
      }
      if (closed && pts.length > 2) {
        segments.push({
          x1: pts[pts.length - 1].x,
          y1: pts[pts.length - 1].y,
          x2: pts[0].x,
          y2: pts[0].y,
        });
      }
      continue;
    }

    if (code === "0" && val === "POLYLINE") {
      entityCount++;
      const pts: Array<{ x: number; y: number }> = [];
      let closed = false;
      i += 2;
      while (i < lines.length - 1) {
        const c = lines[i].trim();
        const v = lines[i + 1].trim();
        if (c === "0" && v === "SEQEND") {
          i += 2;
          break;
        }
        if (c === "70" && pts.length === 0) {
          const flags = Number(v);
          if (!Number.isNaN(flags)) closed = (flags & 1) === 1;
        }
        if (c === "0" && v === "VERTEX") {
          let vx = 0;
          let vy = 0;
          let hasV = false;
          i += 2;
          while (i < lines.length - 1 && lines[i].trim() !== "0") {
            const vc = lines[i].trim();
            const vv = Number(lines[i + 1].trim());
            if (vc === "10" && !Number.isNaN(vv)) {
              vx = vv;
              hasV = true;
            } else if (vc === "20" && !Number.isNaN(vv)) {
              vy = vv;
            }
            i += 2;
          }
          if (hasV) pts.push({ x: vx, y: vy });
          continue;
        }
        i += 2;
      }
      for (let p = 0; p < pts.length - 1; p++) {
        segments.push({
          x1: pts[p].x,
          y1: pts[p].y,
          x2: pts[p + 1].x,
          y2: pts[p + 1].y,
        });
      }
      if (closed && pts.length > 2) {
        segments.push({
          x1: pts[pts.length - 1].x,
          y1: pts[pts.length - 1].y,
          x2: pts[0].x,
          y2: pts[0].y,
        });
      }
      continue;
    }

    i += 2;
  }

  const maxSegments = 3600;
  let kept = segments;
  if (segments.length > maxSegments) {
    kept = [];
    const stride = segments.length / maxSegments;
    for (let k = 0; k < maxSegments; k += 1) {
      kept.push(segments[Math.floor(k * stride)]);
    }
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const s of kept) {
    minX = Math.min(minX, s.x1, s.x2);
    minY = Math.min(minY, s.y1, s.y2);
    maxX = Math.max(maxX, s.x1, s.x2);
    maxY = Math.max(maxY, s.y1, s.y2);
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 100;
    maxY = 100;
  }

  return {
    name,
    segments: kept,
    entityCount: Math.max(entityCount, segments.length > 0 ? 1 : 0),
    bounds: { minX, minY, maxX, maxY },
  };
}

export function renderDxfToPngDataUrl(preview: DxfPreviewData): string | null {
  if (typeof document === "undefined" || preview.segments.length === 0) {
    return null;
  }
  const width = 900;
  const height = 640;
  const pad = 42;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#f6f5f0";
  ctx.fillRect(0, 0, width, height);

  const spanX = Math.max(1, preview.bounds.maxX - preview.bounds.minX);
  const spanY = Math.max(1, preview.bounds.maxY - preview.bounds.minY);
  const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
  const offsetX = (width - spanX * scale) / 2;
  const offsetY = (height - spanY * scale) / 2;

  ctx.strokeStyle = "#111214";
  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (const s of preview.segments) {
    const x1 = offsetX + (s.x1 - preview.bounds.minX) * scale;
    const y1 = height - (offsetY + (s.y1 - preview.bounds.minY) * scale);
    const x2 = offsetX + (s.x2 - preview.bounds.minX) * scale;
    const y2 = height - (offsetY + (s.y2 - preview.bounds.minY) * scale);
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();

  try {
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

export async function sampleDominantGarmentColor(
  imageUrl: string,
): Promise<{ hex: string; name: string } | null> {
  if (typeof document === "undefined" || !imageUrl) return null;
  return new Promise((resolveColor) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const w = 64;
        const h = 64;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolveColor(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(16, 18, 32, 28).data;
        const rs: number[] = [];
        const gs: number[] = [];
        const bs: number[] = [];
        for (let idx = 0; idx < data.length; idx += 4) {
          if (data[idx + 3] < 128) continue;
          rs.push(data[idx]);
          gs.push(data[idx + 1]);
          bs.push(data[idx + 2]);
        }
        if (rs.length === 0) {
          resolveColor(null);
          return;
        }
        rs.sort((a, b) => a - b);
        gs.sort((a, b) => a - b);
        bs.sort((a, b) => a - b);
        const mid = Math.floor(rs.length / 2);
        const r = rs[mid];
        const g = gs[mid];
        const b = bs[mid];
        const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
        resolveColor({ hex, name: "自动采样主色" });
      } catch {
        resolveColor(null);
      }
    };
    img.onerror = () => resolveColor(null);
    img.src = imageUrl;
  });
}
