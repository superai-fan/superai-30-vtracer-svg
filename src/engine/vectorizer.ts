import {
  PaletteColor,
  RawImageInput,
  VectorizeOptions,
  VectorizeResult,
  VectorPathItem,
} from '../types/vector';

interface Point {
  x: number;
  y: number;
}

interface DirectedEdge {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  dir: number; // 0: right, 1: down, 2: left, 3: up
  used: boolean;
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function fmt(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function quantizeColors(
  raster: RawImageInput,
  options: VectorizeOptions
): { labels: Int16Array; colors: string[]; counts: number[] } {
  const { width, height, data } = raster;
  const totalPixels = width * height;
  const labels = new Int16Array(totalPixels);
  labels.fill(-1);

  if (options.colorMode === 'binary') {
    const threshold = Math.max(0, Math.min(255, options.binaryThreshold));
    let fgCount = 0;
    for (let i = 0; i < totalPixels; i++) {
      const idx = i * 4;
      const a = data[idx + 3];
      if (a < 128) continue;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      if (lum < threshold) {
        labels[i] = 0;
        fgCount++;
      }
    }
    return {
      labels,
      colors: fgCount > 0 ? ['#0F172A'] : [],
      counts: fgCount > 0 ? [fgCount] : [],
    };
  }

  // Color mode: 5-bit RGB histogram (32x32x32 = 32768 bins) + deterministic k-means
  const bins = new Map<number, { rSum: number; gSum: number; bSum: number; count: number }>();
  const skipWhite = options.ignoreWhiteBackground;

  for (let i = 0; i < totalPixels; i++) {
    const idx = i * 4;
    const a = data[idx + 3];
    if (a < 128) continue;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    if (skipWhite && r > 246 && g > 246 && b > 246) continue;

    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const existing = bins.get(key);
    if (existing) {
      existing.rSum += r;
      existing.gSum += g;
      existing.bSum += b;
      existing.count += 1;
    } else {
      bins.set(key, { rSum: r, gSum: g, bSum: b, count: 1 });
    }
  }

  const binList = Array.from(bins.values()).map((entry) => ({
    r: entry.rSum / entry.count,
    g: entry.gSum / entry.count,
    b: entry.bSum / entry.count,
    count: entry.count,
  }));

  if (binList.length === 0) {
    return { labels, colors: [], counts: [] };
  }

  binList.sort((a, b) => b.count - a.count);
  const k = Math.max(1, Math.min(options.colorCount, binList.length));

  // Deterministic furthest-point seeding starting from dominant color
  const centroids: Array<{ r: number; g: number; b: number }> = [
    { r: binList[0].r, g: binList[0].g, b: binList[0].b },
  ];

  while (centroids.length < k) {
    let bestIdx = -1;
    let bestScore = -1;
    for (let i = 0; i < binList.length; i++) {
      const item = binList[i];
      let minDist = Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const dr = item.r - centroids[c].r;
        const dg = item.g - centroids[c].g;
        const db = item.b - centroids[c].b;
        const d = dr * dr + dg * dg + db * db;
        if (d < minDist) minDist = d;
      }
      // Weight distance slightly by frequency so rare 1px anti-alias noise isn't chosen over real shapes
      const score = minDist * Math.sqrt(item.count);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) break;
    centroids.push({ r: binList[bestIdx].r, g: binList[bestIdx].g, b: binList[bestIdx].b });
  }

  // Weighted k-means refinement (10 iterations)
  const assignments = new Int16Array(binList.length);
  for (let iter = 0; iter < 10; iter++) {
    let changed = false;
    for (let i = 0; i < binList.length; i++) {
      const item = binList[i];
      let nearest = 0;
      let minDist = Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const dr = item.r - centroids[c].r;
        const dg = item.g - centroids[c].g;
        const db = item.b - centroids[c].b;
        const d = dr * dr + dg * dg + db * db;
        if (d < minDist) {
          minDist = d;
          nearest = c;
        }
      }
      if (assignments[i] !== nearest) {
        assignments[i] = nearest;
        changed = true;
      }
    }

    const rSums = new Float64Array(centroids.length);
    const gSums = new Float64Array(centroids.length);
    const bSums = new Float64Array(centroids.length);
    const weights = new Float64Array(centroids.length);

    for (let i = 0; i < binList.length; i++) {
      const c = assignments[i];
      const item = binList[i];
      rSums[c] += item.r * item.count;
      gSums[c] += item.g * item.count;
      bSums[c] += item.b * item.count;
      weights[c] += item.count;
    }

    for (let c = 0; c < centroids.length; c++) {
      if (weights[c] > 0) {
        centroids[c].r = rSums[c] / weights[c];
        centroids[c].g = gSums[c] / weights[c];
        centroids[c].b = bSums[c] / weights[c];
      }
    }
    if (!changed && iter > 0) break;
  }

