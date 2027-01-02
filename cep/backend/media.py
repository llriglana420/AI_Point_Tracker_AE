#!/usr/bin/env python3
"""FFmpeg preview conversion and frame decoding for OpenTrack."""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

try:
    import numpy as np
except Exception as exc:  # Report a useful CEP event instead of a raw ImportError.
    np = None
    NUMPY_IMPORT_ERROR = str(exc)
try:
    import cv2
except Exception:
    cv2 = None

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

CACHE_VERSION = "ffmpeg-preview-v1"
NO_WINDOW = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0


class MediaError(RuntimeError):
    def __init__(self, code: str, detail: str = ""):
        super().__init__(detail or code)
        self.code = code
        self.detail = detail


def emit(event_type: str, **payload) -> None:
    print(json.dumps({"type": event_type, **payload}, ensure_ascii=False), flush=True)


def resolve_ffmpeg(explicit: str | None = None) -> str:
    if explicit:
        candidate = shutil.which(explicit) or explicit
        if Path(candidate).is_file():
            return str(Path(candidate).resolve())
        raise MediaError("ffmpeg_not_found", candidate)
    system = shutil.which("ffmpeg")
    if system:
        return system
    try:
        import imageio_ffmpeg
        bundled = imageio_ffmpeg.get_ffmpeg_exe()
        if bundled and Path(bundled).is_file():
            return bundled
    except (ImportError, RuntimeError):
        pass
    raise MediaError("ffmpeg_not_found", "Install FFmpeg or imageio-ffmpeg")


def even_preview_size(width: int, height: int, maximum: int = 960) -> tuple[int, int]:
    scale = min(maximum / width, maximum / height, 1.0)
    preview_width = max(2, int(math.floor(width * scale / 2)) * 2)
    preview_height = max(2, int(math.floor(height * scale / 2)) * 2)
    return preview_width, preview_height


def input_args(
    *,
    kind: str,
    input_path: str,
    fps: float,
    sequence_start: int,
    start_frame: int,
) -> list[str]:
    if kind == "sequence":
        return [
            "-framerate", f"{fps:.12f}",
            "-start_number", str(sequence_start + start_frame),
            "-i", input_path,
        ]
    args = []
    if start_frame:
        args += ["-ss", f"{start_frame / fps:.12f}"]
    args += ["-i", input_path]
    return args


def color_filters(color_space: str, output_format: str) -> list[str]:
    filters = []
    if color_space == "linear":
        filters.append(
            "zscale=transferin=linear:transfer=bt709:"
            "primariesin=bt709:primaries=bt709:"
            "matrixin=gbr:matrix=bt709:rangein=full:range=limited"
        )
    filters.append(f"format={output_format}")
    return filters


def compact_error(text: str) -> str:
    lines = [line.strip() for line in str(text or "").splitlines() if line.strip()]
    return " ".join(lines[-5:])[-1200:]


def create_preview(args: argparse.Namespace) -> dict:
    ffmpeg = resolve_ffmpeg(args.ffmpeg)
    width = args.width
    height = args.height
    fps = args.fps
    if width <= 0 or height <= 0 or not math.isfinite(fps) or fps <= 0:
        raise MediaError("invalid_source", "Invalid source dimensions or frame rate")
    if args.trim_start < 0 or args.trim_end <= args.trim_start:
        raise MediaError("invalid_source", "Invalid preview range")
    frame_count = args.trim_end - args.trim_start
    if not args.cache_source:
        raise MediaError("invalid_source", "Preview cache source is required")
    cache_source = Path(args.cache_source).expanduser().resolve()
    if not cache_source.is_file():
        raise MediaError("source_missing", str(cache_source))

    if args.output:
        output = Path(args.output).expanduser().resolve()
    else:
        stat = cache_source.stat()
        cache_root = Path(args.cache_dir).expanduser().resolve() if args.cache_dir else (
            Path.home() / ".cache" / "ai-point-tracker" / "previews"
        )
        key_data = {
            "version": CACHE_VERSION,
            "source": str(cache_source),
            "size": stat.st_size,
            "mtime": stat.st_mtime_ns,
            "kind": args.source_kind,
            "color": args.color_space,
            "fps": fps,
            "width": width,
            "height": height,
            "sequenceStart": args.sequence_start,
            "trimStart": args.trim_start,
            "trimEnd": args.trim_end,
            "maxSize": args.max_size,
        }
        key = hashlib.sha256(
            json.dumps(key_data, ensure_ascii=False, sort_keys=True).encode("utf-8")
        ).hexdigest()[:24]
        output = cache_root / f"preview-{key}.mp4"
    output.parent.mkdir(parents=True, exist_ok=True)
    if output.is_file() and output.stat().st_size > 1024:
        result = {
            "path": str(output),
            "previewStartFrame": args.trim_start,
            "width": width,
            "height": height,
            "fps": fps,
            "cached": True,
        }
        emit("preview", **result)
        return result

    preview_width, preview_height = even_preview_size(width, height, args.max_size)
    filters = []
    if args.color_space == "linear":
        filters.extend(color_filters("linear", "yuv420p")[:-1])
    filters.append(f"scale={preview_width}:{preview_height}")
    filters.append("format=yuv420p")
    temporary = output.with_name(output.stem + ".partial.mp4")
    command = [ffmpeg, "-y", "-hide_banner", "-loglevel", "error", "-nostdin"]
    command += input_args(
        kind=args.source_kind,
        input_path=str(Path(args.input).expanduser().resolve()),
        fps=fps,
        sequence_start=args.sequence_start,
        start_frame=args.trim_start,
    )
    command += [
        "-map", "0:v:0",
        "-an", "-sn", "-dn",
        "-vf", ",".join(filters),
        "-frames:v", str(frame_count),
        "-r", f"{fps:.12f}",
        "-c:v", "libx264",
        "-preset", "veryfast",
        "-crf", "20",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        "-progress", "pipe:1",
        "-nostats",
        str(temporary),
    ]
    process = subprocess.Popen(
        command,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        creationflags=NO_WINDOW,
    )
    last_percent = -1
    assert process.stdout is not None
    assert process.stderr is not None
    try:
        for line in process.stdout:
            line = line.strip()
            if not line.startswith("frame="):
                continue
            try:
                frame = int(line.split("=", 1)[1].strip())
            except ValueError:
                continue
            percent = min(99, round(frame * 100 / frame_count))
            if percent != last_percent:
                last_percent = percent
                emit("progress", current=frame, total=frame_count, percent=percent)
        stderr = process.stderr.read()
        return_code = process.wait()
    finally:
        process.stdout.close()
        process.stderr.close()
        if process.poll() is None:
            process.kill()
            process.wait()
    if return_code != 0 or not temporary.is_file() or temporary.stat().st_size <= 1024:
        raise MediaError("decode_failed", compact_error(stderr) or f"FFmpeg exited with {return_code}")
    os.replace(temporary, output)
    emit("progress", current=frame_count, total=frame_count, percent=100)
    result = {
        "path": str(output),
        "previewStartFrame": args.trim_start,
        "width": width,
        "height": height,
        "fps": fps,
        "cached": False,
    }
    emit("preview", **result)
    return result


