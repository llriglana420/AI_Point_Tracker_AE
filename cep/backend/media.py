#!/usr/bin/env python3
"""FFmpeg preview conversion and frame decoding for AI Point Tracker."""

from __future__ import annotations

import argparse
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
    parser.add_argument("mode", choices=("preview", "probe"))
    parser.add_argument("--ffmpeg", default=None)
    parser.add_argument("--source-kind", choices=("movie", "sequence"), default="movie")
    parser.add_argument("--input", required=True)
    parser.add_argument("--cache-source", default=None)
    parser.add_argument("--color-space", choices=("srgb", "linear"), default="srgb")
    parser.add_argument("--sequence-start", type=int, default=0)
    parser.add_argument("--fps", type=float, default=25.0)
    parser.add_argument("--width", type=int, default=0)
    parser.add_argument("--height", type=int, default=0)
    parser.add_argument("--trim-start", type=int, default=0)
    parser.add_argument("--trim-end", type=int, default=0)
    parser.add_argument("--cache-dir", default=None)
    parser.add_argument("--output", default=None)
    parser.add_argument("--max-size", type=int, default=960)
    return parser


def main() -> int:
    raw_mode = sys.argv[1] if len(sys.argv) > 1 else ""
    if raw_mode != "probe" and np is None:
        emit(
            "error", code="dependencies_missing", dependencies=["numpy"],
            message="NumPy is unavailable. Run install.bat from the AI Point Tracker package.",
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
