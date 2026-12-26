"""
SuperAI 矢量图标坊 — 轻量级本地矢量化服务 (FastAPI + Pillow + NumPy)

提供位图颜色量化、连通区域提取、边界轮廓追踪与多边形/贝塞尔曲线拟合接口，
输出真实可编辑的多色/黑白 SVG 矢量图与路径统计。
"""

from __future__ import annotations

import base64
import io
import math
import time
import uuid
from collections import deque
from typing import Dict, List, Literal, Optional, Tuple

import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image
from pydantic import BaseModel, Field


app = FastAPI(
    title="SuperAI 矢量图标坊本地服务",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Pydantic Models
# ---------------------------------------------------------------------------


class PresetOptions(BaseModel):
    color_mode: Literal["color", "binary"] = "color"
    curve_mode: Literal["spline", "polygon", "pixel"] = "spline"
    color_count: int = Field(default=8, ge=2, le=24)
    binary_threshold: int = Field(default=128, ge=0, le=255)
    filter_speckle: int = Field(default=10, ge=0, le=64)
    corner_threshold: int = Field(default=60, ge=15, le=165)
    smoothness: int = Field(default=65, ge=0, le=100)
    ignore_white_background: bool = True


class PresetRecord(BaseModel):
    id: str
    name: str
    description: str = ""
    builtin: bool = False
    options: PresetOptions


class CreatePresetRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=64)
    description: str = Field(default="", max_length=200)
    options: PresetOptions = Field(default_factory=PresetOptions)


class VectorizeRequest(BaseModel):
    input_name: str = "image.png"
    image_base64: str = Field(..., min_length=1)
    color_mode: Literal["color", "binary"] = "color"
    curve_mode: Literal["spline", "polygon", "pixel"] = "spline"
    color_count: int = Field(default=8, ge=2, le=24)
    binary_threshold: int = Field(default=128, ge=0, le=255)
    filter_speckle: int = Field(default=10, ge=0, le=64)
    corner_threshold: int = Field(default=60, ge=15, le=165)
    smoothness: int = Field(default=65, ge=0, le=100)
    ignore_white_background: bool = True


class PaletteSwatch(BaseModel):
    hex: str
    pixel_count: int
    ratio: float


class VectorizeResponse(BaseModel):
    svg: str
    width: int
    height: int
    path_count: int
    node_count: int
    svg_bytes: int
    palette: List[PaletteSwatch]
    duration_ms: int


class JobCreateRequest(VectorizeRequest):
    pass


class JobRecord(BaseModel):
    job_id: str
    input_name: str
    status: Literal["queued", "completed", "cancelled", "failed"]
    created_at: float
    result: Optional[VectorizeResponse] = None
    error: Optional[str] = None


class BatchRequest(BaseModel):
    items: List[VectorizeRequest] = Field(..., min_length=1, max_length=50)


class BatchItemResult(BaseModel):
    input_name: str
    status: Literal["completed", "failed"]
    result: Optional[VectorizeResponse] = None
    error: Optional[str] = None


class BatchResponse(BaseModel):
    batch_id: str
    total: int
    succeeded: int
    failed: int
    items: List[BatchItemResult]


# ---------------------------------------------------------------------------
# In-Memory Stores
# ---------------------------------------------------------------------------


def _default_presets() -> Dict[str, PresetRecord]:
    builtins = [
        PresetRecord(
            id="flat-logo",
            name="扁平 Logo",
            description="适合品牌徽标与几何图标，色彩干净、拐角利落",
            builtin=True,
            options=PresetOptions(
                color_mode="color",
                curve_mode="spline",
                color_count=8,
                filter_speckle=10,
                corner_threshold=60,
                smoothness=65,
            ),
        ),
        PresetRecord(
            id="line-art",
            name="线条插画",
            description="适合黑白线稿、手绘插画与高对比轮廓提取",
            builtin=True,
            options=PresetOptions(
                color_mode="binary",
                curve_mode="spline",
                color_count=2,
                binary_threshold=145,
                filter_speckle=4,
                corner_threshold=50,
                smoothness=55,
            ),
        ),
        PresetRecord(
            id="stamp-icon",
            name="印章图标",
            description="适合单色徽章、印章剪影与硬朗几何边缘",
            builtin=True,
            options=PresetOptions(
                color_mode="binary",
                curve_mode="polygon",
                color_count=2,
                binary_threshold=128,
                filter_speckle=14,
                corner_threshold=75,
                smoothness=30,
            ),
        ),
    ]
    return {p.id: p for p in builtins}


