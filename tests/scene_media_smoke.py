import io
import json
import sys
import tempfile
import types
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "cep" / "backend"))
import media  # noqa: E402
import tracker  # noqa: E402


def textured_patch_shape(size=96):
    frame = np.zeros((size, size, 3), dtype=np.uint8)
    frame[:, :] = (30, 30, 30)
    rng = np.random.default_rng(7)
    # Deterministic textured square + colored circle (non-uniform, high match score).
    for y in range(20, 70, 6):
        for x in range(20, 70, 6):
            if (x + y) % 12 == 0:
                frame[y:y + 4, x:x + 4] = (210, 210, 210)
    cv2.circle(frame, (48, 48), 10, (20, 40, 240), -1)
    return frame


class SceneAndImageSourceSmokeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        try:
            cls.ffmpeg = media.resolve_ffmpeg()
        except media.MediaError as error:
            raise unittest.SkipTest(str(error))

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp(dir=str(ROOT / "tests"), prefix="scene-smoke-")
        self.root = Path(self.temp_dir)

    def tearDown(self):
        import shutil
        shutil.rmtree(self.root, ignore_errors=True)

    def test_scene_cut_detection_on_sequence_ffmpeg(self):
        # Frames 0..11: dark navy scene; frames 12..19: bright yellow-green scene. Cut at absolute source frame 12.
        seq_start = 500
        base_a = np.full((72, 96, 3), (40, 20, 10), dtype=np.uint8)
        base_b = np.full((72, 96, 3), (30, 230, 210), dtype=np.uint8)
        for i in range(20):
            frame = (base_a if i < 12 else base_b).copy()
            cv2.rectangle(frame, (5 + (i % 12), 10), (20 + (i % 12), 25), (200, 80, 80) if i < 12 else (40, 90, 40), -1)
            self.assertTrue(cv2.imwrite(str(self.root / f"shot_{seq_start + i:04d}.png"), frame))
        pattern = str(self.root / "shot_%04d.png")
        args = media.make_parser().parse_args([
            "scenes", "--input", pattern, "--source-kind", "sequence",
            "--sequence-start", str(seq_start), "--fps", "24",
            "--width", "96", "--height", "72", "--trim-start", "0", "--trim-end", "20",
            "--threshold", "0.26", "--json-out", str(self.root / "cuts.json"),
        ])
        with redirect_stdout(io.StringIO()):
            result = media.scan_scene_cuts(args)
        self.assertEqual(result["cuts"], [12], f"Expected single cut at frame 12, got {result['cuts']}")
        saved = json.loads((self.root / "cuts.json").read_text(encoding="utf-8"))
        self.assertEqual(saved["cuts"], [12])

    def test_frame_cut_score_low_for_small_motion_high_for_cut(self):
        a = np.zeros((120, 192, 3), dtype=np.uint8)
        for y in range(120):
            a[y, :, :] = (int(y * 1.5) % 255, 60 + y, 180 - y)
        cv2.circle(a, (60, 60), 35, (20, 120, 220), -1)
        b = a.copy()
        b[10:20, 10:20] = (255, 255, 255)  # small local change
        pan = np.roll(a, 40, axis=1)
        c = 255 - a  # complete scene change
        s_small = media.frame_cut_score(a, b)
        s_pan = media.frame_cut_score(a, pan)
        s_cut = media.frame_cut_score(a, c)
        self.assertLess(s_small, 0.08)
        self.assertLess(s_pan, 0.12, "Camera pan must not be flagged as a cut")
        self.assertGreater(s_cut, 0.45)
        self.assertGreater(s_cut, s_small)

    def test_match_patch_finds_moved_object_after_cut(self):
        rng = np.random.default_rng(3)
        bg_a = rng.integers(0, 40, (200, 240, 3), dtype=np.uint8)
        bg_b = rng.integers(150, 255, (200, 240, 3), dtype=np.uint8)
        obj = textured_patch_shape(60)  # 60x60 textured patch
        bg_a[20:80, 30:90] = obj
        bg_b[95:155, 120:180] = obj  # object moved to center (150, 125)
        m = media.match_patch_on_frame(bg_a, bg_b, 60, 50, patch_size=56)
        self.assertEqual(m["reason"], "ok")
        self.assertGreater(m["score"], 0.8, f"Expected high correlation, got {m['score']}")
        self.assertAlmostEqual(m["x"], 150, delta=3)
        self.assertAlmostEqual(m["y"], 125, delta=3)

        # Uniform empty background -> refuses to guess (uniform_patch)
        blank = np.full((200, 240, 3), 128, dtype=np.uint8)
        m_blank = media.match_patch_on_frame(blank, bg_b, 20, 20, patch_size=40)
        self.assertEqual(m_blank["reason"], "uniform_patch")

    def test_match_patch_handles_rotated_cut_patch(self):
        # Large patch on a 4K-like frame rotated by ~28 degrees should still be found near the expected place.
        ref = np.zeros((540, 960, 3), dtype=np.uint8)
        ref[:] = (40, 45, 50)
        patch_img = textured_patch_shape(120)
        ref[180:300, 380:500] = patch_img
        # Rotate whole target canvas by -26 deg (camera roll) so patch moves with rotation.
        angle = -26.0
        M = cv2.getRotationMatrix2D((480, 270), angle, 1.0)
        tgt = cv2.warpAffine(ref, M, (960, 540), flags=cv2.INTER_LINEAR, borderValue=(90, 30, 140))
        # Expected rotated center of (440, 240) via the exact warp matrix
        mp = M @ np.array([440.0, 240.0, 1.0])
        m = media.match_patch_on_frame(ref, tgt, 440, 240, patch_size=0, min_score=0.5)
        self.assertEqual(m["reason"], "ok")
        self.assertGreater(m["score"], 0.65)
        self.assertAlmostEqual(m["x"], mp[0], delta=6, msg=f"Expected x~{mp[0]}, got {m['x']}")
        self.assertAlmostEqual(m["y"], mp[1], delta=6, msg=f"Expected y~{mp[1]}, got {m['y']}")

    def test_match_patch_cli_with_image_manifest(self):
        files = []
        obj = textured_patch_shape(48)
        for idx in range(4):
            canvas = np.full((160, 200, 3), 25 * (idx + 1), dtype=np.uint8)
            x = 20 + idx * 30
            y = 30 + idx * 15
            canvas[y:y + 48, x:x + 48] = obj
            p = self.root / f"frame_{idx:03d}.png"
            cv2.imwrite(str(p), canvas)
            files.append(str(p))
        manifest = self.root / "manifest.json"
        manifest.write_text(json.dumps({
            "files": files, "start_frame": 100, "width": 200, "height": 160, "fps": 24,
        }), encoding="utf-8")

        source = media.ImageFolderFrameSource(str(manifest), 100, 104)
        img = source.read(102)
        self.assertEqual(int(img[0, 0, 0]), 75, "start_frame offset maps absolute frame 102 to third PNG (idx=2 -> 25*3)")
        source.close()

        jobs_file = self.root / "jobs.json"
        # Reference patch center at frame 101: x = 50 + 24 = 74, y = 45 + 24 = 69; target frame 102 center: x=80+24=104, y=60+24=84
        jobs_file.write_text(json.dumps({
            "threshold": 0.5,
            "jobs": [
                {"key": "a", "groupId": "g1", "refFrame": 101, "targetFrame": 102, "x": 74, "y": 69, "patchSize": 40},
                {"key": "b", "groupId": "g1", "refFrame": 101, "targetFrame": 102, "x": 74, "y": 69, "patchSize": 40},
            ],
        }), encoding="utf-8")
        args = media.make_parser().parse_args([
            "match-patch", "--image-manifest", str(manifest),
            "--jobs", str(jobs_file), "--trim-start", "100", "--trim-end", "104",
            "--json-out", str(self.root / "matches.json"),
        ])
        with redirect_stdout(io.StringIO()):
            out = media.run_match_patch(args)
        self.assertEqual(len(out["results"]), 2)
        r = out["results"][0]
        self.assertTrue(r["ok"])
        self.assertAlmostEqual(r["x"], 104, delta=3)
        self.assertAlmostEqual(r["y"], 84, delta=3)

    def test_tracker_run_uses_image_manifest_without_ffmpeg(self):
        files = []
        for idx in range(8):
            frame = np.full((60, 80, 3), 10 + idx * 20, dtype=np.uint8)
            p = self.root / f"ae_{idx:04d}.png"
            cv2.imwrite(str(p), frame)
            files.append(str(p))
        manifest = self.root / "ae_manifest.json"
        manifest.write_text(json.dumps({
            "files": files, "start_frame": 10, "width": 80, "height": 60, "fps": 24,
        }), encoding="utf-8")

        seen_means = []

        class FakeModel:
            @classmethod
            def from_checkpoint(cls, *a, **kw):
                return cls()

            def track_frame(self, frame, query_points_xy=None, state=None):
                seen_means.append(float(frame[0, 0, 0]))
                pos = np.array([[float(state["n"]), 0]], dtype=np.float32) if state else np.array([[10, 10]], dtype=np.float32)
                if state is None:
                    state = {"n": 0}
                    pos = np.array([[10, 10]], dtype=np.float32)
                else:
                    state["n"] += 1
                    pos = np.array([[10 + state["n"], 10]], dtype=np.float32)
                return pos, np.ones((1,), dtype=bool), state

        fake_module = types.ModuleType("tapnet.tapnextpp.votsp2026.model")
        fake_module.TAPNextPP = FakeModel
        args = tracker.make_parser().parse_args([
            "--video", files[0], "--image-manifest", str(manifest),
            "--points", "20,20", "--start-frame", "11", "--direction", "both",
            "--trim-start", "10", "--trim-end", "15",
            "--source-width", "80", "--source-height", "60", "--fps", "24", "--source-frame-count", "20",
            "--json-out", str(self.root / "res.json"), "--no-video", "--device", "cpu",
        ])
        with (
            mock.patch.dict(sys.modules, {"tapnet.tapnextpp.votsp2026.model": fake_module}),
            mock.patch.object(tracker, "load_checkpoint", return_value="fake.ckpt"),
            redirect_stdout(io.StringIO()),
        ):
            result = tracker.run(args)
        self.assertEqual(result["frame_source"], "after-effects")
        self.assertEqual(result["start_frame"], 10)
        self.assertEqual(result["frame_count"], 5, "Frames 10..14 tracked")
        # First tracked frame (backward from 11) is source frame 11 -> pixel value 10 + (11-10)*20 = 30.
        self.assertIn(30.0, seen_means)
        self.assertIn(90.0, seen_means, "Source frame 14 pixel mean read from PNG file index 4")

    def test_manifest_with_utf8_bom_and_cyrillic_path(self):
        folder = self.root / "папка с кириллицей"
        folder.mkdir(parents=True, exist_ok=True)
        import cv2
        paths = []
        for idx in range(3):
            p = folder / f"кадр_{idx:03d}.png"
            ok, buf = cv2.imencode(".png", np.full((40, 50, 3), idx * 50 + 20, dtype=np.uint8))
            self.assertTrue(ok)
            p.write_bytes(buf.tobytes())
            paths.append(str(p))
        manifest = folder / "манифест.json"
        payload = json.dumps({"files": paths, "start_frame": 7, "width": 50, "height": 40, "fps": 24})
        # ExtendScript File with encoding="UTF-8" writes a BOM.
        manifest.write_bytes(b"\xef\xbb\xbf" + payload.encode("utf-8"))
        source = media.ImageFolderFrameSource(str(manifest), 7, 10)
        frame = source.read(9)
        source.close()
        self.assertEqual(int(frame[0, 0, 0]), 120)


if __name__ == "__main__":
    unittest.main()