  // Map every opaque pixel to nearest centroid
  const counts = new Array<number>(centroids.length).fill(0);
  for (let i = 0; i < totalPixels; i++) {
    const idx = i * 4;
    const a = data[idx + 3];
    if (a < 128) continue;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    if (skipWhite && r > 246 && g > 246 && b > 246) continue;

    let nearest = 0;
    let minDist = Infinity;
    for (let c = 0; c < centroids.length; c++) {
      const dr = r - centroids[c].r;
      const dg = g - centroids[c].g;
      const db = b - centroids[c].b;
      const d = dr * dr + dg * dg + db * db;
      if (d < minDist) {
        minDist = d;
        nearest = c;
      }
    }
    labels[i] = nearest;
    counts[nearest]++;
  }

  const colors = centroids.map((c) => rgbToHex(c.r, c.g, c.b));
  return { labels, colors, counts };
}

interface ComponentRegion {
  colorIndex: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  pixels: number[]; // flattened indices y * width + x
}

function extractConnectedComponents(
  labels: Int16Array,
  width: number,
  height: number,
  minArea: number
): ComponentRegion[] {
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  const regions: ComponentRegion[] = [];

  for (let start = 0; start < width * height; start++) {
    const colorIndex = labels[start];
    if (colorIndex < 0 || visited[start]) continue;

    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    visited[start] = 1;

    const pixels: number[] = [];
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;

    while (head < tail) {
      const curr = queue[head++];
      pixels.push(curr);
      const x = curr % width;
      const y = (curr - x) / width;

      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      if (x > 0) {
        const left = curr - 1;
        if (!visited[left] && labels[left] === colorIndex) {
          visited[left] = 1;
          queue[tail++] = left;
        }
      }
      if (x + 1 < width) {
        const right = curr + 1;
        if (!visited[right] && labels[right] === colorIndex) {
          visited[right] = 1;
          queue[tail++] = right;
        }
      }
      if (y > 0) {
        const up = curr - width;
        if (!visited[up] && labels[up] === colorIndex) {
          visited[up] = 1;
          queue[tail++] = up;
        }
      }
      if (y + 1 < height) {
        const down = curr + width;
        if (!visited[down] && labels[down] === colorIndex) {
          visited[down] = 1;
          queue[tail++] = down;
        }
      }
    }

    if (pixels.length >= minArea) {
      regions.push({ colorIndex, minX, minY, maxX, maxY, pixels });
    }
  }

  return regions;
}