PRESETS_STORE: Dict[str, PresetRecord] = _default_presets()
JOBS_STORE: Dict[str, JobRecord] = {}


# ---------------------------------------------------------------------------
# Real Pillow + NumPy Vectorization Engine
# ---------------------------------------------------------------------------


def _fmt(val: float) -> str:
    rounded = round(val, 1)
    if rounded.is_integer():
        return str(int(rounded))
    return f"{rounded:.1f}"


def _rgb_to_hex(r: int, g: int, b: int) -> str:
    return f"#{max(0, min(255, r)):02X}{max(0, min(255, g)):02X}{max(0, min(255, b)):02X}"


def _decode_base64_image(image_base64: str, max_dim: int = 384) -> Image.Image:
    raw_str = image_base64.strip()
    if "," in raw_str and raw_str.lower().startswith("data:"):
        raw_str = raw_str.split(",", 1)[1]
    try:
        binary = base64.b64decode(raw_str, validate=True)
    except Exception as exc:
        raise ValueError("无效的 Base64 图像数据") from exc

    try:
        img = Image.open(io.BytesIO(binary)).convert("RGBA")
    except Exception as exc:
        raise ValueError("无法解析图像格式，请上传有效的 PNG/JPG/WebP 图像") from exc

    w, h = img.size
    if max(w, h) > max_dim:
        scale = max_dim / float(max(w, h))
        img = img.resize(
            (max(1, int(round(w * scale))), max(1, int(round(h * scale)))),
            Image.Resampling.LANCZOS,
        )
    return img


def _quantize_rgba(
    rgba: np.ndarray,
    color_mode: str,
    color_count: int,
    binary_threshold: int,
    ignore_white_background: bool,
) -> Tuple[np.ndarray, List[str], List[int]]:
    h, w, _ = rgba.shape
    labels = np.full((h, w), -1, dtype=np.int16)
    alpha_mask = rgba[:, :, 3] >= 128

    if color_mode == "binary":
        lum = (
            0.299 * rgba[:, :, 0].astype(np.float32)
            + 0.587 * rgba[:, :, 1].astype(np.float32)
            + 0.114 * rgba[:, :, 2].astype(np.float32)
        )
        fg = alpha_mask & (lum < binary_threshold)
        fg_count = int(np.count_nonzero(fg))
        if fg_count == 0:
            return labels, [], []
        labels[fg] = 0
        return labels, ["#0F172A"], [fg_count]

    # Color mode using Pillow Median-Cut quantization on opaque non-white pixels
    rgb = rgba[:, :, :3]
    valid = alpha_mask.copy()
    if ignore_white_background:
        is_white = (rgb[:, :, 0] > 246) & (rgb[:, :, 1] > 246) & (rgb[:, :, 2] > 246)
        valid &= ~is_white

    if not np.any(valid):
        return labels, [], []

    rgb_img = Image.fromarray(rgb, mode="RGB")
    quantized = rgb_img.quantize(colors=max(2, color_count), method=Image.Quantize.MEDIANCUT)
    q_indices = np.array(quantized, dtype=np.int16)
    raw_palette = quantized.getpalette() or []

    unique_ids = np.unique(q_indices[valid])
    colors: List[str] = []
    counts: List[int] = []

    for new_idx, old_id in enumerate(unique_ids):
        mask = valid & (q_indices == old_id)
        cnt = int(np.count_nonzero(mask))
        if cnt == 0:
            continue
        p_off = int(old_id) * 3
        if p_off + 2 < len(raw_palette):
            r, g, b = raw_palette[p_off], raw_palette[p_off + 1], raw_palette[p_off + 2]
        else:
            r, g, b = 15, 23, 42
        labels[mask] = new_idx
        colors.append(_rgb_to_hex(int(r), int(g), int(b)))
        counts.append(cnt)

    return labels, colors, counts


