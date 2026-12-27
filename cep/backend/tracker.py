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
import sys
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

VERSION = "1.0.14"
LANGUAGE = "ru"
MESSAGES = {
    "ru": {
        "points_format": "Точки должны иметь формат x,y или x,y;x,y",
        "points_required": "Нужна хотя бы одна точка в формате x,y",
        "points_finite": "Координаты точек должны быть конечными числами",
        "checkpoint_not_found": "Чекпоинт не найден: {path}",
        "checkpoint_download": "Загрузка чекпоинта {resolution}×{resolution}…",
        "cuda_unavailable": "CUDA выбрана в настройках, но PyTorch не видит CUDA",
        "video_not_found": "Видео не найдено: {path}",
        "visual_forward_only": "Видео с визуализацией поддерживается только при --direction forward",
        "opencv_open": "OpenCV не может открыть видео: {path}",
        "ffmpeg_not_found": "FFmpeg не найден. Укажите путь в настройках или установите imageio-ffmpeg.",
        "ffmpeg_decode": "FFmpeg не смог прочитать кадр {frame}: {detail}",
        "dimensions_failed": "Не удалось определить размер видео",
        "fps_failed": "Не удалось определить частоту кадров видео",
        "no_frames": "Видео не содержит кадров",
        "invalid_range": "Некорректный диапазон {start}…{end} при {count} кадрах",
        "query_outside": "Опорный кадр {frame} вне диапазона {start}…{end}",
        "point_outside": "Точка должна находиться внутри кадра {width}×{height}",
        "initializing": "Инициализация TAPNext++ ({resolution}, {device})… Первый запуск может занять 20–60 секунд.",
        "model_loaded": "Модель загружена. Начинаю отслеживание…",
        "output_create_failed": "Не удалось создать видео: {path}",
        "frame_read_failed": "Не удалось прочитать кадр {frame}",
        "no_track_frames": "Трекер не вернул ни одного кадра",
        "dependencies_missing": "Не установлены зависимости: {packages}. Запустите install.bat из установочного архива OpenTrack.",
    },
    "en": {
        "points_format": "Points must use the x,y or x,y;x,y format",
        "points_required": "Provide at least one point in x,y format",
        "points_finite": "Point coordinates must be finite numbers",
        "checkpoint_not_found": "Checkpoint not found: {path}",
        "checkpoint_download": "Downloading the {resolution}×{resolution} checkpoint…",
        "cuda_unavailable": "CUDA is selected, but PyTorch cannot detect CUDA",
        "video_not_found": "Video not found: {path}",
        "visual_forward_only": "Visualization video is supported only with --direction forward",
        "opencv_open": "OpenCV cannot open the video: {path}",
        "ffmpeg_not_found": "FFmpeg was not found. Set its path in Settings or install imageio-ffmpeg.",
        "ffmpeg_decode": "FFmpeg could not read frame {frame}: {detail}",
        "dimensions_failed": "Could not determine video dimensions",
        "fps_failed": "Could not determine the video frame rate",
        "no_frames": "The video contains no frames",
        "invalid_range": "Invalid range {start}…{end} for {count} frames",
        "query_outside": "Query frame {frame} is outside the range {start}…{end}",
        "point_outside": "The point must be inside the {width}×{height} frame",
        "initializing": "Initializing TAPNext++ ({resolution}, {device})… The first run may take 20–60 seconds.",
        "model_loaded": "Model loaded. Starting tracking…",
        "output_create_failed": "Could not create the video: {path}",
        "frame_read_failed": "Could not read frame {frame}",
        "no_track_frames": "The tracker returned no frames",
        "dependencies_missing": "Required dependencies are missing: {packages}. Run install.bat from the OpenTrack package.",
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
    emit("log", message=text("checkpoint_download", resolution=resolution))
    urllib.request.urlretrieve(CKPT_URLS[resolution], destination)
    return str(destination)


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
        "tracks": [
            {
                "point": index,
                "positions": tracks[:, index, :].astype(float).tolist(),
                "occluded": [bool(value) for value in ~visibles[:, index]],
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

        from tapnet.tapnextpp.votsp2026.model import TAPNextPP

        model = TAPNextPP.from_checkpoint(
            checkpoint,
            device=device,
            input_resolution=args.res,
            half_precision=args.half_precision,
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
                else:
                    position, visible, state = model.track_frame(frame, state=state)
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
    track_array = np.stack([records_by_frame[index][0] for index in ordered_frames])
    visible_array = np.stack([records_by_frame[index][1] for index in ordered_frames])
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
