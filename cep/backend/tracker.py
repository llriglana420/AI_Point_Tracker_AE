#!/usr/bin/env python3
"""TAPNext++ backend for the OpenTrack CEP panel.

Prints newline-delimited JSON events to stdout and writes a track JSON file.
The original standalone CLI remains in the repository root.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import math
import os
import sys
import time
import traceback
import urllib.request
from pathlib import Path

try:
    import cv2
except Exception:
    cv2 = None
try:
    import numpy as np
except Exception:
    np = None
try:
    import torch
except Exception:
    torch = None

import media

# CEP reads both pipes as UTF-8, independently of the Windows console code page.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

VERSION = "1.0.19b"
LANGUAGE = "ru"
MESSAGES = {
    "ru": {
        "points_format": "Точки должны иметь формат x,y или x,y;x,y",
        "points_required": "Нужна хотя бы одна точка в формате x,y",
        "points_finite": "Координаты точек должны быть конечными числами",
        "checkpoint_not_found": "Чекпоинт не найден: {path}",
        "checkpoint_download": "Качаю модель — только один раз ({resolution}×{resolution})",
        "checkpoint_repair": "Файл модели повреждён — скачиваю заново (только один раз)…",
        "checkpoint_retry": "Скачанный файл модели не открылся. Повторяю загрузку один раз…",
        "cuda_unavailable": "CUDA выбрана в настройках, но PyTorch не видит CUDA",
        "video_not_found": "Видео не найдено: {path}",
        "visual_forward_only": "Видео с визуализацией поддерживается только при --direction forward",
        "opencv_open": "OpenCV не может открыть видео: {path}",
        "ffmpeg_not_found": "FFmpeg не найден. Укажите путь в настройках или установите imageio-ffmpeg.",
        "ffmpeg_decode": "FFmpeg не смог прочитать кадр {frame}: {detail}",
        "dimensions_failed": "Не удалось определить размер видео",
        "fps_failed": "Не удалось определить частоту кадров видео",
        "no_frames": "Видео не содержит кадров",
        "invalid_range": "Выберите более 1-го кадра для трека — некорректный диапазон {start}…{end} при {count} кадрах",
        "query_outside": "Опорный кадр {frame} вне диапазона {start}…{end}",
        "point_outside": "Точка должна находиться внутри кадра {width}×{height}",
        "initializing": "Инициализация TAPNext++ ({resolution}, {device})… Первый запуск может занять 20–60 секунд.",
        "model_loaded": "Модель загружена. Начинаю отслеживание…",
        "output_create_failed": "Не удалось создать видео: {path}",
        "frame_read_failed": "Не удалось прочитать кадр {frame}",
        "no_track_frames": "Трекер не вернул ни одного кадра",
        "dependencies_missing": "Не установлены зависимости: {packages}. Запустите install.bat из установочного архива OpenTrack.",
        "crop_refine_start": "Уточнение точности на кропах (второй проход)…",
        "blur_smoothed_log": "Сглажено кадров с размытием: {count}",
    },
    "en": {
        "points_format": "Points must use the x,y or x,y;x,y format",
        "points_required": "Provide at least one point in x,y format",
        "points_finite": "Point coordinates must be finite numbers",
        "checkpoint_not_found": "Checkpoint not found: {path}",
        "checkpoint_download": "Downloading the model — this happens only once ({resolution}×{resolution})",
        "checkpoint_repair": "Model file is corrupted — downloading it again (only once)…",
        "checkpoint_retry": "Downloaded model file failed to load. Retrying the download once…",
        "cuda_unavailable": "CUDA is selected, but PyTorch cannot detect CUDA",
        "video_not_found": "Video not found: {path}",
        "visual_forward_only": "Visualization video is supported only with --direction forward",
        "opencv_open": "OpenCV cannot open the video: {path}",
        "ffmpeg_not_found": "FFmpeg was not found. Set its path in Settings or install imageio-ffmpeg.",
        "ffmpeg_decode": "FFmpeg could not read frame {frame}: {detail}",
        "dimensions_failed": "Could not determine video dimensions",
        "fps_failed": "Could not determine the video frame rate",
        "no_frames": "The video contains no frames",
        "invalid_range": "Select more than 1 frame for tracking — invalid range {start}…{end} for {count} frames",
        "query_outside": "Query frame {frame} is outside the range {start}…{end}",
        "point_outside": "The point must be inside the {width}×{height} frame",
        "initializing": "Initializing TAPNext++ ({resolution}, {device})… The first run may take 20–60 seconds.",
        "model_loaded": "Model loaded. Starting tracking…",
        "output_create_failed": "Could not create the video: {path}",
        "frame_read_failed": "Could not read frame {frame}",
        "no_track_frames": "The tracker returned no frames",
        "dependencies_missing": "Required dependencies are missing: {packages}. Run install.bat from the OpenTrack package.",
        "crop_refine_start": "Refining accuracy on crops (second pass)…",
        "blur_smoothed_log": "Smoothed blurred frames: {count}",
    },
}


def set_language(language: str | None) -> None:
    global LANGUAGE
    LANGUAGE = "en" if language == "en" else "ru"


def missing_dependencies() -> list[str]:
    missing = []
    if np is None:
        missing.append("numpy")
    if cv2 is None:
        missing.append("opencv-python")
    if torch is None:
        missing.append("torch")
    if importlib.util.find_spec("tapnet") is None:
        missing.append("tapnet")
    return missing


def text(key: str, **params) -> str:
    template = MESSAGES[LANGUAGE].get(key, MESSAGES["en"].get(key, key))
    return template.format(**params)


CKPT_URLS = {
    256: "https://storage.googleapis.com/dm-tapnet/tapnextpp/tapnextpp_ckpt.pt",
    512: "https://storage.googleapis.com/gresearch/tapnextpp/tapnextpp_512.ckpt",
}
CKPT_NAMES = {
    256: ("tapnextpp_256.ckpt", "tapnextpp_ckpt.pt"),
    512: ("tapnextpp_512.ckpt",),
}


def emit(event_type: str, **payload) -> None:
    print(json.dumps({"type": event_type, **payload}, ensure_ascii=False), flush=True)


def parse_points(value: str) -> np.ndarray:
    try:
        points = np.array(
            [[float(component) for component in token.split(",")]
             for token in value.split(";")],
            dtype=np.float32,
        )
    except (TypeError, ValueError) as exc:
        raise ValueError(text("points_format")) from exc
    if points.ndim != 2 or points.shape[1] != 2 or len(points) == 0:
        raise ValueError(text("points_required"))
    if not np.isfinite(points).all():
        raise ValueError(text("points_finite"))
    return points


def checkpoint_candidates(resolution: int) -> list[Path]:
    backend_dir = Path(__file__).resolve().parent
    extension_dir = backend_dir.parent
    development_root = extension_dir.parent
    roots = (
        backend_dir / "weights",
        extension_dir / "weights",
        development_root / "weights",
        Path.home() / ".cache" / "tapnextpp",
    )
    return [root / name for root in roots for name in CKPT_NAMES[resolution]]


def is_user_cache_checkpoint(resolution: int, checkpoint_path: str) -> bool:
    """True only for files inside ~/.cache/tapnextpp (safe to delete and re-download)."""
    try:
        resolved = Path(checkpoint_path).expanduser().resolve()
        cache_dir = (Path.home() / ".cache" / "tapnextpp").resolve()
        return resolved.parent == cache_dir and resolved.name in CKPT_NAMES[resolution]
    except OSError:
        return False


def download_checkpoint(url: str, destination: Path, resolution: int, interval: float = 0.5) -> Path:
    """Stream a checkpoint to `<destination>.part` and atomically rename on completion.

    Emits `checkpoint_progress` JSON events with MB, speed and ETA so the panel never
    sits silent during the ~2.5 GB download. Never leaves a half-written file at destination.
    """
    destination.parent.mkdir(parents=True, exist_ok=True)
    part_path = destination.with_name(destination.name + ".part")
    try:
        if part_path.exists():
            part_path.unlink()
    except OSError:
        pass

    emit("stage", stage="downloading_checkpoint", message=text("checkpoint_download", resolution=resolution))
    emit("log", message=text("checkpoint_download", resolution=resolution))

    chunk_size = 2 * 1024 * 1024
    start_time = time.monotonic()
    last_emit = start_time
    done = 0
    total = 0
    try:
        with urllib.request.urlopen(url, timeout=60) as response:
            total = int(response.headers.get("Content-Length") or 0) if response.headers else 0
            with open(part_path, "wb") as out:
                while True:
                    chunk = response.read(chunk_size)
                    if not chunk:
                        break
                    out.write(chunk)
                    done += len(chunk)
                    now = time.monotonic()
                    if now - last_emit >= interval:
                        last_emit = now
                        emit_checkpoint_progress(done, total, start_time, resolution)
                out.flush()
                os.fsync(out.fileno())
        emit_checkpoint_progress(done, total or done, start_time, resolution, force_complete=True)
        os.replace(part_path, destination)
    except BaseException:
        try:
            if part_path.exists():
                part_path.unlink()
        except OSError:
            pass
        raise
    return destination


def emit_checkpoint_progress(done: int, total: int, start_time: float, resolution: int, force_complete: bool = False) -> None:
    elapsed = max(0.001, time.monotonic() - start_time)
    speed_mbps = (done / (1024 * 1024)) / elapsed
    downloaded_mb = done / (1024 * 1024)
    total_mb = total / (1024 * 1024) if total > 0 else 0.0
    percent = round(min(100.0, done * 100.0 / total), 1) if total > 0 else 0.0
    remaining_seconds = ((total - done) / (1024 * 1024)) / speed_mbps if (total > done and speed_mbps > 0) else 0
    emit(
        "checkpoint_progress",
        percent=100.0 if force_complete else percent,
        downloaded=done,
        total=total,
        downloadedMb=round(downloaded_mb, 1),
        totalMb=round(total_mb, 1),
        speedMbps=round(speed_mbps, 2),
        etaSeconds=int(round(remaining_seconds)),
        message=text("checkpoint_download", resolution=resolution),
    )


def load_checkpoint(resolution: int, explicit_path: str | None) -> str:
    if explicit_path:
        checkpoint = Path(explicit_path).expanduser().resolve()
        if not checkpoint.is_file():
            raise FileNotFoundError(text("checkpoint_not_found", path=checkpoint))
        return str(checkpoint)

    for candidate in checkpoint_candidates(resolution):
        if candidate.is_file():
            return str(candidate)

    cache = Path.home() / ".cache" / "tapnextpp"
    cache.mkdir(parents=True, exist_ok=True)
    destination = cache / CKPT_NAMES[resolution][0]
    download_checkpoint(CKPT_URLS[resolution], destination, resolution)
    return str(destination)


def build_model_from_checkpoint(resolution: int, checkpoint: str, device: str, half_precision: bool, explicit_path: str | None):
    """Load TAPNext++ checkpoint; heal a corrupt cached download once by re-fetching it."""
    from tapnet.tapnextpp.votsp2026.model import TAPNextPP

    def _create(path_str: str):
        return TAPNextPP.from_checkpoint(
            path_str,
            device=device,
            input_resolution=resolution,
            half_precision=half_precision,
        )

    try:
        return _create(checkpoint)
    except Exception:
        if explicit_path or not is_user_cache_checkpoint(resolution, checkpoint):
            raise
        emit("log", message=text("checkpoint_retry"))
        corrupt_path = Path(checkpoint)
        try:
            corrupt_path.unlink()
        except OSError:
            pass
        fresh_path = download_checkpoint(CKPT_URLS[resolution], corrupt_path, resolution)
        try:
            return _create(str(fresh_path))
        except Exception:
            emit("log", message=text("checkpoint_repair"))
            raise


def resolve_device(requested: str) -> str:
    if requested == "auto":
        return "cuda" if torch.cuda.is_available() else "cpu"
    if requested == "cuda" and not torch.cuda.is_available():
        raise RuntimeError(text("cuda_unavailable"))
    return requested


def build_payload(
    *,
    width: int,
    height: int,
    fps: float,
    start_frame: int,
    source_frame_count: int,
    points_text: str,
    points: np.ndarray,
    tracks: np.ndarray,
    visibles: np.ndarray,
    query_frame: int | None = None,
    direction: str = "forward",
    trim_start: int | None = None,
    trim_end: int | None = None,
    drift: np.ndarray | None = None,
    crop_refine: bool = False,
) -> dict:
    return {
        "version": VERSION,
        "generator": "OpenTrack / TAPNext++",
        "resolution": [width, height],
        "fps": float(fps),
        "start_frame": int(start_frame),
        "query_frame": int(start_frame if query_frame is None else query_frame),
        "direction": direction,
        "trim_start": int(start_frame if trim_start is None else trim_start),
        "trim_end": int(source_frame_count if trim_end is None else trim_end),
        "source_frame_count": int(source_frame_count),
        "frame_count": int(tracks.shape[0]),
        "duration": float(tracks.shape[0] / fps),
        "points": points_text,
        "query_points": points.astype(float).tolist(),
        "crop_refine": bool(crop_refine),
        "tracks": [
            {
                "point": index,
                "positions": tracks[:, index, :].astype(float).tolist(),
                "occluded": [bool(value) for value in ~visibles[:, index]],
                "drift": [bool(value) for value in drift[:, index]] if drift is not None else [False] * tracks.shape[0],
            }
            for index in range(len(points))
        ],
    }


def pass_frame_indices(query: int, trim_start: int, trim_end: int, reverse: bool):
    if reverse:
        return range(query, trim_start - 1, -1)
    return range(query, trim_end)


def smooth_startup_positions(positions, fade_frames: int) -> np.ndarray:
    """Gently blend the first `fade_frames` of a model pass toward a local quadratic trend.

    `positions` is (M, 2) for one point or (M, P, 2) for P points in pass-visit order
    (query frame first, then walking away from the query). Index 0 (the query point)
    and everything past `fade_frames` are left untouched; visibility is untouched.
    With `fade_frames <= 0` the input is returned unchanged (exact dtype and values).
    """
    arr = np.asarray(positions)
    if fade_frames <= 0 or arr.shape[0] < 4:
        return arr.copy()
    was_2d = arr.ndim == 2
    if was_2d:
        arr = arr[:, None, :]
    arr = arr.astype(float, copy=False)
    out = np.array(arr, dtype=np.asarray(positions).dtype, copy=True)
    total = arr.shape[0]
    window = min(total, 12)
    x = np.arange(window, dtype=float)
    fade_limit = min(total - 1, int(fade_frames))
    for point_index in range(arr.shape[1]):
        series = arr[:window, point_index, :]
        coeff_x = np.polyfit(x, series[:, 0], 2)
        coeff_y = np.polyfit(x, series[:, 1], 2)
        for k in range(1, fade_limit + 1):
            weight = 0.5 * (1.0 + np.cos(np.pi * k / float(fade_frames)))
            trend_x = float(np.polyval(coeff_x, k))
            trend_y = float(np.polyval(coeff_y, k))
            current_x, current_y = float(arr[k, point_index, 0]), float(arr[k, point_index, 1])
            out[k, point_index, 0] = current_x + weight * (trend_x - current_x)
            out[k, point_index, 1] = current_y + weight * (trend_y - current_y)
    if was_2d:
        out = out[:, 0, :]
    return out


def extract_patch(gray: np.ndarray, cx: float, cy: float, half: int) -> np.ndarray | None:
    """Extract (2*half+1)^2 gray patch centered near (cx, cy) with border replication."""
    h, w = gray.shape[:2]
    x = int(round(cx)) - half
    y = int(round(cy)) - half
    size = half * 2 + 1
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(w, x + size), min(h, y + size)
    if x1 - x0 < size // 2 or y1 - y0 < size // 2:
        return None
    crop = gray[y0:y1, x0:x1]
    pad_l, pad_r = x0 - x, (x + size) - x1
    pad_t, pad_b = y0 - y, (y + size) - y1
    if pad_l or pad_r or pad_t or pad_b:
        crop = cv2.copyMakeBorder(crop, max(0, pad_t), max(0, pad_b), max(0, pad_l), max(0, pad_r), cv2.BORDER_REPLICATE)
    return crop


def ncc_between(a: np.ndarray, b: np.ndarray) -> float:
    if a is None or b is None or a.shape != b.shape:
        return 0.0
    af = a.astype(np.float32).ravel()
    bf = b.astype(np.float32).ravel()
    af -= af.mean()
    bf -= bf.mean()
    denom = float(np.linalg.norm(af) * np.linalg.norm(bf))
    if denom < 1e-6:
        return 1.0 if float(np.std(a)) < 1.0 and float(np.std(b)) < 1.0 else 0.0
    return float(np.dot(af, bf) / denom)


def blur_aware_smooth(
    tracks: np.ndarray,
    sharpness: np.ndarray,
    visible: np.ndarray,
    anchor_index: int,
    sigma: float = 3.0,
) -> tuple[np.ndarray, int]:
    """Adaptive smoothing of high-frequency jitter on out-of-focus (blurred) segments.

    tracks: (N, P, 2); sharpness: (N, P) Laplacian variance; visible: (N, P) bool.
    Frames whose local sharpness is near or above the point's median sharpness are untouched.
    Anchor frame is pinned exactly. Returns (smoothed_tracks, count_of_smoothed_frames).
    """
    arr = np.asarray(tracks, dtype=np.float64)
    n, p, _ = arr.shape
    out = arr.copy()
    if n < 7 or cv2 is None:
        return out.astype(np.float32 if np.asarray(tracks).dtype == np.float32 else np.float64), 0
    radius = max(4, int(round(sigma * 3)))
    offsets = np.arange(-radius, radius + 1, dtype=np.float64)
    kernel = np.exp(-(offsets ** 2) / (2.0 * sigma * sigma))
    smoothed_frames = 0

    for pi in range(p):
        vis = np.asarray(visible[:, pi], dtype=bool)
        sh = np.asarray(sharpness[:, pi], dtype=np.float64)
        base_pool = sh[vis & np.isfinite(sh) & (sh > 0)]
        if base_pool.size < 5:
            continue
        median_sh = float(np.median(base_pool))
        if median_sh <= 0:
            continue
        rel = sh / median_sh
        blur_w = np.clip((0.45 - rel) / 0.35, 0.0, 1.0)
        invis_w = np.where(~vis, 0.55, 0.0)
        w = np.clip(blur_w * 0.9 + invis_w, 0.0, 0.92)
        # Never smooth unblurred occluded/discontinuity jumps hard; keep query anchor exact
        w[anchor_index] = 0.0

        for i in range(n):
            if w[i] < 0.05:
                continue
            lo, hi = max(0, i - radius), min(n, i + radius + 1)
            local_k = kernel[(lo - (i - radius)):(hi - (i - radius))].copy()
            # Exclude anchor and far-jump outliers from neighborhood average
            dev = np.linalg.norm(arr[lo:hi, pi, :] - arr[i, pi, :][None, :], axis=1)
            local_k[dev > 200.0] = 0.0
            local_k[i - lo] = max(local_k[i - lo], 0.25)
            ksum = float(local_k.sum())
            if ksum <= 1e-6:
                continue
            target = (arr[lo:hi, pi, :] * local_k[:, None]).sum(axis=0) / ksum
            out[i, pi, :] = arr[i, pi, :] * (1.0 - w[i]) + target * w[i]
            smoothed_frames += 1

    if np.asarray(tracks).dtype == np.float32:
        return out.astype(np.float32), smoothed_frames
    return out, smoothed_frames


def detect_drift_flags(
    tracks: np.ndarray,
    visible: np.ndarray,
    ncc_peak: np.ndarray,
    ncc_here: np.ndarray,
    offset_px: np.ndarray,
    sharpness: np.ndarray,
    min_ncc: float,
    min_offset_px: float,
    min_streak: int = 3,
) -> np.ndarray:
    """Flag sustained slow drift: shifted patch matches much better than current point position.

    Only considers non-occluded frames that are not heavily blurred and have a close-by
    template peak better than the point's own patch by >= 0.08 NCC. Isolated single-frame
    spikes are ignored; only runs of >= min_streak frames become drift flags.
    """
    n, p = np.asarray(visible).shape
    flags = np.zeros((n, p), dtype=bool)
    for pi in range(p):
        vis = np.asarray(visible[:, pi], dtype=bool)
        sh = np.asarray(sharpness[:, pi], dtype=np.float64)
        pool = sh[vis & (sh > 0)]
        med_sh = float(np.median(pool)) if pool.size else 1.0
        for i in range(n):
            if not vis[i] or i == 0:
                continue
            if sh[i] < med_sh * 0.30:
                continue  # blur frame handled by blur_aware_smooth, not drift flag
            if (
                ncc_peak[i, pi] >= min_ncc
                and offset_px[i, pi] >= min_offset_px
                and (ncc_peak[i, pi] - ncc_here[i, pi]) >= 0.08
            ):
                flags[i, pi] = True
        # Remove short bursts (flicker false positives) of length < min_streak
        start = None
        for i in range(n + 1):
            active = flags[i, pi] if i < n else False
            if active and start is None:
                start = i
            elif not active and start is not None:
                if i - start < min_streak:
                    flags[start:i, pi] = False
                start = None
    return flags


class Pass2FrameReader:
    """Fresh source reader for the crop-refinement pass (independent of Pass 1 reader position)."""

    def __init__(self, args, width: int, height: int, fps: float, source_frame_count: int, trim_start: int, trim_end: int):
        self.cap = None
        self.image_source = None
        self.ffmpeg_source = None
        self.kind = "cap"
        if getattr(args, "image_manifest", None):
            self.image_source = media.ImageFolderFrameSource(args.image_manifest, trim_start, trim_end)
            self.kind = "image"
        elif getattr(args, "use_ffmpeg", False):
            ffmpeg_path = media.resolve_ffmpeg(getattr(args, "ffmpeg", None))
            self.ffmpeg_source = media.FFmpegFrameSource(
                ffmpeg=ffmpeg_path,
                kind=args.source_kind,
                input_path=str(Path(args.input or args.video).expanduser().resolve()),
                color_space=getattr(args, "source_color_space", "srgb"),
                width=width,
                height=height,
                fps=fps,
                frame_count=source_frame_count,
                sequence_start=int(getattr(args, "source_sequence_start", 0) or 0),
                trim_start=trim_start,
                trim_end=trim_end,
            )
            self.kind = "ffmpeg"
        else:
            if cv2 is None:
                raise RuntimeError("OpenCV required for video crop refinement")
            video_path = args.input if (args.source_kind == "sequence" and args.input) else args.video
            self.cap = cv2.VideoCapture(str(video_path))
            if not self.cap.isOpened():
                raise RuntimeError(text("opencv_open", path=video_path))

    def read(self, index: int, reverse: bool = False) -> np.ndarray:
        if self.image_source is not None:
            return self.image_source.read(index, reverse=reverse)
        if self.ffmpeg_source is not None:
            return self.ffmpeg_source.read(index, reverse=reverse)
        if reverse or getattr(self, "_last", None) is None or index != self._last + 1:
            self.cap.set(cv2.CAP_PROP_POS_FRAMES, index)
        ok, frame = self.cap.read()
        if not ok:
            raise RuntimeError(text("frame_read_failed", frame=index))
        self._last = index
        return frame

    def close(self) -> None:
        for obj in (self.image_source, self.ffmpeg_source):
            if obj is not None:
                try:
                    obj.close()
                except Exception:
                    pass
        if self.cap is not None:
            self.cap.release()


def crop_box_for_positions(positions_slice: np.ndarray, width: int, height: int, max_crop: int) -> tuple[int, int, int]:
    """Square crop (x0, y0, size) enclosing positions with generous margin, clamped inside frame."""
    pts = np.asarray(positions_slice, dtype=np.float64)
    finite = pts[np.isfinite(pts).all(axis=1)]
    if not finite.size:
        cx, cy = width / 2.0, height / 2.0
        half_span_x = half_span_y = 0.0
    else:
        cx = float((finite[:, 0].min() + finite[:, 0].max()) * 0.5)
        cy = float((finite[:, 1].min() + finite[:, 1].max()) * 0.5)
        half_span_x = float((finite[:, 0].max() - finite[:, 0].min()) * 0.5)
        half_span_y = float((finite[:, 1].max() - finite[:, 1].min()) * 0.5)
    side = int(round(max(224.0, max(half_span_x, half_span_y) * 2.0 * 1.45 + 48.0)))
    side = min(int(max_crop), side, int(min(width, height)))
    size = max(32, side)
    x0 = int(round(cx - size / 2.0))
    y0 = int(round(cy - size / 2.0))
    x0 = max(0, min(int(width - size), x0))
    y0 = max(0, min(int(height - size), y0))
    return x0, y0, size


def segment_ranges(start_frame: int, trim_start: int, trim_end: int, direction: str, seg_len: int = 96, overlap: int = 12):
    """List of (frame_list, is_reverse) segment walk orders starting at query and walking outward.

    Overlap (12 frames) between neighbours guarantees smooth crossfades; step is seg_len-overlap > 0.
    """
    seg_len = max(16, int(seg_len))
    overlap = max(2, min(int(overlap), seg_len // 3))
    result = []
    if direction in ("backward", "both"):
        hi = start_frame + 1
        while hi > trim_start:
            lo = max(trim_start, hi - seg_len)
            result.append((list(range(hi - 1, lo - 1, -1)), True))
            if lo <= trim_start:
                break
            nxt_hi = lo + overlap
            if nxt_hi >= hi:
                nxt_hi = lo
            hi = nxt_hi
    if direction in ("forward", "both"):
        lo = start_frame
        while lo < trim_end:
            hi = min(trim_end, lo + seg_len)
            result.append((list(range(lo, hi)), False))
            if hi >= trim_end:
                break
            nxt_lo = hi - overlap
            if nxt_lo <= lo:
                nxt_lo = hi
            lo = nxt_lo
    return result


def crop_refine_tracks(
    model,
    args,
    ordered_frames: list,
    track_array: np.ndarray,
    width: int,
    height: int,
    trim_start: int,
    trim_end: int,
) -> tuple[np.ndarray, int]:
    """Second tracking pass on fixed square crops per segment cluster.

    Each cluster of nearby points is tracked inside a fixed crop box for a segment,
    so model recurrent state stays in one coordinate space. Results map back to source
    coordinates and blend with overlap crossfades; implausible jumps fall back to Pass 1.
    """
    out = np.array(track_array, dtype=np.float32, copy=True)
    n_frames, n_points, _ = out.shape
    if n_frames == 0 or n_points == 0:
        return out, 0
    frame_row = {int(f): i for i, f in enumerate(ordered_frames)}
    auto_crop = int(round(min(512.0, max(224.0, min(width, height) * 0.45))))
    max_crop = int(getattr(args, "crop_size", 0) or auto_crop)
    max_crop = max(128, min(int(min(width, height)), max_crop))
    overlap = 12
    segments = segment_ranges(
        int(args.start_frame), trim_start, trim_end, args.direction, seg_len=96, overlap=overlap
    )
    total_work = sum(len(frames) for frames, _ in segments) * max(1, min(n_points, 3))
    processed_work = 0
    last_pct = -1
    refined_pixels = 0
    reader = Pass2FrameReader(args, width, height, args.fps or 24.0, args.source_frame_count or ordered_frames[-1] + 1, trim_start, trim_end)

    try:
        for seg_frames, reverse in segments:
            if not seg_frames:
                continue
            # Gather coarse positions (K, P, 2) in source space
            rows = [frame_row[f] for f in seg_frames if f in frame_row]
            seg_walk = [f for f in seg_frames if f in frame_row]
            if not rows:
                continue
            coarse_k = out[rows]  # shape (len(rows), P, 2)
            K = len(rows)
            assigned = [False] * n_points
            clusters = []
            for pi in range(n_points):
                if assigned[pi]:
                    continue
                cluster = [pi]
                assigned[pi] = True
                for pj in range(pi + 1, n_points):
                    if assigned[pj]:
                        continue
                    cand = cluster + [pj]
                    pts_c = coarse_k[:, cand, :].reshape(-1, 2)
                    span_x = float(pts_c[:, 0].max() - pts_c[:, 0].min()) if len(pts_c) else 0.0
                    span_y = float(pts_c[:, 1].max() - pts_c[:, 1].min()) if len(pts_c) else 0.0
                    # Two points share a crop only if both fit comfortably inside max_crop square
                    if max(span_x, span_y) <= max_crop * 0.52:
                        cluster.append(pj)
                        assigned[pj] = True
                clusters.append(cluster)

            for cluster in clusters:
                pts_c = coarse_k[:, cluster, :].reshape(-1, 2)
                x0, y0, size = crop_box_for_positions(pts_c, width, height, max_crop)
                q_idx = len(cluster)
                acc_sum = np.zeros((K, q_idx, 2), dtype=np.float64)
                acc_w = np.zeros((K, q_idx), dtype=np.float64)
                max_dev = max(70.0, size * 0.35)
                inner_margin = size * 0.05
                state = None

                for k, f in enumerate(seg_walk):
                    frame = reader.read(f, reverse=reverse)
                    crop = frame[y0:y0 + size, x0:x0 + size]
                    if crop.shape[0] < 16 or crop.shape[1] < 16:
                        state = None
                        continue
                    if state is None:
                        q_local = np.array([
                            [np.clip(coarse_k[k, pi, 0] - x0, 4, size - 5),
                             np.clip(coarse_k[k, pi, 1] - y0, 4, size - 5)]
                            for pi in cluster
                        ], dtype=np.float32)
                        pos_c, vis_c, state = model.track_frame(crop, query_points_xy=q_local)
                    else:
                        pos_c, vis_c, state = model.track_frame(crop, state=state)

                    pos_c = np.asarray(pos_c, dtype=np.float32)
                    for ci in range(q_idx):
                        pi = cluster[ci]
                        cx_local, cy_local = float(pos_c[ci, 0]), float(pos_c[ci, 1])
                        if not (np.isfinite(cx_local) and np.isfinite(cy_local)) or not bool(vis_c[ci]):
                            continue
                        if cx_local < inner_margin or cx_local > size - inner_margin or cy_local < inner_margin or cy_local > size - inner_margin:
                            continue
                        sx, sy = cx_local + x0, cy_local + y0
                        dev = float(np.hypot(sx - coarse_k[k, pi, 0], sy - coarse_k[k, pi, 1]))
                        if dev > max_dev:
                            continue  # wild jump -> keep Pass 1 position on this frame
                        # Trapezoid overlap weight for smooth crossfade at segment joins
                        w_k = 1.0
                        if seg_walk[0] != int(args.start_frame) and k < overlap:
                            w_k = min(w_k, (k + 1) / float(overlap + 1))
                        if k >= K - overlap and not (seg_walk[-1] == trim_end - 1 and not reverse) and not (seg_walk[-1] == trim_start and reverse):
                            w_k = min(w_k, (K - k) / float(overlap + 1))
                        acc_sum[k, ci] += np.array([sx, sy], dtype=np.float64) * w_k
                        acc_w[k, ci] += w_k

                    processed_work += max(1, q_idx)
                    pct = min(99, int(round(processed_work * 100.0 / max(1, total_work))))
                    if pct != last_pct and pct % 3 == 0:
                        last_pct = pct
                        emit("progress", current=processed_work, total=max(1, total_work), frame=int(f), direction="forward" if not reverse else "backward", percent=pct, phase="crop_refine")

                for ci, pi in enumerate(cluster):
                    for k in range(K):
                        if acc_w[k, ci] > 1e-6:
                            refined = acc_sum[k, ci] / acc_w[k, ci]
                            out[rows[k], pi, :] = refined.astype(np.float32)
                            refined_pixels += 1
    finally:
        reader.close()

    return out, refined_pixels


def draw_points(frame, position, visible, colors) -> None:
    height, width = frame.shape[:2]
    for point_index in range(len(position)):
        x, y = np.rint(position[point_index]).astype(int)
        color = (0, 0, 255) if not visible[point_index] else colors[point_index]
        radius = 6 if not visible[point_index] else 4
        if 0 <= x < width and 0 <= y < height:
            cv2.circle(frame, (int(x), int(y)), radius, color, -1)
            cv2.circle(frame, (int(x), int(y)), radius + 2, (255, 255, 255), 1)


def run(args: argparse.Namespace) -> dict:
    set_language(getattr(args, "lang", "ru"))
    video_path = Path(args.video).expanduser().resolve()
    if not video_path.is_file():
        raise FileNotFoundError(text("video_not_found", path=video_path))
    if args.out and not args.no_video and args.direction != "forward":
        raise ValueError(text("visual_forward_only"))

    points = parse_points(args.points)
    use_ffmpeg = bool(getattr(args, "use_ffmpeg", False))
    input_path = str(Path(getattr(args, "input", None) or args.video).expanduser().resolve())
    cap = None
    ffmpeg_source = None
    image_source = None
    image_manifest = getattr(args, "image_manifest", None)
    ffmpeg_path = None

    records_by_frame: dict[int, tuple[np.ndarray, np.ndarray]] = {}
    output_video = None
    writer = None
    try:
        if image_manifest:
            image_source = media.ImageFolderFrameSource(
                image_manifest,
                int(args.trim_start),
                int(args.trim_end) if args.trim_end is not None else None,
            )
            width = int(image_source.width or args.source_width or 0)
            height = int(image_source.height or args.source_height or 0)
            source_frame_count = int(args.source_frame_count or image_source.end_frame)
            fps = float(args.fps or image_source.fps or 0)
            use_ffmpeg = False
        elif use_ffmpeg:
            try:
                ffmpeg_path = media.resolve_ffmpeg(getattr(args, "ffmpeg", None))
            except media.MediaError as exc:
                raise RuntimeError(text("ffmpeg_not_found")) from exc
            width = int(args.source_width or 0)
            height = int(args.source_height or 0)
            source_frame_count = int(args.source_frame_count or 0)
            fps = float(args.fps or 0)
        else:
            cap = cv2.VideoCapture(str(video_path))
            if not cap.isOpened():
                raise RuntimeError(text("opencv_open", path=video_path))
            width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
            height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
            source_frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
            fps = float(cap.get(cv2.CAP_PROP_FPS))
        if width <= 0 or height <= 0:
            raise RuntimeError(text("dimensions_failed"))
        if not math.isfinite(fps) or fps <= 0:
            raise RuntimeError(text("fps_failed"))
        if source_frame_count <= 0:
            raise RuntimeError(text("no_frames"))

        trim_start = args.trim_start
        trim_end = source_frame_count if args.trim_end is None else args.trim_end
        if trim_start < 0 or trim_end > source_frame_count or trim_start >= trim_end:
            raise ValueError(text(
                "invalid_range", start=trim_start, end=trim_end, count=source_frame_count
            ))
        if args.start_frame < trim_start or args.start_frame >= trim_end:
            raise ValueError(text(
                "query_outside", frame=args.start_frame, start=trim_start, end=trim_end - 1
            ))
        if (
            np.any(points[:, 0] < 0)
            or np.any(points[:, 0] >= width)
            or np.any(points[:, 1] < 0)
            or np.any(points[:, 1] >= height)
        ):
            raise ValueError(text("point_outside", width=width, height=height))

        if image_manifest:
            # Already opened above; skip OpenCV VideoCapture / FFmpeg source setup.
            pass
        elif use_ffmpeg:
            ffmpeg_source = media.FFmpegFrameSource(
                ffmpeg=ffmpeg_path,
                kind=args.source_kind,
                input_path=input_path,
                color_space=args.source_color_space,
                width=width,
                height=height,
                fps=fps,
                frame_count=source_frame_count,
                sequence_start=args.source_sequence_start,
                trim_start=trim_start,
                trim_end=trim_end,
            )

        passes = []
        if args.direction in ("backward", "both"):
            passes.append(("backward", True))
        if args.direction in ("forward", "both"):
            passes.append(("forward", False))
        total_steps = sum(
            args.start_frame - trim_start + 1 if reverse else trim_end - args.start_frame
            for _, reverse in passes
        )
        emit(
            "video",
            width=width,
            height=height,
            fps=fps,
            sourceFrameCount=source_frame_count,
            startFrame=args.start_frame,
            trimStart=trim_start,
            trimEnd=trim_end,
            direction=args.direction,
            total=total_steps,
        )

        device = resolve_device(args.device)
        checkpoint = load_checkpoint(args.res, args.checkpoint)
        emit(
            "stage",
            stage="initializing",
            message=text(
                "initializing", resolution=args.res, device=device.upper()
            ),
        )

        model = build_model_from_checkpoint(
            args.res, checkpoint, device, args.half_precision, args.checkpoint
        )
        if hasattr(model, "warmup"):
            model.warmup()
        emit(
            "stage",
            stage="tracking",
            message=text("model_loaded"),
        )

        if args.out and not args.no_video:
            output_video = Path(args.out).expanduser().resolve()
            output_video.parent.mkdir(parents=True, exist_ok=True)
            fourcc = cv2.VideoWriter_fourcc(*"mp4v")
            writer = cv2.VideoWriter(str(output_video), fourcc, fps, (width, height))
            if not writer.isOpened():
                raise RuntimeError(text("output_create_failed", path=output_video))

        colors = np.random.default_rng(0).integers(0, 255, (len(points), 3)).tolist()
        fade_frames = int(getattr(args, "smooth_start", 0) or 0)
        drift_sensitivity = getattr(args, "drift_sensitivity", "medium") or "medium"
        drift_cfg = {
            "low": (0.62, max(14.0, width * 0.0075), 18),
            "medium": (0.52, max(10.0, width * 0.005), 18),
            "high": (0.42, max(7.0, width * 0.0035), 22),
        }.get(drift_sensitivity)
        sharp_by_frame: dict[int, np.ndarray] = {}
        ncc_peak_by_frame: dict[int, np.ndarray] = {}
        ncc_here_by_frame: dict[int, np.ndarray] = {}
        offset_by_frame: dict[int, np.ndarray] = {}
        ref_patches = None
        patch_half = 20
        processed = 0
        for direction_name, reverse in passes:
            state = None
            visit_frames = []
            visit_positions = []
            visit_visibles = []
            for frame_index in pass_frame_indices(
                args.start_frame, trim_start, trim_end, reverse
            ):
                if image_source is not None:
                    try:
                        frame = image_source.read(frame_index, reverse=reverse)
                    except media.MediaError as exc:
                        raise RuntimeError(text(
                            "frame_read_failed", frame=frame_index
                        ) + f" ({exc.detail})") from exc
                elif ffmpeg_source is not None:
                    try:
                        frame = ffmpeg_source.read(frame_index, reverse=reverse)
                    except media.MediaError as exc:
                        raise RuntimeError(text(
                            "ffmpeg_decode", frame=frame_index, detail=exc.detail
                        )) from exc
                else:
                    if reverse or frame_index == args.start_frame:
                        cap.set(cv2.CAP_PROP_POS_FRAMES, frame_index)
                    ok, frame = cap.read()
                    if not ok:
                        raise RuntimeError(text("frame_read_failed", frame=frame_index))

                if state is None:
                    position, visible, state = model.track_frame(frame, points)
                    ref_patches = None  # refresh reference appearance on every direction start (query frame)
                else:
                    position, visible, state = model.track_frame(frame, state=state)
                if cv2 is not None and np is not None:
                    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
                    sh_row = np.zeros(len(points), dtype=np.float32)
                    pk_row = np.ones(len(points), dtype=np.float32)
                    hr_row = np.ones(len(points), dtype=np.float32)
                    off_row = np.zeros(len(points), dtype=np.float32)
                    if ref_patches is None and frame_index == args.start_frame:
                        ref_patches = [
                            extract_patch(gray, points[pi][0], points[pi][1], patch_half)
                            for pi in range(len(points))
                        ]
                    search_r = drift_cfg[2] if drift_cfg else 0
                    for pi in range(len(points)):
                        px_i, py_i = float(position[pi][0]), float(position[pi][1])
                        p_sh = extract_patch(gray, px_i, py_i, patch_half)
                        if p_sh is not None and p_sh.size >= 25:
                            sh_row[pi] = float(cv2.Laplacian(p_sh, cv2.CV_32F).var())
                        if drift_cfg and ref_patches is not None and ref_patches[pi] is not None:
                            win_half = patch_half + search_r
                            win = extract_patch(gray, px_i, py_i, win_half)
                            if win is not None and win.shape[0] >= patch_half * 2 + 1 and ref_patches[pi].size >= 25:
                                res = cv2.matchTemplate(win, ref_patches[pi], cv2.TM_CCOEFF_NORMED)
                                res = np.clip(np.nan_to_num(res, nan=0.0), -1.0, 1.0)
                                _, max_val, _, max_loc = cv2.minMaxLoc(res)
                                center_off = win_half - patch_half
                                pk_row[pi] = float(max_val)
                                hr_row[pi] = float(res[center_off, center_off]) if center_off < res.shape[0] and center_off < res.shape[1] else float(max_val)
                                off_row[pi] = float(np.hypot(max_loc[0] - center_off, max_loc[1] - center_off))
                    sharp_by_frame[frame_index] = sh_row
                    ncc_peak_by_frame[frame_index] = pk_row
                    ncc_here_by_frame[frame_index] = hr_row
                    offset_by_frame[frame_index] = off_row
                visit_frames.append(frame_index)
                visit_positions.append(np.array(position, copy=True))
                visit_visibles.append(np.array(visible, copy=True))

                if writer is not None and not reverse:
                    draw_points(frame, position, visible, colors)
                    writer.write(frame)

                processed += 1
                if processed == 1 or processed == total_steps or processed % 5 == 0:
                    emit(
                        "progress",
                        current=processed,
                        total=total_steps,
                        frame=frame_index,
                        direction=direction_name,
                        percent=round(processed * 100 / total_steps, 1),
                        phase="main",
                    )

            smoothed_positions = smooth_startup_positions(visit_positions, fade_frames)
            for frame_index, position, visible in zip(
                visit_frames, smoothed_positions, visit_visibles
            ):
                if frame_index not in records_by_frame:
                    records_by_frame[frame_index] = (
                        np.array(position, copy=True),
                        np.array(visible, copy=True),
                    )
    finally:
        if writer is not None:
            writer.release()
        if ffmpeg_source is not None:
            ffmpeg_source.close()
        if image_source is not None:
            image_source.close()
        if cap is not None:
            cap.release()

    if not records_by_frame:
        raise RuntimeError(text("no_track_frames"))

    ordered_frames = sorted(records_by_frame)
    track_array = np.stack([records_by_frame[index][0] for index in ordered_frames]).astype(np.float32)
    visible_array = np.stack([records_by_frame[index][1] for index in ordered_frames])
    n_rows = len(ordered_frames)
    sharp_array = np.stack([
        sharp_by_frame.get(f, np.zeros(len(points), dtype=np.float32)) for f in ordered_frames
    ]) if sharp_by_frame else np.zeros((n_rows, len(points)), dtype=np.float32)
    anchor_index = ordered_frames.index(args.start_frame) if args.start_frame in ordered_frames else 0

    blur_smooth_flag = not getattr(args, "no_blur_smooth", False)
    if blur_smooth_flag:
        blur_sigma = max(1.0, min(10.0, float(getattr(args, "blur_sigma", 3.0) or 3.0)))
        track_array, smooth_count = blur_aware_smooth(track_array, sharp_array, visible_array, anchor_index, sigma=blur_sigma)
        track_array[anchor_index] = points
        if smooth_count:
            emit("log", message=text("blur_smoothed_log", count=smooth_count))

    crop_done = False
    if getattr(args, "crop_refine", False):
        emit("stage", stage="crop_refine", message=text("crop_refine_start"))
        track_array, _ = crop_refine_tracks(
            model, args, ordered_frames, track_array, width, height, trim_start, trim_end
        )
        track_array[anchor_index] = points
        crop_done = True
        emit("progress", current=100, total=100, frame=args.start_frame, direction="forward", percent=100.0, phase="crop_refine")

    drift_flags = None
    if drift_cfg is not None and sharp_by_frame:
        min_ncc, min_off, _ = drift_cfg
        peak_arr = np.stack([ncc_peak_by_frame.get(f, np.ones(len(points))) for f in ordered_frames])
        here_arr = np.stack([ncc_here_by_frame.get(f, np.ones(len(points))) for f in ordered_frames])
        off_arr = np.stack([offset_by_frame.get(f, np.zeros(len(points))) for f in ordered_frames])
        drift_flags = detect_drift_flags(track_array, visible_array, peak_arr, here_arr, off_arr, sharp_array, min_ncc, min_off)
        drift_flags[anchor_index, :] = False

    payload = build_payload(
        width=width,
        height=height,
        fps=fps,
        start_frame=ordered_frames[0],
        source_frame_count=source_frame_count,
        points_text=args.points,
        points=points,
        tracks=track_array,
        visibles=visible_array,
        query_frame=args.start_frame,
        direction=args.direction,
        trim_start=trim_start,
        trim_end=trim_end,
        drift=drift_flags,
        crop_refine=crop_done,
    )
    if image_manifest:
        payload["frame_source"] = "after-effects"

    output_json = Path(args.json_out).expanduser().resolve()
    output_json.parent.mkdir(parents=True, exist_ok=True)
    output_json.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    emit(
        "complete",
        jsonOut=str(output_json),
        videoOut=str(output_video) if output_video else None,
        frameCount=payload["frame_count"],
    )
    return payload


def make_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="OpenTrack CEP backend")
    parser.add_argument("--video", required=True, help="Original movie or first sequence frame")
    parser.add_argument("--input", default=None, help="FFmpeg input path or sequence pattern")
    parser.add_argument("--use-ffmpeg", action="store_true")
    parser.add_argument("--image-manifest", default=None, help="JSON manifest of rendered PNG frames from After Effects")
    parser.add_argument("--ffmpeg", default=None)
    parser.add_argument("--source-kind", default="movie", choices=("movie", "sequence"))
    parser.add_argument("--source-color-space", default="srgb", choices=("srgb", "linear"))
    parser.add_argument("--source-sequence-start", type=int, default=0)
    parser.add_argument("--source-width", type=int, default=None)
    parser.add_argument("--source-height", type=int, default=None)
    parser.add_argument("--fps", type=float, default=None)
    parser.add_argument("--source-frame-count", type=int, default=None)
    parser.add_argument("--points", required=True, help="x,y или x,y;x,y в пикселях исходника")
    parser.add_argument("--res", type=int, default=512, choices=(256, 512))
    parser.add_argument("--out", default=None, help="Необязательное видео с визуализацией")
    parser.add_argument("--json-out", required=True)
    parser.add_argument("--no-video", action="store_true")
    parser.add_argument("--start-frame", type=int, default=0, help="Опорный кадр с точкой")
    parser.add_argument("--direction", default="forward", choices=("backward", "forward", "both"))
    parser.add_argument("--trim-start", type=int, default=0)
    parser.add_argument("--trim-end", type=int, default=None, help="Конец диапазона, не включая этот кадр")
    parser.add_argument("--checkpoint", default=None)
    parser.add_argument("--device", default="auto", choices=("auto", "cuda", "cpu"))
    parser.add_argument("--lang", default="ru", choices=("ru", "en"))
    parser.add_argument("--half-precision", action="store_true")
    parser.add_argument(
        "--smooth-start",
        type=int,
        default=0,
        help="Плавно выравнивать первые N кадров каждого прохода после опоры (0 — выключено)",
    )
    parser.add_argument("--crop-refine", action="store_true", help="Второй проход уточнения на кропах вокруг траектории")
    parser.add_argument("--crop-size", type=int, default=0, help="Размер стороны кропа в пикселях исходника (0 — авто)")
    parser.add_argument("--drift-sensitivity", default="medium", choices=("off", "low", "medium", "high"), help="Чувствительность к медленному сползанию")
    parser.add_argument("--no-blur-smooth", action="store_true", help="Не сглаживать дрожание на размытых кадрах")
    parser.add_argument("--blur-sigma", type=float, default=3.0, help="Окно сглаживания (сигма в кадрах) для кадров с потерей резкости, по умолчанию 3.0")
    return parser


def main() -> int:
    args = make_parser().parse_args()
    set_language(args.lang)
    missing = missing_dependencies()
    if missing:
        emit(
            "error", code="dependencies_missing", dependencies=missing,
            message=text("dependencies_missing", packages=", ".join(missing)),
        )
        return 2
    try:
        run(args)
        return 0
    except Exception as exc:  # The panel receives a concise machine-readable error.
        emit("error", message=str(exc))
        traceback.print_exc(file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