def _remove_collinear(pts: List[Tuple[int, int]]) -> List[Tuple[int, int]]:
    n = len(pts)
    if n < 3:
        return pts
    out: List[Tuple[int, int]] = []
    for i in range(n):
        prev_pt = pts[(i - 1) % n]
        curr_pt = pts[i]
        next_pt = pts[(i + 1) % n]
        cross = (curr_pt[0] - prev_pt[0]) * (next_pt[1] - curr_pt[1]) - (
            curr_pt[1] - prev_pt[1]
        ) * (next_pt[0] - curr_pt[0])
        if cross != 0:
            out.append(curr_pt)
    return out


def _trace_component_loops(
    pixels: List[Tuple[int, int]], min_x: int, min_y: int, max_x: int, max_y: int
) -> List[List[Tuple[int, int]]]:
    bw = max_x - min_x + 1
    bh = max_y - min_y + 1
    mask = np.zeros((bh, bw), dtype=np.uint8)
    for gx, gy in pixels:
        mask[gy - min_y, gx - min_x] = 1

    # Directed boundary edges: (x1, y1, x2, y2, dir)
    # dir: 0=right, 1=down, 2=left, 3=up
    edges: List[List[int]] = []
    outgoing: Dict[Tuple[int, int], List[int]] = {}

    def add_edge(x1: int, y1: int, x2: int, y2: int, direction: int) -> None:
        idx = len(edges)
        edges.append([x1, y1, x2, y2, direction, 0])  # last field = used flag
        outgoing.setdefault((x1, y1), []).append(idx)

    for ly in range(bh):
        row = mask[ly]
        for lx in range(bw):
            if row[lx] == 0:
                continue
            gx = min_x + lx
            gy = min_y + ly
            if ly == 0 or mask[ly - 1, lx] == 0:
                add_edge(gx, gy, gx + 1, gy, 0)
            if lx + 1 == bw or mask[ly, lx + 1] == 0:
                add_edge(gx + 1, gy, gx + 1, gy + 1, 1)
            if ly + 1 == bh or mask[ly + 1, lx] == 0:
                add_edge(gx + 1, gy + 1, gx, gy + 1, 2)
            if lx == 0 or mask[ly, lx - 1] == 0:
                add_edge(gx, gy + 1, gx, gy, 3)

    loops: List[List[Tuple[int, int]]] = []
    for start_idx in range(len(edges)):
        if edges[start_idx][5]:
            continue
        raw_pts: List[Tuple[int, int]] = []
        curr_idx: Optional[int] = start_idx

        while curr_idx is not None and not edges[curr_idx][5]:
            e = edges[curr_idx]
            e[5] = 1
            raw_pts.append((e[0], e[1]))
            candidates = outgoing.get((e[2], e[3]), [])
            chosen: Optional[int] = None
            if len(candidates) == 1:
                if not edges[candidates[0]][5]:
                    chosen = candidates[0]
            else:
                cur_dir = e[4]
                for pref in ((cur_dir + 1) & 3, cur_dir, (cur_dir + 3) & 3, (cur_dir + 2) & 3):
                    for cand in candidates:
                        if not edges[cand][5] and edges[cand][4] == pref:
                            chosen = cand
                            break
                    if chosen is not None:
                        break
            if chosen is None or chosen == start_idx:
                break
            curr_idx = chosen

        cleaned = _remove_collinear(raw_pts)
        if len(cleaned) >= 3:
            loops.append(cleaned)

    return loops


