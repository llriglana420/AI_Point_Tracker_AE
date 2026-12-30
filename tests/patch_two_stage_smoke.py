import sys
import unittest
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "cep" / "backend"))
import media  # noqa: E402


class TwoStagePatchMatchSmokeTest(unittest.TestCase):
    def setUp(self):
        rng = np.random.default_rng(12)
        # Rich textured background with non-repeating colored landmarks.
        self.bg_a = rng.integers(25, 90, (540, 960, 3), dtype=np.uint8)
        patch = rng.integers(0, 255, (80, 80, 3), dtype=np.uint8)
        cv2.circle(patch, (40, 40), 22, (30, 220, 240), -1)
        cv2.rectangle(patch, (8, 8), (28, 28), (240, 40, 30), -1)
        self.px, self.py = 460, 250  # center on ref
        self.bg_a[self.py - 40:self.py + 40, self.px - 40:self.px + 40] = patch

    def rotated_target(self, angle_deg, target_center):
        h, w = self.bg_a.shape[:2]
        m = cv2.getRotationMatrix2D((w / 2.0, h / 2.0), angle_deg, 1.0)
        rotated = cv2.warpAffine(self.bg_a, m, (w, h), flags=cv2.INTER_LINEAR, borderValue=(15, 15, 15))
        # Locate where original point landed: rotation matrix maps point to new coords
        mp = m @ np.array([self.px, self.py, 1.0])
        # Canvas rotation about center maps point predictably; also add translation by rolling canvas
        dx = int(round(target_center[0] - mp[0]))
        dy = int(round(target_center[1] - mp[1]))
        shifted = cv2.warpAffine(rotated, np.float32([[1, 0, dx], [0, 1, dy]]), (w, h), flags=cv2.INTER_LINEAR, borderValue=(15, 15, 15))
        expected = (self.px * m[0, 0] + self.py * m[0, 1] + m[0, 2] + dx,
                    self.px * m[1, 0] + self.py * m[1, 1] + m[1, 2] + dy)
        return shifted, expected

    def test_rotated_60_deg_and_65_deg_with_high_threshold(self):
        for angle in (60, 65, -62, 78):
            target, expected = self.rotated_target(angle, (650, 300))
            m = media.match_patch_on_frame(self.bg_a, target, self.px, self.py, patch_size=64, min_score=0.85)
            self.assertEqual(m["reason"], "ok", f"Angle {angle}: expected ok, got {m}")
            self.assertGreaterEqual(m["score"], 0.85, f"Angle {angle}: score {m['score']} below 0.85")
            self.assertAlmostEqual(m["x"], expected[0], delta=3.0, msg=f"Angle {angle}: x {m['x']} vs {expected[0]}")
            self.assertAlmostEqual(m["y"], expected[1], delta=3.0, msg=f"Angle {angle}: y {m['y']} vs {expected[1]}")
            self.assertAlmostEqual(m["angle"], angle, delta=2.0, msg=f"Angle {angle}: found angle {m['angle']}")

    def test_missing_object_fails_honestly_at_085(self):
        # Completely unrelated scene: no patch from ref exists -> ok must be False at 0.85 threshold.
        rng = np.random.default_rng(99)
        unrelated = rng.integers(120, 255, (540, 960, 3), dtype=np.uint8)
        m = media.match_patch_on_frame(self.bg_a, unrelated, self.px, self.py, patch_size=64, min_score=0.85)
        self.assertFalse(m["reason"] == "ok" and m["score"] >= 0.85, f"Must not report ok on missing object: {m}")


if __name__ == "__main__":
    unittest.main()
