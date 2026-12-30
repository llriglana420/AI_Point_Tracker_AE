import io
import shutil
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "cep" / "backend"))
import media  # noqa: E402


def make_scene_frame(base_color, idx):
    frame = np.full((90, 120, 3), base_color, dtype=np.uint8)
    # Moving textured square simulates ordinary subject/camera motion.
    x = 10 + (idx * 3) % 40
    cv2.rectangle(frame, (x, 20), (x + 24, 50), (base_color[2], 180, 200), -1)
    cv2.circle(frame, (30 + idx % 7, 68), 9, (220, base_color[1], 40), -1)
    return frame


class FlashFilterSmokeTest(unittest.TestCase):
    def test_accumulator_filters_one_and_multi_frame_flashes(self):
        threshold = 0.11
        acc = media.SceneCutAccumulator(threshold)
        a_base = (40, 30, 20)
        frames = []
        for i in range(30):
            if i == 5:
                frames.append(np.full_like(make_scene_frame(a_base, i), 255))  # 1-frame flash at 5
            elif i in (12, 13):
                frames.append(np.full_like(make_scene_frame(a_base, i), 255))  # 2-frame strobe at 12-13
            else:
                frames.append(make_scene_frame(a_base, i))
        for idx, f in enumerate(frames):
            acc.push(idx, f)
        self.assertEqual(acc.cuts(), [], "Strobes returning to the same scene must not be cuts")

    def test_accumulator_keeps_real_cut_even_with_nearby_flash(self):
        threshold = 0.11
        acc = media.SceneCutAccumulator(threshold)
        frames = []
        for i in range(30):
            if i in (3, 4, 5):
                frames.append(np.full_like(make_scene_frame((40, 30, 20), i), 255))
            elif i < 15:
                frames.append(make_scene_frame((40, 30, 20), i))
            else:
                frames.append(make_scene_frame((30, 220, 210), i))  # real cut at 15, never returns to A
        for idx, f in enumerate(frames):
            acc.push(idx, f)
        cuts = acc.cuts()
        self.assertEqual([c["frame"] for c in cuts], [15], f"Only real cut at 15 expected, got {cuts}")

    def test_scan_scene_cuts_end_to_end_with_flashes(self):
        temp_dir = Path(tempfile.mkdtemp(dir=str(ROOT / "tests"), prefix="flash-smoke-"))
        try:
            seq_start = 1000
            for i in range(26):
                if i in (4, 9, 10):
                    frame = np.full((72, 96, 3), 255, dtype=np.uint8)
                elif i < 16:
                    frame = np.full((72, 96, 3), (40, 20, 10), dtype=np.uint8)
                    cv2.rectangle(frame, (5 + i, 10), (25 + i, 28), (180, 80, 80), -1)
                else:
                    frame = np.full((72, 96, 3), (30, 230, 210), dtype=np.uint8)
                    cv2.rectangle(frame, (5 + i, 10), (25 + i, 28), (40, 90, 40), -1)
                self.assertTrue(cv2.imwrite(str(temp_dir / f"shot_{seq_start + i:04d}.png"), frame))
            args = media.make_parser().parse_args([
                "scenes", "--input", str(temp_dir / "shot_%04d.png"), "--source-kind", "sequence",
                "--sequence-start", str(seq_start), "--fps", "24",
                "--width", "96", "--height", "72", "--trim-start", "0", "--trim-end", "26",
                "--threshold", "0.11", "--json-out", str(temp_dir / "cuts.json"),
            ])
            with redirect_stdout(io.StringIO()):
                result = media.scan_scene_cuts(args)
            self.assertEqual(result["cuts"], [16], f"Expected only real cut at 16, got {result['cuts']}")
        finally:
            shutil.rmtree(temp_dir, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