def _pt_seg_dist_sq(p: Tuple[float, float], a: Tuple[float, float], b: Tuple[float, float]) -> float:
    dx = b[0] - a[0]
    dy = b[1] - a[1]
    len_sq = dx * dx + dy * dy
    if len_sq == 0:
        return (p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2
    t = max(0.0, min(1.0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len_sq))
    px = a[0] + t * dx
    py = a[1] + t * dy
    return (p[0] - px) ** 2 + (p[1] - py) ** 2


def _rdp_open(pts: List[Tuple[float, float]], eps_sq: float) -> List[Tuple[float, float]]:
    if len(pts) <= 2:
        return pts
    max_dist = 0.0
    split_idx = 0
    first, last = pts[0], pts[-1]
    for i in range(1, len(pts) - 1):
        d = _pt_seg_dist_sq(pts[i], first, last)
        if d > max_dist:
            max_dist = d
            split_idx = i
    if max_dist > eps_sq:
        left = _rdp_open(pts[: split_idx + 1], eps_sq)
        right = _rdp_open(pts[split_idx:], eps_sq)
        return left[:-1] + right
    return [first, last]


def _simplify_closed(pts: List[Tuple[int, int]], epsilon: float) -> List[Tuple[float, float]]:
    fpts = [(float(x), float(y)) for x, y in pts]
    n = len(fpts)
    if n <= 4 or epsilon <= 0.05:
        return fpts
    half = n // 2
    best_a, best_b, max_d = 0, half, -1.0
    for i in range(n):
        opp = (i + half) % n
        d = (fpts[i][0] - fpts[opp][0]) ** 2 + (fpts[i][1] - fpts[opp][1]) ** 2
        if d > max_d:
            max_d = d
            best_a, best_b = i, opp
    ordered = [fpts[(best_a + i) % n] for i in range(n)]
    split_pos = (best_b - best_a) % n
    if split_pos <= 1 or split_pos >= n - 1:
        return fpts
    eps_sq = epsilon * epsilon
    h1 = _rdp_open(ordered[: split_pos + 1], eps_sq)
    h2 = _rdp_open(ordered[split_pos:] + [ordered[0]], eps_sq)
    combined = h1[:-1] + h2[:-1]
    return combined if len(combined) >= 3 else fpts


def _turning_angle_deg(
    prev_pt: Tuple[float, float], curr_pt: Tuple[float, float], next_pt: Tuple[float, float]
) -> float:
    v1x, v1y = curr_pt[0] - prev_pt[0], curr_pt[1] - prev_pt[1]
    v2x, v2y = next_pt[0] - curr_pt[0], next_pt[1] - curr_pt[1]
    m1 = math.hypot(v1x, v1y)
    m2 = math.hypot(v2x, v2y)
    if m1 < 1e-6 or m2 < 1e-6:
        return 0.0
    cos_v = max(-1.0, min(1.0, (v1x * v2x + v1y * v2y) / (m1 * m2)))
    return math.degrees(math.acos(cos_v))


def _loop_to_svg_d(
    loop: List[Tuple[int, int]],
    curve_mode: str,
    corner_threshold: int,
    smoothness: int,
) -> Tuple[str, int]:
    if len(loop) < 3:
        return "", 0

    if curve_mode == "pixel":
        cmds = [f"M{loop[0][0]} {loop[0][1]}"] + [f"L{x} {y}" for x, y in loop[1:]] + ["Z"]
        return " ".join(cmds), len(loop)

    epsilon = 0.2 + (smoothness / 100.0) * 2.2
    pts = _simplify_closed(loop, epsilon)
    n = len(pts)
    if n < 3:
        return "", 0

    if curve_mode == "polygon" or smoothness <= 5:
        cmds = [f"M{_fmt(pts[0][0])} {_fmt(pts[0][1])}"]
        for x, y in pts[1:]:
            cmds.append(f"L{_fmt(x)} {_fmt(y)}")
        cmds.append("Z")
        return " ".join(cmds), n

    corners = [
        _turning_angle_deg(pts[(i - 1) % n], pts[i], pts[(i + 1) % n]) >= corner_threshold
        for i in range(n)
    ]
    smooth_factor = 0.15 + (smoothness / 100.0) * 0.35

    def entry_pt(i: int) -> Tuple[float, float]:
        if corners[i]:
            return pts[i]
        prev_pt, curr_pt = pts[(i - 1) % n], pts[i]
        return (
            curr_pt[0] + (prev_pt[0] - curr_pt[0]) * smooth_factor,
            curr_pt[1] + (prev_pt[1] - curr_pt[1]) * smooth_factor,
        )

    def exit_pt(i: int) -> Tuple[float, float]:
        if corners[i]:
            return pts[i]
        curr_pt, next_pt = pts[i], pts[(i + 1) % n]
        return (
            curr_pt[0] + (next_pt[0] - curr_pt[0]) * smooth_factor,
            curr_pt[1] + (next_pt[1] - curr_pt[1]) * smooth_factor,
        )

    start = entry_pt(0)
    cmds = [f"M{_fmt(start[0])} {_fmt(start[1])}"]
    nodes = 1

    for i in range(n):
        curr = pts[i]
        nxt_idx = (i + 1) % n
        nxt_entry = entry_pt(nxt_idx)
        if corners[i]:
            if i > 0:
                cmds.append(f"L{_fmt(curr[0])} {_fmt(curr[1])}")
                nodes += 1
            if not corners[nxt_idx]:
                cmds.append(f"L{_fmt(nxt_entry[0])} {_fmt(nxt_entry[1])}")
                nodes += 1
        else:
            ex = exit_pt(i)
            cmds.append(f"Q{_fmt(curr[0])} {_fmt(curr[1])} {_fmt(ex[0])} {_fmt(ex[1])}")
            nodes += 1
            if math.hypot(nxt_entry[0] - ex[0], nxt_entry[1] - ex[1]) > 0.25:
                cmds.append(f"L{_fmt(nxt_entry[0])} {_fmt(nxt_entry[1])}")
                nodes += 1

    cmds.append("Z")
    return " ".join(cmds), nodes


def run_vectorization(req: VectorizeRequest) -> VectorizeResponse:
    t0 = time.perf_counter()
    img = _decode_base64_image(req.image_base64)
    rgba = np.array(img, dtype=np.uint8)
    h, w, _ = rgba.shape

    labels, colors, counts = _quantize_rgba(
        rgba=rgba,
        color_mode=req.color_mode,
        color_count=req.color_count,
        binary_threshold=req.binary_threshold,
        ignore_white_background=req.ignore_white_background,
    )

    min_area = max(1, req.filter_speckle)
    visited = np.zeros((h, w), dtype=np.uint8)
    components: List[Tuple[int, List[Tuple[int, int]], int, int, int, int]] = []

    for sy in range(h):
        for sx in range(w):
            cid = int(labels[sy, sx])
            if cid < 0 or visited[sy, sx]:
                continue
            q = deque([(sx, sy)])
            visited[sy, sx] = 1
            pix: List[Tuple[int, int]] = []
            min_x = max_x = sx
            min_y = max_y = sy

            while q:
                cx, cy = q.popleft()
                pix.append((cx, cy))
                if cx < min_x:
                    min_x = cx
                if cx > max_x:
                    max_x = cx
                if cy < min_y:
                    min_y = cy
                if cy > max_y:
                    max_y = cy

                if cx > 0 and not visited[cy, cx - 1] and labels[cy, cx - 1] == cid:
                    visited[cy, cx - 1] = 1
                    q.append((cx - 1, cy))
                if cx + 1 < w and not visited[cy, cx + 1] and labels[cy, cx + 1] == cid:
                    visited[cy, cx + 1] = 1
                    q.append((cx + 1, cy))
                if cy > 0 and not visited[cy - 1, cx] and labels[cy - 1, cx] == cid:
                    visited[cy - 1, cx] = 1
                    q.append((cx, cy - 1))
                if cy + 1 < h and not visited[cy + 1, cx] and labels[cy + 1, cx] == cid:
                    visited[cy + 1, cx] = 1
                    q.append((cx, cy + 1))

            if len(pix) >= min_area:
                components.append((cid, pix, min_x, min_y, max_x, max_y))

    components.sort(key=lambda item: len(item[1]), reverse=True)

    path_lines: List[str] = []
    total_nodes = 0
    for cid, pix, min_x, min_y, max_x, max_y in components:
        loops = _trace_component_loops(pix, min_x, min_y, max_x, max_y)
        if not loops:
            continue
        d_parts: List[str] = []
        for loop in loops:
            d_str, n_cnt = _loop_to_svg_d(
                loop,
                curve_mode=req.curve_mode,
                corner_threshold=req.corner_threshold,
                smoothness=req.smoothness,
            )
            if d_str:
                d_parts.append(d_str)
                total_nodes += n_cnt
        if d_parts:
            fill = colors[cid] if 0 <= cid < len(colors) else "#0F172A"
            path_lines.append(
                f'  <path d="{" ".join(d_parts)}" fill="{fill}" fill-rule="evenodd" />'
            )

    svg_lines = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">',
        *path_lines,
        "</svg>",
    ]
    svg_str = "\n".join(svg_lines)
    svg_bytes = len(svg_str.encode("utf-8"))

    total_colored = sum(counts) or 1
    palette = sorted(
        [
            PaletteSwatch(
                hex=colors[i],
                pixel_count=counts[i],
                ratio=round(counts[i] / total_colored, 4),
            )
            for i in range(len(colors))
            if counts[i] > 0
        ],
        key=lambda s: s.pixel_count,
        reverse=True,
    )

    duration_ms = max(1, int(round((time.perf_counter() - t0) * 1000)))
    return VectorizeResponse(
        svg=svg_str,
        width=w,
        height=h,
        path_count=len(path_lines),
        node_count=total_nodes,
        svg_bytes=svg_bytes,
        palette=palette,
        duration_ms=duration_ms,
    )