function traceComponentContours(region: ComponentRegion, imgWidth: number): Point[][] {
  const bw = region.maxX - region.minX + 1;
  const bh = region.maxY - region.minY + 1;
  const mask = new Uint8Array(bw * bh);

  for (let i = 0; i < region.pixels.length; i++) {
    const p = region.pixels[i];
    const gx = p % imgWidth;
    const gy = (p - gx) / imgWidth;
    mask[(gy - region.minY) * bw + (gx - region.minX)] = 1;
  }

  const stride = imgWidth + 1;
  const outgoing = new Map<number, DirectedEdge[]>();
  const allEdges: DirectedEdge[] = [];

  const addEdge = (x1: number, y1: number, x2: number, y2: number, dir: number) => {
    const edge: DirectedEdge = { x1, y1, x2, y2, dir, used: false };
    allEdges.push(edge);
    const key = y1 * stride + x1;
    const list = outgoing.get(key);
    if (list) {
      list.push(edge);
    } else {
      outgoing.set(key, [edge]);
    }
  };

  for (let ly = 0; ly < bh; ly++) {
    for (let lx = 0; lx < bw; lx++) {
      if (!mask[ly * bw + lx]) continue;
      const gx = region.minX + lx;
      const gy = region.minY + ly;

      // Top
      if (ly === 0 || !mask[(ly - 1) * bw + lx]) {
        addEdge(gx, gy, gx + 1, gy, 0);
      }
      // Right
      if (lx + 1 === bw || !mask[ly * bw + (lx + 1)]) {
        addEdge(gx + 1, gy, gx + 1, gy + 1, 1);
      }
      // Bottom
      if (ly + 1 === bh || !mask[(ly + 1) * bw + lx]) {
        addEdge(gx + 1, gy + 1, gx, gy + 1, 2);
      }
      // Left
      if (lx === 0 || !mask[ly * bw + (lx - 1)]) {
        addEdge(gx, gy + 1, gx, gy, 3);
      }
    }
  }

  const loops: Point[][] = [];

  for (let i = 0; i < allEdges.length; i++) {
    const startEdge = allEdges[i];
    if (startEdge.used) continue;

    const rawPoints: Point[] = [];
    let current: DirectedEdge | undefined = startEdge;

    while (current && !current.used) {
      current.used = true;
      rawPoints.push({ x: current.x1, y: current.y1 });

      const nextKey = current.y2 * stride + current.x2;
      const candidates = outgoing.get(nextKey);
      if (!candidates || candidates.length === 0) break;

      let chosen: DirectedEdge | undefined;
      if (candidates.length === 1) {
        if (!candidates[0].used) chosen = candidates[0];
      } else {
        // Resolve saddle vertices by preferring a right turn, then straight, then left turn
        const preferredDirs = [
          (current.dir + 1) & 3,
          current.dir,
          (current.dir + 3) & 3,
          (current.dir + 2) & 3,
        ];
        for (const pref of preferredDirs) {
          const found = candidates.find((c) => !c.used && c.dir === pref);
          if (found) {
            chosen = found;
            break;
          }
        }
      }

      if (!chosen || (chosen.x1 === startEdge.x1 && chosen.y1 === startEdge.y1 && chosen === startEdge)) {
        break;
      }
      current = chosen;
    }

    const simplified = removeCollinear(rawPoints);
    if (simplified.length >= 3) {
      loops.push(simplified);
    }
  }

  return loops;
}

function removeCollinear(pts: Point[]): Point[] {
  const n = pts.length;
  if (n < 3) return pts;
  const result: Point[] = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const cross = (curr.x - prev.x) * (next.y - curr.y) - (curr.y - prev.y) * (next.x - curr.x);
    if (Math.abs(cross) > 1e-6) {
      result.push(curr);
    }
  }
  return result;
}

function pointToSegmentDistSq(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    const ex = p.x - a.x;
    const ey = p.y - a.y;
    return ex * ex + ey * ey;
  }
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  const ex = p.x - projX;
  const ey = p.y - projY;
  return ex * ex + ey * ey;
}

function rdpOpen(pts: Point[], epsSq: number): Point[] {
  if (pts.length <= 2) return pts;
  let maxDist = 0;
  let splitIdx = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];

  for (let i = 1; i < pts.length - 1; i++) {
    const d = pointToSegmentDistSq(pts[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      splitIdx = i;
    }
  }

  if (maxDist > epsSq) {
    const left = rdpOpen(pts.slice(0, splitIdx + 1), epsSq);
    const right = rdpOpen(pts.slice(splitIdx), epsSq);
    return left.slice(0, -1).concat(right);
  }
  return [first, last];
}

function simplifyClosedLoop(pts: Point[], epsilon: number): Point[] {
  const n = pts.length;
  if (n <= 4 || epsilon <= 0.05) return pts;

  // Split at the two furthest points on the loop for stable closed RDP
  let idxA = 0;
  let idxB = Math.floor(n / 2);
  let maxDistSq = -1;
  for (let i = 0; i < n; i++) {
    const opp = (i + Math.floor(n / 2)) % n;
    const dx = pts[i].x - pts[opp].x;
    const dy = pts[i].y - pts[opp].y;
    const d = dx * dx + dy * dy;
    if (d > maxDistSq) {
      maxDistSq = d;
      idxA = i;
      idxB = opp;
    }
  }

  const ordered: Point[] = [];
  for (let i = 0; i < n; i++) {
    ordered.push(pts[(idxA + i) % n]);
  }
  const splitPos = (idxB - idxA + n) % n;
  if (splitPos <= 1 || splitPos >= n - 1) return pts;

  const epsSq = epsilon * epsilon;
  const half1 = rdpOpen(ordered.slice(0, splitPos + 1), epsSq);
  const half2 = rdpOpen(ordered.slice(splitPos).concat([ordered[0]]), epsSq);
  const combined = half1.slice(0, -1).concat(half2.slice(0, -1));
  return combined.length >= 3 ? combined : pts;
}