class FFmpegFrameSource:
    """Random-access BGR frames with bounded memory and directional chunking."""

    def __init__(
        self,
        *,
        ffmpeg: str,
        kind: str,
        input_path: str,
        color_space: str,
        width: int,
        height: int,
        fps: float,
        frame_count: int,
        sequence_start: int,
        trim_start: int,
        trim_end: int,
    ):
        self.ffmpeg = ffmpeg
        self.kind = kind
        self.input_path = input_path
        self.color_space = color_space
        self.width = width
        self.height = height
        self.fps = fps
        self.frame_count = frame_count
        self.sequence_start = sequence_start
        self.trim_start = trim_start
        self.trim_end = trim_end
        self.cache: list[np.ndarray] = []
        self.cache_start = 0
        self.last_index: int | None = None
        frame_bytes = width * height * 3
        self.chunk_size = max(1, min(32, (256 * 1024 * 1024) // frame_bytes))

    def read(self, frame_index: int, reverse: bool = False) -> np.ndarray:
        if frame_index < self.trim_start or frame_index >= self.trim_end:
            raise MediaError("invalid_source", f"Frame {frame_index} is outside the requested range")
        cache_end = self.cache_start + len(self.cache)
        if not self.cache or frame_index < self.cache_start or frame_index >= cache_end:
            if reverse:
                start = max(self.trim_start, frame_index - self.chunk_size + 1)
                count = frame_index - start + 1
            else:
                start = frame_index
                count = min(self.chunk_size, self.trim_end - start)
            self.cache = self.decode_chunk(start, count)
            self.cache_start = start
        self.last_index = frame_index
        return self.cache[frame_index - self.cache_start].copy()

    def decode_chunk(self, start: int, count: int) -> list[np.ndarray]:
        if count <= 0:
            raise MediaError("decode_failed", "Empty FFmpeg chunk")
        command = [self.ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin"]
        command += input_args(
            kind=self.kind,
            input_path=self.input_path,
            fps=self.fps,
            sequence_start=self.sequence_start,
            start_frame=start,
        )
        filters = color_filters(self.color_space, "bgr24")
        command += [
            "-map", "0:v:0",
            "-an", "-sn", "-dn",
            "-vf", ",".join(filters),
            "-frames:v", str(count),
            "-f", "rawvideo",
            "-pix_fmt", "bgr24",
            "-fps_mode", "passthrough",
            "pipe:1",
        ]
        process = subprocess.Popen(
            command,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            creationflags=NO_WINDOW,
        )
        assert process.stdout is not None
        assert process.stderr is not None
        frame_bytes = self.width * self.height * 3
        frames = []
        try:
            for _ in range(count):
                data = read_exact(process.stdout, frame_bytes)
                if len(data) != frame_bytes:
                    break
                frames.append(np.frombuffer(data, dtype=np.uint8).reshape((self.height, self.width, 3)).copy())
            process.stdout.close()
            stderr = process.stderr.read().decode("utf-8", errors="replace")
            return_code = process.wait()
        finally:
            process.stdout.close()
            process.stderr.close()
            if process.poll() is None:
                process.kill()
                process.wait()
        if return_code != 0 or len(frames) != count:
            raise MediaError(
                "decode_failed",
                compact_error(stderr) or f"Decoded {len(frames)} of {count} requested frames",
            )
        return frames

    def close(self) -> None:
        self.cache = []


class ImageFolderFrameSource:
    """Reads an After Effects Render Queue PNG sequence listed in a manifest JSON."""

    def __init__(self, manifest_path: str, trim_start: int | None = None, trim_end: int | None = None):
        manifest_file = Path(manifest_path).expanduser().resolve()
        if not manifest_file.is_file():
            raise MediaError("source_missing", str(manifest_file))
        data = json.loads(manifest_file.read_text(encoding="utf-8-sig"))
        files = data.get("files") or []
        if not files:
            raise MediaError("decode_failed", "PNG sequence manifest is empty")
        self.files = [str(Path(p).expanduser().resolve()) for p in files]
        self.start_frame = int(data.get("start_frame", data.get("startFrame", 0)))
        self.end_frame = self.start_frame + len(self.files)
        self.trim_start = self.start_frame if trim_start is None else max(self.start_frame, int(trim_start))
        self.trim_end = self.end_frame if trim_end is None else min(self.end_frame, int(trim_end))
        self.width = int(data.get("width") or 0)
        self.height = int(data.get("height") or 0)
        self.fps = float(data.get("fps") or 0)
        self.last_index: int | None = None

    def read(self, frame_index: int, reverse: bool = False) -> np.ndarray:
        if cv2 is None:
            raise MediaError("decode_failed", "OpenCV is unavailable for PNG sequence reading")
        if frame_index < self.trim_start or frame_index >= self.trim_end:
            raise MediaError("invalid_source", f"Frame {frame_index} is outside the requested range")
        path = self.files[frame_index - self.start_frame]
        try:
            raw = np.fromfile(path, dtype=np.uint8)
            frame = cv2.imdecode(raw, cv2.IMREAD_COLOR) if raw.size else None
        except OSError:
            frame = None
        if frame is None:
            raise MediaError("decode_failed", f"Could not read PNG frame: {path}")
        self.last_index = frame_index
        return frame

    def close(self) -> None:
        self.last_index = None


_CUT_HANN = None


def frame_cut_score(prev_bgr: np.ndarray, next_bgr: np.ndarray, thumb_width: int = 160) -> float:
    """Scene-cut score in ~[0, 1] robust to lighting/glow tint pulses and camera pan/shake.

    1) Motion-compensates global translation via phase correlation on 64x64 luma, then
       measures residual luma MAE (lighting tint on dark pixels barely moves luma).
    2) Uses Wasserstein CDF distance of the luma histogram (no discrete bin-edge jumps)
       and mean chroma shift, BOTH gated by residual luma change so color-grade/glow
       pulses on an unchanged shot stay far below cut thresholds.
    """
    if cv2 is None or np is None:
        raise MediaError("decode_failed", "OpenCV/NumPy required for scene cut detection")
    if prev_bgr is None or next_bgr is None:
        raise MediaError("decode_failed", "Empty frame passed to scene cut detector")

    global _CUT_HANN
    if _CUT_HANN is None:
        _CUT_HANN = cv2.createHanningWindow((64, 64), cv2.CV_32F)

    ga = cv2.resize(cv2.cvtColor(prev_bgr, cv2.COLOR_BGR2GRAY), (64, 64), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
    gb = cv2.resize(cv2.cvtColor(next_bgr, cv2.COLOR_BGR2GRAY), (64, 64), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
    try:
        (dx, dy), _ = cv2.phaseCorrelate(ga, gb, _CUT_HANN)
    except cv2.error:
        dx, dy = 0.0, 0.0
    if not np.isfinite(dx) or not np.isfinite(dy) or abs(dx) > 20 or abs(dy) > 20:
        dx, dy = 0.0, 0.0
    gb_al = cv2.warpAffine(gb, np.float32([[1, 0, -dx], [0, 1, -dy]]), (64, 64), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    al_mae = float(np.abs(ga[10:-10, 10:-10] - gb_al[10:-10, 10:-10]).mean())

    h1 = cv2.calcHist([ga], [0], None, [32], [0, 1]).flatten()
    h1 /= float(h1.sum()) or 1.0
    h2 = cv2.calcHist([gb], [0], None, [32], [0, 1]).flatten()
    h2 /= float(h2.sum()) or 1.0
    emd_luma = min(1.0, float(np.abs(np.cumsum(h1) - np.cumsum(h2)).mean()) * 4.0)

    ca = prev_bgr.astype(np.float32)
    cb = next_bgr.astype(np.float32)
    dr = (ca[:, :, 2] - ca[:, :, 0]).mean() - (cb[:, :, 2] - cb[:, :, 0]).mean()
    dg = (ca[:, :, 1] - ca[:, :, 0]).mean() - (cb[:, :, 1] - cb[:, :, 0]).mean()
    color_diff = min(1.0, (abs(float(dr)) + abs(float(dg))) / 127.5 * 2.0)

    gate = min(1.0, max(0.0, (al_mae - 0.022) / 0.04))
    return float(0.45 * min(1.0, al_mae * 3.2) + gate * (0.30 * emd_luma + 0.25 * color_diff))


def cuts_from_scores(scores: list[float], start_frame: int, threshold: float) -> list[dict]:
    """Convert boundary scores into cut records. Score i compares frame start+i and start+i+1,
    so the returned 'frame' is the FIRST frame of the new shot (start+i+1)."""
    out = []
    for i, value in enumerate(scores):
        score = float(value)
        if score >= threshold:
            out.append({"frame": int(start_frame) + i + 1, "score": round(score, 4)})
    return out


def _rotated_templates(base_bgr: np.ndarray, scales: tuple, angles: range):
    """Yield (template, angle, scale) for a square patch, cropping inner border-artifact-free square after rotation."""
    size = int(base_bgr.shape[0])
    for angle in angles:
        rad = math.radians(angle)
        factor = math.cos(rad) + abs(math.sin(rad))
        big = int(math.ceil(size * factor))
        pad = (big - size) // 2 + 2
        padded = cv2.copyMakeBorder(base_bgr, pad, pad, pad, pad, cv2.BORDER_REPLICATE)
        matrix = cv2.getRotationMatrix2D((padded.shape[1] / 2.0, padded.shape[0] / 2.0), angle, 1.0)
        rot = cv2.warpAffine(padded, matrix, (padded.shape[1], padded.shape[0]), flags=cv2.INTER_LINEAR)
        inner = max(10, int(round(size / factor)))
        c = (rot.shape[0] - inner) // 2
        inner_patch = rot[c:c + inner, c:c + inner]
        for scale in scales:
            pw = max(10, int(round(inner * scale)))
            templ = inner_patch if pw == inner else cv2.resize(inner_patch, (pw, pw), interpolation=cv2.INTER_LINEAR)
            yield templ, float(angle), float(scale)


def _match_rotated_roi(
    roi_bgr: np.ndarray, origin_x: int, origin_y: int, base_bgr: np.ndarray,
    scales: tuple, angles: range, angle_penalty: float = 0.0
):
    rh, rw = roi_bgr.shape[:2]
    best = None
    best_metric = None
    for templ, angle, scale in _rotated_templates(base_bgr, scales, angles):
        if templ.shape[0] > rh or templ.shape[1] > rw:
            continue
        # Guard against OpenCV TM_CCOEFF_NORMED returning bogus 1.0 on near-uniform templates (0/0).
        t_std = float(cv2.cvtColor(templ, cv2.COLOR_BGR2GRAY).std())
        if t_std < 2.5:
            continue
        result = cv2.matchTemplate(roi_bgr, templ, cv2.TM_CCOEFF_NORMED)
        result = np.clip(np.nan_to_num(result, nan=0.0), -1.0, 1.0)
        _, max_val, _, max_loc = cv2.minMaxLoc(result)
        if max_val <= -0.999:
            continue
        metric = float(max_val) - abs(float(angle)) * float(angle_penalty)
        if best is None or metric > best_metric:
            best = (float(max_val), origin_x + max_loc[0] + templ.shape[1] * 0.5, origin_y + max_loc[1] + templ.shape[0] * 0.5, angle, scale)
            best_metric = metric
    return best


def _match_two_stage_roi(
    roi_bgr: np.ndarray,
    origin_x: int,
    origin_y: int,
    base_bgr: np.ndarray,
    scales: tuple,
    max_angle: int = 80,
    fine_half_width: int = 9,
):
    """Coarse angle sweep (10 deg step up to +-max_angle) followed by 1 deg refinement around best."""
    coarse_angles = range(-int(max_angle), int(max_angle) + 1, 10)
    # Mild penalty for large rotations breaks 90-degree texture-symmetry aliases (e.g. +64 deg vs true -26 deg).
    coarse_best = _match_rotated_roi(roi_bgr, origin_x, origin_y, base_bgr, scales, coarse_angles, angle_penalty=0.0005)
    if coarse_best is None:
        return None
    center_angle = int(round(coarse_best[3]))
    lo = max(-(int(max_angle) + 5), center_angle - int(fine_half_width))
    hi = min(int(max_angle) + 5, center_angle + int(fine_half_width))
    fine_angles = range(lo, hi + 1, 1)
    fine_best = _match_rotated_roi(roi_bgr, origin_x, origin_y, base_bgr, scales, fine_angles)
    if fine_best is not None and fine_best[0] >= coarse_best[0] - 0.002:
        return fine_best
    return coarse_best


def match_patch_on_frame(
    ref_bgr: np.ndarray,
    target_bgr: np.ndarray,
    cx: float,
    cy: float,
    patch_size: int = 0,
    scales: tuple = (0.85, 1.0, 1.18),
    min_std: float = 4.0,
    search_radius_frac: float = 0.32,
    min_score: float = 0.5,
    work_width: int = 960,
) -> dict:
    """Rotation-aware contextual patch transfer on a normalized working width.

    patch_size is in working-resolution pixels (0 = auto ~6.7% of working width).
    Searches a local window around (cx, cy) first for continuity, then falls back to full-frame search.
    """
    if cv2 is None or np is None:
        raise MediaError("decode_failed", "OpenCV/NumPy required for patch matching")
    th, tw = target_bgr.shape[:2]
    rh, rw = ref_bgr.shape[:2]
    w_w = int(min(work_width, rw, tw))
    s_ref = w_w / float(rw)
    s_tgt = w_w / float(tw)
    h_ref = max(2, int(round(rh * s_ref)))
    h_tgt = max(2, int(round(th * s_tgt)))
    ref_s = cv2.resize(ref_bgr, (w_w, h_ref), interpolation=cv2.INTER_AREA) if w_w != rw else ref_bgr
    tgt_s = cv2.resize(target_bgr, (w_w, h_tgt), interpolation=cv2.INTER_AREA) if w_w != tw else target_bgr

    size = int(patch_size) if patch_size and patch_size > 0 else max(24, int(round(w_w * 0.067)))
    size = min(size, w_w - 2, h_ref - 2)
    if size < 12:
        size = min(12, w_w, h_ref)
    half = size // 2
    px, py = float(cx) * s_ref, float(cy) * s_ref
    x0 = max(0, min(w_w - size, int(round(px)) - half))
    y0 = max(0, min(h_ref - size, int(round(py)) - half))
    patch = ref_s[y0:y0 + size, x0:x0 + size]
    if patch.shape[0] < 8 or patch.shape[1] < 8:
        return {"x": float(cx), "y": float(cy), "score": 0.0, "scale": 1.0, "reason": "no_window"}
    gray_std = float(cv2.cvtColor(patch, cv2.COLOR_BGR2GRAY).std())
    if gray_std < min_std:
        return {"x": float(cx), "y": float(cy), "score": 0.0, "scale": 1.0, "reason": "uniform_patch"}

    pcx, pcy = x0 + half, y0 + half

    # Stage 1: local continuity window around previous position (avoids jumping to another similar object far away).
    rad = int(round(w_w * max(0.05, search_radius_frac)))
    rx0 = max(0, pcx - rad)
    ry0 = max(0, pcy - rad)
    rx1 = min(w_w, pcx + rad)
    ry1 = min(h_tgt, pcy + rad)
    near_best = None
    if rx1 - rx0 >= 12 and ry1 - ry0 >= 12:
        near_best = _match_two_stage_roi(tgt_s[ry0:ry1, rx0:rx1], rx0, ry0, patch, scales)
    if near_best is not None and near_best[0] >= min_score:
        chosen = near_best
    else:
        # Stage 2: wider full-frame fallback when local window does not hold a confident match.
        full_best = _match_two_stage_roi(tgt_s, 0, 0, patch, scales)
        if full_best is None:
            return {"x": float(cx), "y": float(cy), "score": 0.0, "scale": 1.0, "reason": "no_window"}
        chosen = full_best

    score, wx, wy, angle, scale = chosen
    reason = "ok" if score >= min_score else "low_score"
    out_x = float(max(0.0, min(float(tw - 1), wx / s_tgt)))
    out_y = float(max(0.0, min(float(th - 1), wy / s_tgt)))
    return {
        "x": round(out_x, 2), "y": round(out_y, 2),
        "score": round(float(score), 4), "scale": round(float(scale), 3), "angle": angle, "reason": reason,
    }


def _open_clip_source(args: argparse.Namespace):
    if getattr(args, "image_manifest", None):
        source = ImageFolderFrameSource(
            args.image_manifest,
            getattr(args, "trim_start", 0),
            getattr(args, "trim_end", None) or None,
        )
        return source, None
    ffmpeg = resolve_ffmpeg(getattr(args, "ffmpeg", None))
    source = FFmpegFrameSource(
        ffmpeg=ffmpeg,
        kind=args.source_kind,
        input_path=str(Path(args.input).expanduser().resolve()),
        color_space=getattr(args, "color_space", "srgb"),
        width=int(args.width),
        height=int(args.height),
        fps=float(args.fps),
        frame_count=int(args.frame_count or 0),
        sequence_start=int(args.sequence_start or 0),
        trim_start=int(args.trim_start),
        trim_end=int(args.trim_end),
    )
    return source, ffmpeg


class SceneCutAccumulator:
    """Streaming cut detector with transition-episode clustering and persistence check.

    Real cuts are instantaneous and irreversible: after one boundary frame the new
    scene immediately stabilizes, and comparing a clean frame before the transition
    with a settled frame after it gives roughly the same scene difference as the
    peak boundary spike. Flying foreground occluders (leaves, hands, motion blur)
    create multi-frame bursts whose peak spike mostly vanishes once the object passes.

    Keeps only a tiny rolling buffer of thumbnails (~16 frames * ~62 KB < 1 MB).
    """

    def __init__(self, threshold: float, max_flash_gap: int = 4, cluster_gap: int | None = None, tail_window: int = 3):
        self.threshold = float(threshold)
        self.cluster_gap = int(cluster_gap if cluster_gap is not None else max(2, int(max_flash_gap)))
        self.tail_window = max(1, int(tail_window))
        self.min_persist_ratio = 0.5
        self.prev_small = None
        self.last_candidate_frame = None
        self.open_cluster = None
        self.pending_clusters: list[dict] = []
        self.accepted: list[dict] = []
        self.recent: list[tuple[int, np.ndarray]] = []

    def _thumb_at(self, frame_idx: int):
        for idx, thumb in self.recent:
            if idx == frame_idx:
                return thumb
        return None

    def _latest_idx(self) -> int:
        return self.recent[-1][0] if self.recent else -1

    def _eval_cluster(self, cluster: dict) -> dict | None:
        start_f = int(cluster["frames"][0])
        end_f = int(cluster["frames"][-1])
        pre_thumb = cluster["pre_thumb"]
        if pre_thumb is None:
            return None

        # Choose settled post frame shortly after the episode whose next pair is calmest.
        best_post_idx = end_f + 1
        best_next_score = float("inf")
        found_post = False
        for off in range(self.tail_window + 1):
            p = end_f + 1 + off
            cur_thumb = self._thumb_at(p)
            if cur_thumb is None:
                continue
            nxt_thumb = self._thumb_at(p + 1)
            next_score = float(frame_cut_score(cur_thumb, nxt_thumb)) if nxt_thumb is not None else 0.0
            if next_score < best_next_score:
                best_next_score = next_score
                best_post_idx = p
                found_post = True
        if not found_post:
            # Scan ends right after burst: use last available frame as post reference.
            best_post_idx = max(end_f, self._latest_idx())
            best_next_score = 0.0
        post_thumb = self._thumb_at(best_post_idx)
        if post_thumb is None:
            post_thumb = self.prev_small if best_post_idx >= end_f else pre_thumb
        if post_thumb is None:
            return None

        peak_score = float(cluster["peak_score"])
        cross_score = float(frame_cut_score(pre_thumb, post_thumb))
        persist_ratio = cross_score / max(peak_score, 1e-6)
        settle_limit = max(0.08, self.threshold * 0.8)
        cross_min = max(0.05, self.threshold * 0.5)

        ok = (
            persist_ratio >= self.min_persist_ratio
            and cross_score >= cross_min
            and best_next_score < settle_limit
        )
        if ok:
            return {"frame": start_f, "score": round(peak_score, 4)}
        return None

    def _flush_pending(self, final: bool = False) -> None:
        while self.pending_clusters:
            end_f = int(self.pending_clusters[0]["frames"][-1])
            if not final and self._latest_idx() < end_f + self.tail_window + 2:
                break
            cluster = self.pending_clusters.pop(0)
            item = self._eval_cluster(cluster)
            if item is not None:
                self.accepted.append(item)

    def push(self, idx: int, small: np.ndarray) -> None:
        idx = int(idx)
        self.recent.append((idx, small))
        if len(self.recent) > self.tail_window + self.cluster_gap + 14:
            self.recent.pop(0)

        if self.prev_small is not None:
            if self.open_cluster is not None and (idx - self.open_cluster["frames"][-1]) > self.cluster_gap:
                self.pending_clusters.append(self.open_cluster)
                self.open_cluster = None
            score = float(frame_cut_score(self.prev_small, small))
            if score >= self.threshold:
                if self.open_cluster is None:
                    self.open_cluster = {
                        "frames": [idx],
                        "pre_thumb": self.prev_small,
                        "peak_score": score,
                    }
                else:
                    self.open_cluster["frames"].append(idx)
                    self.open_cluster["peak_score"] = max(self.open_cluster["peak_score"], score)
                self.last_candidate_frame = idx
        self.prev_small = small
        self._flush_pending(final=False)

    def cuts(self) -> list[dict]:
        if self.open_cluster is not None:
            self.pending_clusters.append(self.open_cluster)
            self.open_cluster = None
        self._flush_pending(final=True)
        return sorted(self.accepted, key=lambda item: item["frame"])


def scan_scene_cuts(args: argparse.Namespace) -> dict:
    threshold = float(args.threshold) if args.threshold and args.threshold > 0 else 0.11
    trim_start = int(args.trim_start)
    trim_end = int(args.trim_end)
    details = []
    last_score = -1

    if getattr(args, "image_manifest", None):
        source = ImageFolderFrameSource(args.image_manifest, trim_start, trim_end)
        acc = SceneCutAccumulator(threshold)
        try:
            for idx in range(trim_start, trim_end):
                cur = source.read(idx)
                acc.push(idx, cur)
                done = idx - trim_start + 1
                pct = min(99, round(done * 100 / max(1, trim_end - trim_start)))
                if pct != last_score and done % 10 == 0:
                    last_score = pct
                    emit("progress", current=done, total=trim_end - trim_start, percent=pct)
        finally:
            source.close()
        found = acc.cuts()
    else:
        if cv2 is None:
            raise MediaError("decode_failed", "OpenCV is required for scene cut detection")
        ffmpeg = resolve_ffmpeg(getattr(args, "ffmpeg", None))
        if trim_end <= trim_start:
            raise MediaError("invalid_source", "Invalid scene scan range")
        src_w = int(args.width or 0)
        src_h = int(args.height or 0)
        if src_w > 0 and src_h > 0:
            scale = min(192.0 / src_w, 1.0)
            tw = max(2, int(src_w * scale) // 2 * 2)
            th = max(2, int(src_h * scale) // 2 * 2)
        else:
            raise MediaError("invalid_source", "Source width and height are required for scene scan")
        command = [ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin"]
        command += input_args(
            kind=args.source_kind,
            input_path=str(Path(args.input).expanduser().resolve()),
            fps=float(args.fps or 25.0),
            sequence_start=int(args.sequence_start or 0),
            start_frame=trim_start,
        )
        count = trim_end - trim_start
        command += [
            "-map", "0:v:0", "-an", "-sn", "-dn",
            "-vf", f"scale={tw}:{th},format=bgr24",
            "-frames:v", str(count),
            "-f", "rawvideo", "-pix_fmt", "bgr24", "-fps_mode", "passthrough",
            "pipe:1",
        ]
        frame_bytes = tw * th * 3
        process = subprocess.Popen(
            command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, creationflags=NO_WINDOW
        )
        assert process.stdout is not None
        acc = SceneCutAccumulator(threshold)
        read_count = 0
        try:
            for offset in range(count):
                data = read_exact(process.stdout, frame_bytes)
                if len(data) != frame_bytes:
                    break
                small = np.frombuffer(data, dtype=np.uint8).reshape((th, tw, 3)).copy()
                acc.push(trim_start + read_count, small)
                read_count += 1
                pct = min(99, round(read_count * 100 / count))
                if pct != last_score and read_count % 15 == 0:
                    last_score = pct
                    emit("progress", current=read_count, total=count, percent=pct)
            process.stdout.close()
            stderr = process.stderr.read().decode("utf-8", errors="replace")
            rc = process.wait()
        finally:
            process.stdout.close()
            process.stderr.close()
            if process.poll() is None:
                process.kill()
                process.wait()
        if read_count < 2:
            raise MediaError("decode_failed", compact_error(stderr) or "FFmpeg could not read frames for scene scan")
        found = acc.cuts()
        result = {
            "cuts": [item["frame"] for item in found],
            "details": found,
            "threshold": threshold,
            "scannedFrames": read_count,
            "trimStart": trim_start,
            "trimEnd": trim_end,
        }
        if args.json_out:
            out_path = Path(args.json_out).expanduser().resolve()
            out_path.parent.mkdir(parents=True, exist_ok=True)
            out_path.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
        emit("scenes", **result)
        return result

    result = {
        "cuts": [item["frame"] for item in found],
        "details": found,
        "threshold": threshold,
        "scannedFrames": trim_end - trim_start,
        "trimStart": trim_start,
        "trimEnd": trim_end,
    }
    if args.json_out:
        out_path = Path(args.json_out).expanduser().resolve()
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    emit("scenes", **result)
    return result


def run_match_patch(args: argparse.Namespace) -> dict:
    jobs_path = Path(args.jobs).expanduser().resolve()
    spec = json.loads(jobs_path.read_text(encoding="utf-8-sig"))
    threshold = float(spec.get("threshold", 0.45))
    jobs = spec.get("jobs") or []
    trim_start = int(args.trim_start)
    trim_end = int(args.trim_end)
    source, _ = _open_clip_source(args)
    grouped: dict[tuple, list] = {}
    for job in jobs:
        pair_key = (int(job["refFrame"]), int(job["targetFrame"]))
        grouped.setdefault(pair_key, []).append(job)

    results = []
    try:
        for (ref_idx, target_idx), group_jobs in grouped.items():
            ref_frame = source.read(ref_idx)
            target_frame = source.read(target_idx)
            for job in group_jobs:
                patch_size = int(job.get("patchSize") or args.patch_size or 0)
                match = match_patch_on_frame(
                    ref_frame, target_frame,
                    float(job["x"]), float(job["y"]), patch_size=patch_size,
                    min_score=threshold,
                )
                ok = match["reason"] == "ok" and match["score"] >= threshold
                results.append({
                    "key": str(job["key"]),
                    "groupId": job.get("groupId"),
                    "frame": target_idx,
                    "refFrame": ref_idx,
                    "x": match["x"],
                    "y": match["y"],
                    "score": match["score"],
                    "angle": match.get("angle", 0),
                    "threshold": threshold,
                    "ok": ok,
                    "reason": "ok" if ok else match["reason"],
                })
            emit("progress", current=len(results), total=len(jobs), percent=round(len(results) * 100 / max(1, len(jobs))))
    finally:
        source.close()

    out = {"threshold": threshold, "results": results}
    if args.json_out:
        out_path = Path(args.json_out).expanduser().resolve()
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    emit("matched", count=len(results))
    return out


def read_exact(stream, size: int) -> bytes:
    chunks = []
    remaining = size
    while remaining:
        data = stream.read(remaining)
        if not data:
            break
        chunks.append(data)
        remaining -= len(data)
    return b"".join(chunks)


def probe_video(input_path: str, ffmpeg: str | None = None) -> dict:
    """Inspect codec metadata through FFmpeg, which is already required by the backend."""
    executable = resolve_ffmpeg(ffmpeg)
    source = Path(input_path).expanduser().resolve()
    if not source.is_file():
        raise MediaError("source_missing", str(source))
    try:
        process = subprocess.run(
            [executable, "-hide_banner", "-i", str(source)],
            capture_output=True, text=True, encoding="utf-8", errors="replace",
            timeout=20, creationflags=NO_WINDOW,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise MediaError("decode_failed", str(exc)) from exc
    info_text = process.stderr or ""
    video_line = next((line.strip() for line in info_text.splitlines() if "Video:" in line), "")
    if not video_line:
        raise MediaError("decode_failed", "No video stream found")
    marker = video_line.split("Video:", 1)[1].strip()
    codec = marker.split()[0].strip() if marker.split() else ""
    profile_match = re.search(r"\(([^)]+)\)", marker)
    profile = profile_match.group(1) if profile_match else ""
    pix_match = re.search(r"\b(yuv[a-zA-Z0-9_]*|gbr[a-zA-Z0-9_]*|rgb[a-zA-Z0-9_]*)\b", marker)
    pixel_format = pix_match.group(1) if pix_match else ""
    # CEP's reliable direct path is 8-bit H.264 yuv420p. HEVC, AV1, VP9, ProRes
    # and 10-bit H.264 use the cached FFmpeg conversion instead of gambling on
    # codec/container behavior inside an older Chromium build.
    direct_preview = codec == "h264" and pixel_format in ("yuv420p", "yuvj420p")
    codec_label = codec.upper() if codec else "UNKNOWN"
    if profile and profile.lower() not in codec_label.lower():
        codec_label += f" ({profile})"
    return {
        "codec": codec or "unknown",
        "profile": profile,
        "pixelFormat": pixel_format,
        "displayName": codec_label,
        "directPreview": direct_preview,
    }


def make_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("preview", "probe", "scenes", "match-patch", "frame-server"))
    parser.add_argument("--ffmpeg", default=None)
    parser.add_argument("--source-kind", choices=("movie", "sequence"), default="movie")
    parser.add_argument("--input", default="")
    parser.add_argument("--cache-source", default=None)
    parser.add_argument("--color-space", choices=("srgb", "linear"), default="srgb")
    parser.add_argument("--sequence-start", type=int, default=0)
    parser.add_argument("--fps", type=float, default=25.0)
    parser.add_argument("--width", type=int, default=0)
    parser.add_argument("--height", type=int, default=0)
    parser.add_argument("--frame-count", type=int, default=None)
    parser.add_argument("--trim-start", type=int, default=0)
    parser.add_argument("--trim-end", type=int, default=0)
    parser.add_argument("--cache-dir", default=None)
    parser.add_argument("--output", default=None)
    parser.add_argument("--max-size", type=int, default=960)
    parser.add_argument("--source-frame-count", type=int, default=None)
    parser.add_argument("--threshold", type=float, default=0.11)
    parser.add_argument("--jobs", default=None)
    parser.add_argument("--patch-size", type=int, default=0, help="Patch size in normalized 960px working width pixels (0 = auto)")
    parser.add_argument("--image-manifest", default=None)
    parser.add_argument("--json-out", default=None)
    return parser



def run_frame_server(args: argparse.Namespace) -> None:
    """Long-lived stdin/stdout worker serving exact frames by absolute source index as JPEG base64.
    Protocol: one JSON object per line {"id": n, "frame": idx} -> {"type": "frame", "id": n, "frame": idx, "data": "..."}.
    Exits cleanly on stdin EOF or {"cmd": "quit"}.
    """
    ffmpeg = resolve_ffmpeg(args.ffmpeg)
    src_path = str(Path(args.input).expanduser().resolve())
    end_limit = int(args.source_frame_count or args.frame_count or 0)
    if end_limit <= 0:
        end_limit = 10_000_000
    reader = None
    max_w = max(64, min(int(args.max_size or 960), int(args.width or args.max_size or 960)))
    for raw in sys.stdin:
        line = raw.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except Exception:
            continue
        if not isinstance(req, dict):
            continue
        if req.get("cmd") == "quit":
            break
        req_id = req.get("id")
        try:
            frame_index = int(req.get("frame"))
            if frame_index < 0 or frame_index >= end_limit:
                raise MediaError("invalid_source", f"Frame {frame_index} outside [0, {end_limit})")
            if reader is None:
                reader = FFmpegFrameSource(
                    ffmpeg=ffmpeg,
                    kind=args.source_kind,
                    input_path=src_path,
                    color_space=args.color_space,
                    width=int(args.width),
                    height=int(args.height),
                    fps=float(args.fps or 25.0),
                    frame_count=end_limit,
                    sequence_start=int(args.sequence_start or 0),
                    trim_start=0,
                    trim_end=end_limit,
                )
            bgr = reader.read(frame_index)
            if bgr.shape[1] > max_w:
                th = max(2, int(round(bgr.shape[0] * max_w / float(bgr.shape[1]))))
                small = cv2.resize(bgr, (max_w, th), interpolation=cv2.INTER_LINEAR)
            else:
                small = bgr
            ok, buf = cv2.imencode(".jpg", small, [int(cv2.IMWRITE_JPEG_QUALITY), 86])
            if not ok:
                raise MediaError("decode_failed", "JPEG encoding failed")
            emit("frame", id=req_id, frame=frame_index, width=int(small.shape[1]), height=int(small.shape[0]),
                 data=base64.b64encode(buf.tobytes()).decode("ascii"))
        except Exception as exc:
            emit("frame-error", id=req_id, frame=req.get("frame"), message=str(exc)[:300])
    if reader is not None:
        reader.close()


def main() -> int:
    raw_mode = sys.argv[1] if len(sys.argv) > 1 else ""
    if raw_mode == "frame-server":
        args = make_parser().parse_args()
        run_frame_server(args)
        return 0
    if raw_mode != "probe" and np is None:
        emit(
            "error", code="dependencies_missing", dependencies=["numpy"],
            message="NumPy is unavailable. Run install.bat from the OpenTrack package.",
        )
        return 2
    args = make_parser().parse_args()
    if args.mode == "probe":
        try:
            emit("codec", **probe_video(args.input, args.ffmpeg))
            return 0
        except MediaError as exc:
            emit("error", code=exc.code, message=exc.detail[:1200])
            return 1
        except Exception as exc:
            emit("error", code="preview_failed", message=str(exc)[:1200])
            return 1
    if args.mode in ("scenes", "match-patch"):
        if cv2 is None:
            emit("error", code="dependencies_missing", message="OpenCV is required for scene cut features")
            return 2
        try:
            if args.mode == "scenes":
                scan_scene_cuts(args)
            else:
                if not args.jobs:
                    raise MediaError("invalid_source", "--jobs file is required for match-patch")
                run_match_patch(args)
            return 0
        except MediaError as exc:
            emit("error", code=exc.code, message=exc.detail[:1200])
            return 1
        except Exception as exc:
            emit("error", code="preview_failed", message=str(exc)[:1200])
            return 1
    try:
        create_preview(args)
        return 0
    except MediaError as exc:
        emit("error", code=exc.code, message=exc.detail[:1200])
        return 1
    except Exception as exc:
        emit("error", code="preview_failed", message=str(exc)[:1200])
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