# ---------------------------------------------------------------------------
# API Endpoints
# ---------------------------------------------------------------------------


@app.get("/api/health")
def get_health() -> Dict[str, object]:
    return {
        "status": "ok",
        "service": "SuperAI 矢量图标坊本地服务",
        "engine": "pillow+numpy",
        "presets_count": len(PRESETS_STORE),
        "jobs_count": len(JOBS_STORE),
    }


@app.get("/api/presets")
def list_presets() -> Dict[str, object]:
    return {"presets": [p.model_dump() for p in PRESETS_STORE.values()]}


@app.post("/api/presets", status_code=201)
def create_preset(payload: CreatePresetRequest) -> PresetRecord:
    preset_id = f"custom-{uuid.uuid4().hex[:8]}"
    record = PresetRecord(
        id=preset_id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        builtin=False,
        options=payload.options,
    )
    PRESETS_STORE[preset_id] = record
    return record


@app.delete("/api/presets/{preset_id}")
def delete_preset(preset_id: str) -> Dict[str, str]:
    record = PRESETS_STORE.get(preset_id)
    if record is None:
        raise HTTPException(status_code=404, detail="预设不存在")
    if record.builtin:
        raise HTTPException(status_code=400, detail="内置预设不允许删除")
    del PRESETS_STORE[preset_id]
    return {"status": "deleted", "id": preset_id}


