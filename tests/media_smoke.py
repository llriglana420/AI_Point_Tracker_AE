import importlib.util
import io
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
from contextlib import redirect_stdout
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "cep" / "backend"))
SPEC = importlib.util.spec_from_file_location("media", ROOT / "cep" / "backend" / "media.py")
media = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(media)


class MediaSmokeTest(unittest.TestCase):
    def test_missing_numpy_returns_structured_error(self):
        stdout = io.StringIO()
        with (
            mock.patch.object(media, "np", None),
            mock.patch.object(sys, "argv", ["media.py", "preview"]),
            redirect_stdout(stdout),
        ):
            result = media.main()
        self.assertEqual(result, 2)
        payload = media.json.loads(stdout.getvalue())
        self.assertEqual(payload["code"], "dependencies_missing")
        self.assertEqual(payload["dependencies"], ["numpy"])
        self.assertIn("install.bat", payload["message"])

    @classmethod
    def setUpClass(cls):
        try:
            cls.ffmpeg = media.resolve_ffmpeg()
        except media.MediaError as error:
            raise unittest.SkipTest(str(error))

    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(dir=ROOT / "tests")
        self.root = Path(self.temporary.name)
        self.pattern = str(self.root / "shot_%04d.png")
        for index in range(6):
            frame = np.full((48, 64, 3), 20 + index * 20, dtype=np.uint8)
            cv2.rectangle(frame, (4 + index * 5, 10), (16 + index * 5, 22), (0, 0, 255), -1)
            self.assertTrue(cv2.imwrite(str(self.root / f"shot_{100 + index:04d}.png"), frame))

    def tearDown(self):
        self.temporary.cleanup()

    def preview_args(self, kind, input_path, cache_source, output, color="srgb"):
        return media.make_parser().parse_args([
            "preview",
            "--ffmpeg", self.ffmpeg,
            "--source-kind", kind,
            "--input", str(input_path),
            "--cache-source", str(cache_source),
            "--color-space", color,
            "--sequence-start", "100" if kind == "sequence" else "0",
            "--fps", "24",
            "--width", "64",
            "--height", "48",
            "--trim-start", "1",
            "--trim-end", "5",
            "--output", str(output),
        ])

    def assert_preview(self, result, output):
        self.assertTrue(output.is_file())
        self.assertEqual(result["previewStartFrame"], 1)
        capture = cv2.VideoCapture(str(output))
        self.assertTrue(capture.isOpened())
        self.assertEqual(int(capture.get(cv2.CAP_PROP_FRAME_WIDTH)), 64)
        self.assertEqual(int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT)), 48)
        self.assertEqual(int(capture.get(cv2.CAP_PROP_FRAME_COUNT)), 4)
        capture.release()

    def test_png_sequence_preview_and_directional_frames(self):
        output = self.root / "png-preview.mp4"
        args = self.preview_args(
            "sequence", self.pattern, self.root / "shot_0100.png", output,
        )
        with redirect_stdout(io.StringIO()):
            result = media.create_preview(args)
        self.assert_preview(result, output)

        source = media.FFmpegFrameSource(
            ffmpeg=self.ffmpeg,
            kind="sequence",
            input_path=self.pattern,
            color_space="srgb",
            width=64,
            height=48,
            fps=24,
            frame_count=6,
            sequence_start=100,
            trim_start=0,
            trim_end=6,
        )
        forward = source.read(1)
        backward = source.read(4, reverse=True)
        earlier = source.read(3, reverse=True)
        self.assertEqual(forward.shape, (48, 64, 3))
        self.assertEqual(backward.shape, (48, 64, 3))
        np.testing.assert_array_equal(forward, cv2.imread(str(self.root / "shot_0101.png")))
        np.testing.assert_array_equal(backward, cv2.imread(str(self.root / "shot_0104.png")))
        np.testing.assert_array_equal(earlier, cv2.imread(str(self.root / "shot_0103.png")))
        self.assertFalse(np.array_equal(backward, earlier))
        self.assertLessEqual(source.chunk_size, 32)
        source.close()

    def test_prores_mov_preview(self):
        movie = self.root / "prores.mov"
        subprocess.run([
            self.ffmpeg, "-y", "-hide_banner", "-loglevel", "error",
            "-framerate", "24", "-start_number", "100", "-i", self.pattern,
            "-c:v", "prores_ks", "-pix_fmt", "yuv422p10le", str(movie),
        ], check=True)
        output = self.root / "mov-preview.mp4"
        args = self.preview_args("movie", movie, movie, output)
        with redirect_stdout(io.StringIO()):
            result = media.create_preview(args)
        self.assert_preview(result, output)
        source = media.FFmpegFrameSource(
            ffmpeg=self.ffmpeg,
            kind="movie",
            input_path=str(movie),
            color_space="srgb",
            width=64,
            height=48,
            fps=24,
            frame_count=6,
            sequence_start=0,
            trim_start=1,
            trim_end=5,
        )
        forward = source.read(1)
        backward = source.read(4, reverse=True)
        reference = media.FFmpegFrameSource(
            ffmpeg=self.ffmpeg,
            kind="movie",
            input_path=str(movie),
            color_space="srgb",
            width=64,
            height=48,
            fps=24,
            frame_count=6,
            sequence_start=0,
            trim_start=0,
            trim_end=6,
        )
        reference.chunk_size = 6
        expected_first = reference.read(1)
        expected_last = reference.read(4)
        np.testing.assert_array_equal(forward, expected_first)
        np.testing.assert_array_equal(backward, expected_last)
        source.close()
        reference.close()

    def test_sequence_pattern_with_trailing_suffix(self):
        for index in range(6):
            (self.root / f"shot_{100 + index:04d}.png").rename(
                self.root / f"rgba_{index + 1:05d}_.png"
            )
        pattern = str(self.root / "rgba_%05d_.png")
        output = self.root / "suffix-preview.mp4"
        args = self.preview_args(
            "sequence", pattern, self.root / "rgba_00001_.png", output,
        )
        args.sequence_start = 1
        with redirect_stdout(io.StringIO()):
            result = media.create_preview(args)
        self.assert_preview(result, output)
        source = media.FFmpegFrameSource(
            ffmpeg=self.ffmpeg,
            kind="sequence",
            input_path=pattern,
            color_space="srgb",
            width=64,
            height=48,
            fps=24,
            frame_count=6,
            sequence_start=1,
            trim_start=0,
            trim_end=6,
        )
        np.testing.assert_array_equal(source.read(0), cv2.imread(str(self.root / "rgba_00001_.png")))
        source.close()

    def test_hevc_mp4_preview_and_frames(self):
        movie = self.root / "hevc.mp4"
        subprocess.run([
            self.ffmpeg, "-y", "-hide_banner", "-loglevel", "error",
            "-framerate", "24", "-start_number", "100", "-i", self.pattern,
            "-c:v", "libx265", "-pix_fmt", "yuv420p", "-tag:v", "hvc1",
            "-x265-params", "log-level=error", str(movie),
        ], check=True, capture_output=True)
        output = self.root / "hevc-preview.mp4"
        args = self.preview_args("movie", movie, movie, output)
        with redirect_stdout(io.StringIO()):
            result = media.create_preview(args)
        self.assert_preview(result, output)
        source = media.FFmpegFrameSource(
            ffmpeg=self.ffmpeg,
            kind="movie",
            input_path=str(movie),
            color_space="srgb",
            width=64,
            height=48,
            fps=24,
            frame_count=6,
            sequence_start=0,
            trim_start=1,
            trim_end=5,
        )
        self.assertEqual(source.read(2).shape, (48, 64, 3))
        self.assertEqual(source.read(3, reverse=True).shape, (48, 64, 3))
        source.close()
        probed = media.probe_video(str(movie), self.ffmpeg)
        self.assertEqual(probed["codec"], "hevc")
        self.assertFalse(probed["directPreview"])
        self.assertIn("HEVC", probed["displayName"])

    def test_h264_codec_probe_allows_direct_preview(self):
        movie = self.root / "h264.mp4"
        subprocess.run([
            self.ffmpeg, "-y", "-hide_banner", "-loglevel", "error",
            "-framerate", "24", "-start_number", "100", "-i", self.pattern,
            "-c:v", "libx264", "-pix_fmt", "yuv420p", str(movie),
        ], check=True, capture_output=True)
        probed = media.probe_video(str(movie), self.ffmpeg)
        self.assertEqual(probed["codec"], "h264")
        self.assertEqual(probed["pixelFormat"], "yuv420p")
        self.assertTrue(probed["directPreview"])

    def test_exr_sequence_preview(self):
        exr_pattern = str(self.root / "linear_%04d.exr")
        subprocess.run([
            self.ffmpeg, "-y", "-hide_banner", "-loglevel", "error",
            "-framerate", "24", "-start_number", "100", "-i", self.pattern,
            "-c:v", "exr", "-pix_fmt", "gbrpf32le",
            "-start_number", "200", exr_pattern,
        ], check=True)
        output = self.root / "exr-preview.mp4"
        args = self.preview_args(
            "sequence", exr_pattern, self.root / "linear_0200.exr", output, "linear",
        )
        args.sequence_start = 200
        with redirect_stdout(io.StringIO()):
            result = media.create_preview(args)
        self.assert_preview(result, output)
        source = media.FFmpegFrameSource(
            ffmpeg=self.ffmpeg,
            kind="sequence",
            input_path=exr_pattern,
            color_space="linear",
            width=64,
            height=48,
            fps=24,
            frame_count=6,
            sequence_start=200,
            trim_start=1,
            trim_end=5,
        )
        decoded = source.read(2)
        self.assertEqual(decoded.shape, (48, 64, 3))
        self.assertEqual(decoded.dtype, np.uint8)
        source.close()
        output = self.root / "cache-preview.mp4"
        args = self.preview_args(
            "sequence", self.pattern, self.root / "shot_0100.png", output,
        )
        with redirect_stdout(io.StringIO()):
            media.create_preview(args)
            second = media.create_preview(args)
        self.assertTrue(second["cached"])


if __name__ == "__main__":
    unittest.main()