function turningAngleDeg(prev: Point, curr: Point, next: Point): number {
  const v1x = curr.x - prev.x;
  const v1y = curr.y - prev.y;
  const v2x = next.x - curr.x;
  const v2y = next.y - curr.y;
  const m1 = Math.hypot(v1x, v1y);
  const m2 = Math.hypot(v2x, v2y);
  if (m1 < 1e-6 || m2 < 1e-6) return 0;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (m1 * m2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

function loopToPathCommands(
  loop: Point[],
  options: VectorizeOptions
): { d: string; nodes: number } {
  if (loop.length < 3) return { d: '', nodes: 0 };

  if (options.curveMode === 'pixel') {
    const parts = [`M${fmt(loop[0].x)} ${fmt(loop[0].y)}`];
    for (let i = 1; i < loop.length; i++) {
      parts.push(`L${fmt(loop[i].x)} ${fmt(loop[i].y)}`);
    }
    parts.push('Z');
    return { d: parts.join(' '), nodes: loop.length };
  }

  const epsilon = 0.2 + (options.smoothness / 100) * 2.2;
  const pts = simplifyClosedLoop(loop, epsilon);
  const n = pts.length;
  if (n < 3) return { d: '', nodes: 0 };

  if (options.curveMode === 'polygon' || options.smoothness <= 5) {
    const parts = [`M${fmt(pts[0].x)} ${fmt(pts[0].y)}`];
    for (let i = 1; i < n; i++) {
      parts.push(`L${fmt(pts[i].x)} ${fmt(pts[i].y)}`);
    }
    parts.push('Z');
    return { d: parts.join(' '), nodes: n };
  }

  // Spline mode: preserve sharp corners above cornerThreshold, smooth remaining vertices with quadratic Beziers
  const isCorner: boolean[] = new Array(n).fill(false);
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const angle = turningAngleDeg(prev, curr, next);
    if (angle >= options.cornerThreshold) {
      isCorner[i] = true;
    }
  }

  // Blend factor for curve control point (0..0.5 along incident edges)
  const smoothFactor = 0.15 + (options.smoothness / 100) * 0.35;

  const entryPoint = (i: number): Point => {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    if (isCorner[i]) return curr;
    return {
      x: curr.x + (prev.x - curr.x) * smoothFactor,
      y: curr.y + (prev.y - curr.y) * smoothFactor,
    };
  };

  const exitPoint = (i: number): Point => {
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    if (isCorner[i]) return curr;
    return {
      x: curr.x + (next.x - curr.x) * smoothFactor,
      y: curr.y + (next.y - curr.y) * smoothFactor,
    };
  };

  const start = entryPoint(0);
  const parts: string[] = [`M${fmt(start.x)} ${fmt(start.y)}`];
  let nodes = 1;

  for (let i = 0; i < n; i++) {
    const curr = pts[i];
    const nextIdx = (i + 1) % n;
    const nextEntry = entryPoint(nextIdx);

    if (isCorner[i]) {
      if (i > 0) {
        parts.push(`L${fmt(curr.x)} ${fmt(curr.y)}`);
        nodes++;
      }
      if (!isCorner[nextIdx]) {
        parts.push(`L${fmt(nextEntry.x)} ${fmt(nextEntry.y)}`);
        nodes++;
      }
    } else {
      const ex = exitPoint(i);
      parts.push(`Q${fmt(curr.x)} ${fmt(curr.y)} ${fmt(ex.x)} ${fmt(ex.y)}`);
      nodes++;
      if (Math.hypot(nextEntry.x - ex.x, nextEntry.y - ex.y) > 0.25) {
        parts.push(`L${fmt(nextEntry.x)} ${fmt(nextEntry.y)}`);
        nodes++;
      }
    }
  }

  parts.push('Z');
  return { d: parts.join(' '), nodes };
}

export function buildSvgMarkup(
  width: number,
  height: number,
  paths: VectorPathItem[]
): string {
  const pathLines = paths.map(
    (p) => `  <path d="${p.d}" fill="${p.fill}" fill-rule="evenodd" />`
  );
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`,
    ...pathLines,
    '</svg>',
  ].join('\n');
}

export function applyPaletteOverridesToResult(
  result: VectorizeResult,
  colorOverrides: Record<string, string>
): VectorizeResult {
  const paths = result.paths.map((p) => ({
    ...p,
    fill: colorOverrides[p.originalFill] || p.originalFill,
  }));
  const palette = result.palette.map((c) => ({
    ...c,
    displayHex: colorOverrides[c.hex] || c.hex,
  }));
  const svg = buildSvgMarkup(result.width, result.height, paths);
  const svgBytes = new TextEncoder().encode(svg).length;
  return {
    ...result,
    paths,
    palette,
    svg,
    svgBytes,
  };
}

export function vectorizeImageData(
  raster: RawImageInput,
  options: VectorizeOptions,
  colorOverrides: Record<string, string> = {}
): VectorizeResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const { width, height } = raster;

  const { labels, colors, counts } = quantizeColors(raster, options);
  const minArea = Math.max(1, Math.round(options.filterSpeckle));
  const regions = extractConnectedComponents(labels, width, height, minArea);

  // Sort by area descending so larger shapes render behind smaller details
  regions.sort((a, b) => b.pixels.length - a.pixels.length);

  const paths: VectorPathItem[] = [];
  let totalNodes = 0;

  for (let i = 0; i < regions.length; i++) {
    const region = regions[i];
    const loops = traceComponentContours(region, width);
    if (loops.length === 0) continue;

    const dParts: string[] = [];
    let regionNodes = 0;
    for (let l = 0; l < loops.length; l++) {
      const cmd = loopToPathCommands(loops[l], options);
      if (cmd.d) {
        dParts.push(cmd.d);
        regionNodes += cmd.nodes;
      }
    }

    if (dParts.length === 0) continue;
    const originalFill = colors[region.colorIndex] || '#0F172A';
    const fill = colorOverrides[originalFill] || originalFill;
    paths.push({
      id: `path-${i + 1}`,
      d: dParts.join(' '),
      fill,
      originalFill,
      area: region.pixels.length,
      nodeCount: regionNodes,
    });
    totalNodes += regionNodes;
  }

  const totalColoredPixels = counts.reduce((sum, v) => sum + v, 0) || 1;
  const palette: PaletteColor[] = colors
    .map((hex, idx) => ({
      hex,
      displayHex: colorOverrides[hex] || hex,
      pixelCount: counts[idx] || 0,
      ratio: (counts[idx] || 0) / totalColoredPixels,
    }))
    .filter((c) => c.pixelCount > 0)
    .sort((a, b) => b.pixelCount - a.pixelCount);

  const svg = buildSvgMarkup(width, height, paths);
  const svgBytes = new TextEncoder().encode(svg).length;
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    svg,
    width,
    height,
    paths,
    palette,
    pathCount: paths.length,
    nodeCount: totalNodes,
    svgBytes,
    durationMs: Math.max(1, Math.round(t1 - t0)),
  };
}

export async function decodeImageFile(
  file: File,
  maxDimension = 384
): Promise<{
  name: string;
  dataUrl: string;
  width: number;
  height: number;
  sourceBytes: number;
  raster: RawImageInput;
}> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('无法读取图像文件'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('无法解析该图片格式，请尝试 PNG、JPG 或 WebP'));
    el.src = dataUrl;
  });

  const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const width = Math.max(1, Math.round((img.naturalWidth || 256) * scale));
  const height = Math.max(1, Math.round((img.naturalHeight || 256) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('浏览器画布初始化失败');
  }
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  const imgData = ctx.getImageData(0, 0, width, height);

  return {
    name: file.name,
    dataUrl,
    width,
    height,
    sourceBytes: file.size,
    raster: {
      width,
      height,
      data: imgData.data,
    },
  };
}
