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


class LightingCutSmokeTest(unittest.TestCase):
    """Regression for false scene cuts on glow / color-lighting pulses in dark scenes."""

    def setUp(self):
        self.temp_dir = Path(tempfile.mkdtemp(dir=str(ROOT / "tests"), prefix="light-cut-"))

    def tearDown(self):
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def test_color_glow_pulses_not_cuts_but_real_cut_is_caught(self):
        seq_start = 2000
        rng = np.random.default_rng(21)
        for i in range(40):
            # Dark studio background (RGB near 5-10 -> HSV hue unstable near black), lit subject at center
            bg = np.clip(rng.normal(7, 2.5, (96, 128, 3)), 0, 255).astype(np.uint8)
            if 5 <= i <= 22:
                # Cool blue/violet light tint cast on dark background (changes B/R ratio strongly on dark pixels)
                tint = np.zeros_like(bg)
                tint[:, :, 0] = 6  # extra blue
                tint[:, :, 1] = 2
                bg = np.clip(bg.astype(np.int16) + tint.astype(np.int16), 0, 255).astype(np.uint8)
            if i >= 28:
                # Real new scene: bright warm environment with large bright block on right
                bg[:] = (40, 150, 220)
                cv2.rectangle(bg, (60, 10), (115, 85), (20, 60, 240), -1)
            # Subject: white tuxedo shirt + dark jacket + head (slight breathing motion)
            dy = i % 2
            cv2.rectangle(bg, (44, 34 + dy), (84, 90), (18, 18, 20), -1)
            cv2.ellipse(bg, (64, 55 + dy), (14, 20), 0, 0, 360, (235, 235, 235), -1)
            cv2.circle(bg, (64, 22 + dy), 13, (150, 175, 210), -1)
            cv2.imwrite(str(self.temp_dir / f"s_{seq_start + i:04d}.png"), bg)

        for thresh in (0.08, 0.11):
            args = media.make_parser().parse_args([
                "scenes", "--input", str(self.temp_dir / f"s_%04d.png"), "--source-kind", "sequence",
                "--sequence-start", str(seq_start), "--fps", "25",
                "--width", "128", "--height", "96", "--trim-start", "0", "--trim-end", "40",
                "--threshold", str(thresh), "--json-out", str(self.temp_dir / "out.json"),
            ])
            with redirect_stdout(io.StringIO()):
                result = media.scan_scene_cuts(args)
            # Source cut boundary = trim_start-relative index 28 (frames 0..27 scene A, 28.. scene B)
            self.assertEqual(result["cuts"], [28], f"Threshold {thresh}: expected ONLY real cut at 28, got {result['cuts']}")


if __name__ == "__main__":
    unittest.main()