@app.post("/api/vectorize", response_model=VectorizeResponse)
def vectorize_image(payload: VectorizeRequest) -> VectorizeResponse:
    try:
        return run_vectorization(payload)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/jobs")
def list_jobs() -> Dict[str, object]:
    return {"jobs": [j.model_dump() for j in JOBS_STORE.values()]}


@app.post("/api/jobs", status_code=201, response_model=JobRecord)
def create_job(payload: JobCreateRequest) -> JobRecord:
    job_id = f"job-{uuid.uuid4().hex[:10]}"
    now = time.time()
    try:
        res = run_vectorization(payload)
        job = JobRecord(
            job_id=job_id,
            input_name=payload.input_name,
            status="completed",
            created_at=now,
            result=res,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    JOBS_STORE[job_id] = job
    return job


@app.get("/api/jobs/{job_id}", response_model=JobRecord)
def get_job(job_id: str) -> JobRecord:
    job = JOBS_STORE.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="任务不存在")
    return job


@app.post("/api/jobs/{job_id}/cancel", response_model=JobRecord)
def cancel_job(job_id: str) -> JobRecord:
    job = JOBS_STORE.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="任务不存在")
    job.status = "cancelled"
    return job


@app.post("/api/batch", response_model=BatchResponse)
def batch_vectorize(payload: BatchRequest) -> BatchResponse:
    batch_id = f"batch-{uuid.uuid4().hex[:8]}"
    results: List[BatchItemResult] = []
    succeeded = 0
    failed = 0

    for item in payload.items:
        try:
            vec = run_vectorization(item)
            results.append(
                BatchItemResult(
                    input_name=item.input_name,
                    status="completed",
                    result=vec,
                )
            )
            succeeded += 1
        except ValueError as exc:
            results.append(
                BatchItemResult(
                    input_name=item.input_name,
                    status="failed",
                    error=str(exc),
                )
            )
            failed += 1

    return BatchResponse(
        batch_id=batch_id,
        total=len(payload.items),
        succeeded=succeeded,
        failed=failed,
        items=results,
    )
