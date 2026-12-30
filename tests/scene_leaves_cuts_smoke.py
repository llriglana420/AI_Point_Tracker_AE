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

REAL_LEAF_CLIP = ROOT / "blogger-kit" / "AE_Project" / "1472851_People_Nature_1280x720.mp4"


def textured_frame(idx):
    rng = np.random.default_rng(100 + (idx % 4))
    base = rng.integers(20, 80, (108, 192, 3), dtype=np.uint8)
    # Static background structure (trees/face-like shapes) with mild motion
    cv2.circle(base, (96 + (idx % 3), 52), 26, (170, 165, 150), -1)
    cv2.ellipse(base, (96, 34), (40, 10), 0, 0, 360, (60, 50, 40), -1)
    return base


def build_burst_sequence(with_real_cuts=False):
    """Continuous shot with 5-frame foreground yellow leaf bursts and hand motion, plus optional hard cuts."""
    frames = []
    cut_a = textured_frame
    # Burst 1 at frames 40..45 (strong foreground occluder + pose shift like arms raising)
    for i in range(0, 40):
        f = cut_a(i)
        if i >= 20:  # pose change before burst (like girl raising arms)
            cv2.rectangle(f, (20, 10 + (i - 20)), (38, 55), (95, 80, 65), -1)
        frames.append(f)
    for k in range(6):
        f = cut_a(20 + k)
        # Large yellow blurred leaf covers half of frame, moving fast across lens
        cv2.ellipse(f, (40 + k * 24, 55), (46, 34), 15 * k, 0, 360, (40, 215, 235), -1)
        f = cv2.GaussianBlur(f, (15, 15), 0)
        frames.append(f)
    for i in range(46, 95):
        f = cut_a(25 + (i - 46))
        cv2.rectangle(f, (25, 18), (45, 60), (95, 80, 65), -1)
        frames.append(f)
    # Burst 2 at 95..101 with bright flash component
    for k in range(7):
        f = cut_a(25 + (k % 3))
        cv2.ellipse(f, (150 - k * 20, 50), (50, 38), 0, 0, 360, (60, 230, 245), -1)
        if k in (2, 3):
            f = np.clip(f.astype(np.float32) * 1.5, 0, 255).astype(np.uint8)
        frames.append(f)
    for i in range(102, 200):
        frames.append(textured_frame(30 + i - 102))

    if with_real_cuts:
        # Splice a completely different persistent scene between frame 150 and back at 170 -> cuts at 150 and 170
        other_scene = [np.full((108, 192, 3), (20, 40, 220), dtype=np.uint8) for _ in range(20)]
        for idx, of in enumerate(other_scene):
            cv2.rectangle(of, (120, 10 + idx), (180, 95), (10, 180, 20), -1)
        frames = frames[:150] + other_scene + frames[150:170]
    return frames


class LeavesSceneCutsSmokeTest(unittest.TestCase):
    def run_acc(self, frames, threshold):
        acc = media.SceneCutAccumulator(threshold)
        for idx, f in enumerate(frames):
            acc.push(idx, f)
        return [c["frame"] for c in acc.cuts()]

    def test_leaf_bursts_produce_zero_cuts_at_all_presets(self):
        frames = build_burst_sequence(with_real_cuts=False)
        for th in (0.08, 0.11, 0.12):
            self.assertEqual(self.run_acc(frames, th), [], f"Leaf bursts flagged at threshold {th}")

    def test_real_hard_cuts_still_exactly_found_among_bursts(self):
        frames = build_burst_sequence(with_real_cuts=True)
        # Verify structure: real cut into bright blue at 150, back to scene A at 170
        for th in (0.08, 0.11, 0.12):
            self.assertEqual(self.run_acc(frames, th), [150, 170], f"Hard cuts missed or extra cuts at threshold {th}")

    def test_scan_scene_cuts_end_to_end_sequence(self):
        temp_dir = Path(tempfile.mkdtemp(dir=str(ROOT / "tests"), prefix="leaf-smoke-"))
        try:
            frames = build_burst_sequence(with_real_cuts=True)
            start = 700
            for i, f in enumerate(frames):
                small_src = cv2.resize(f, (320, 180), interpolation=cv2.INTER_NEAREST)
                self.assertTrue(cv2.imwrite(str(temp_dir / f"f_{start + i:04d}.png"), small_src))
            args = media.make_parser().parse_args([
                "scenes", "--input", str(temp_dir / f"f_%04d.png"), "--source-kind", "sequence",
                "--sequence-start", str(start), "--fps", "25",
                "--width", "320", "--height", "180", "--trim-start", "0", "--trim-end", str(len(frames)),
                "--threshold", "0.11", "--json-out", str(temp_dir / "out.json"),
            ])
            with redirect_stdout(io.StringIO()):
                result = media.scan_scene_cuts(args)
            self.assertEqual(result["cuts"], [150, 170], f"End-to-end scan mismatch: {result['cuts']}")
        finally:
            shutil.rmtree(temp_dir, ignore_errors=True)

    @unittest.skipUnless(REAL_LEAF_CLIP.is_file(), "Local blogger-kit leaf demo clip not present")
    def test_real_demo_leaf_clip_has_no_cuts(self):
        for th in (0.08, 0.11, 0.12):
            cap = cv2.VideoCapture(str(REAL_LEAF_CLIP))
            acc = media.SceneCutAccumulator(th)
            idx = 0
            while True:
                ok, frame = cap.read()
                if not ok:
                    break
                acc.push(idx, cv2.resize(frame, (192, 108), interpolation=cv2.INTER_AREA))
                idx += 1
            cap.release()
            self.assertEqual(acc.cuts(), [], f"Real leaf clip produced cuts at threshold {th}")


if __name__ == "__main__":
    unittest.main()
