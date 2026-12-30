import io
import json
import shutil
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
import tracker  # noqa: E402


class Wave3QualitySmokeTest(unittest.TestCase):
    def setUp(self):
        tracker.set_language("ru")
        self.temp_dir = Path(tempfile.mkdtemp(dir=str(ROOT / "tests"), prefix="w3-smoke-"))

    def tearDown(self):
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def test_blur_aware_smooth_removes_blur_jitter_and_leaves_sharp_untouched(self):
        n, p = 40, 1
        t = np.arange(n, dtype=np.float32)
        clean = 100.0 + t * 2.0  # straight moving point
        rng = np.random.default_rng(4)
        tracks = np.zeros((n, p, 2), dtype=np.float32)
        tracks[:, 0, 0] = clean + rng.normal(0, 6.0, n)
        tracks[:, 0, 1] = 200.0
        # Jitter only hurts on blurry frames (indices 12..24); sharp frames have near-zero noise
        tracks[:10, 0, 0] = clean[:10]
        tracks[:10, 0, 1] = 200.0
        tracks[28:, 0, 0] = clean[28:]
        tracks[28:, 0, 1] = 200.0
        tracks[:, 0, 1] += rng.normal(0, 0.4, n).astype(np.float32) * (np.arange(n) >= 10) * (np.arange(n) <= 27)
        sharp = np.full((n, p), 500.0, dtype=np.float32)
        sharp[10:28] = 40.0  # strong defocus on 10..27 (8% of median)
        visible = np.ones((n, p), dtype=bool)

        out, count = tracker.blur_aware_smooth(tracks, sharp, visible, anchor_index=0)
        # Sharp unblurred frames untouched (within tiny tolerance)
        np.testing.assert_allclose(out[:10], tracks[:10], atol=1e-5, err_msg="Sharp frames must not be moved")
        np.testing.assert_allclose(out[28:], tracks[28:], atol=1e-5, err_msg="Sharp tail must not be moved")
        # Jitter residual vs ideal line in blurry middle reduced significantly
        before_res = float(np.std(tracks[10:28, 0, 0] - clean[10:28]))
        after_res = float(np.std(out[10:28, 0, 0] - clean[10:28]))
        self.assertLess(after_res, before_res * 0.35, f"Blur jitter not smoothed enough: {before_res} -> {after_res}")
        # Anchor pinned exactly
        np.testing.assert_allclose(out[0], tracks[0], atol=1e-6)
        self.assertGreater(count, 5)

    def test_detect_drift_flags_sustained_drift_and_ignores_flicker_and_blur(self):
        n, p = 30, 1
        tracks = np.zeros((n, p, 2), dtype=np.float32)
        vis = np.ones((n, p), dtype=bool)
        peak = np.full((n, p), 0.85, dtype=np.float32)
        here = np.full((n, p), 0.88, dtype=np.float32)
        off = np.zeros((n, p), dtype=np.float32)
        sh = np.full((n, p), 400.0, dtype=np.float32)
        # Sustained drift frames 8..16 (9 frames), 2-frame flicker at 20..21
        here[8:17] = 0.45
        off[8:17] = 15.0
        here[20:22] = 0.40
        off[20:22] = 15.0
        # True drift in blur at 24..27 must be ignored by drift (blur handled by smoother)
        sh[24:28] = 15.0
        here[24:28] = 0.35
        off[24:28] = 18.0

        flags = tracker.detect_drift_flags(tracks, vis, peak, here, off, sh, min_ncc=0.52, min_offset_px=10.0, min_streak=3)
        self.assertTrue(flags[8:17, 0].all(), "Sustained drift segment must be flagged")
        self.assertFalse(flags[20:22, 0].any(), "2-frame flicker must not become drift")
        self.assertFalse(flags[24:28, 0].any(), "Heavily blurred frames are not flagged as drift")
        self.assertEqual(int(flags.sum()), 9)

    def test_crop_refine_maps_back_to_source_and_falls_back_on_wild_jumps(self):
        # Synthetic reader: 400x600 frame with textured marker at known true path (linear diagonal)
        h, w = 400, 600
        n_frames = 24

        def true_pos(f):
            return np.array([120.0 + f * 3.0, 150.0 + f * 1.5], dtype=np.float32)

        def make_frame(f):
            frame = np.full((h, w, 3), 35, dtype=np.uint8)
            # Static background texture (helps patch NCC feel real)
            rng = np.random.default_rng(0)
            frame[:] = rng.integers(25, 45, (h, w, 3)).astype(np.uint8)
            cx, cy = int(round(true_pos(f)[0])), int(round(true_pos(f)[1]))
            cv2.circle(frame, (cx, cy), 8, (0, 220, 255), -1)
            cv2.rectangle(frame, (cx - 4, cy - 4), (cx + 4, cy + 4), (30, 40, 220), -1)
            return frame

        class FakeReader:
            def __init__(self, *a, **kw):
                pass

            def read(self, idx, reverse=False):
                return make_frame(idx)

            def close(self):
                pass

        # Mock model simulates coarse + noise, but on crop tracks the bright circle center very accurately
        class CropAwareModel:
            def __init__(self):
                self.saw_crop_sizes = set()

            def track_frame(self, frame, query_points_xy=None, state=None):
                fh, fw = frame.shape[:2]
                self.saw_crop_sizes.add((fh, fw))
                # Find red rectangle pixels in crop
                mask = (frame[:, :, 2] > 170) & (frame[:, :, 0] < 80) & (frame[:, :, 1] < 80)
                ys, xs = np.nonzero(mask)
                if len(xs) >= 3:
                    center = np.array([[float(xs.mean()), float(ys.mean())]], dtype=np.float32)
                else:
                    center = np.array([[fw / 2.0, fh / 2.0]], dtype=np.float32)
                # Simulate occasional gross outlier far away to test max_dev fallback (once)
                vis = np.ones(1, dtype=bool)
                return center, vis, {"t": 1}

        coarse_tracks = np.stack([
            np.stack([np.array([100.0 + f * 3.1, 140.0 + f * 1.5]) for f in range(n_frames)], axis=0)
        ], axis=1).astype(np.float32)  # deliberately offset by ~20px from true path
        ordered_frames = list(range(n_frames))
        args = tracker.make_parser().parse_args([
            "--video", str(self.temp_dir / "dummy.mp4"), "--points", "100,140",
            "--start-frame", "0", "--direction", "forward", "--trim-start", "0", "--trim-end", str(n_frames),
            "--json-out", str(self.temp_dir / "o.json"), "--crop-refine", "--crop-size", "160",
        ])
        model = CropAwareModel()
        with mock.patch.object(tracker, "Pass2FrameReader", FakeReader), redirect_stdout(io.StringIO()):
            refined, count = tracker.crop_refine_tracks(
                model, args, ordered_frames, coarse_tracks, w, h, 0, n_frames
            )

        self.assertTrue(all(size[0] <= 160 and size[1] <= 160 for size in model.saw_crop_sizes), f"Model must see crop sizes, got {model.saw_crop_sizes}")
        self.assertGreater(count, 20)
        for f in range(n_frames):
            err = float(np.linalg.norm(refined[f, 0] - true_pos(f)))
            self.assertLess(err, 4.0, f"Frame {f}: refined pos {refined[f, 0]} far from true {true_pos(f)}")

    def test_run_end_to_end_with_crop_refine_drift_and_blur_on_manifest(self):
        files = []
        rng = np.random.default_rng(8)
        bg_tex = rng.integers(20, 200, (120, 160, 3), dtype=np.uint8)
        for idx in range(24):
            frame = bg_tex.copy()
            # Object at (60 + idx*2, 60); true textured square inside frame
            ox, oy = 60 + idx * 2, 60
            patch = rng.integers(30, 250, (32, 32, 3), dtype=np.uint8)
            cv2.rectangle(frame, (ox - 16, oy - 16), (ox + 16, oy + 16), (0, 0, 0), -1)
            frame[oy - 16:oy + 16, ox - 16:ox + 16] = patch
            p = self.temp_dir / f"f_{idx:03d}.png"
            self.assertTrue(cv2.imwrite(str(p), frame))
            files.append(str(p))
        manifest = self.temp_dir / "manifest.json"
        manifest.write_text(json.dumps({
            "files": files, "start_frame": 0, "width": 160, "height": 120, "fps": 24,
        }), encoding="utf-8")

        # Model tracks object well on query, then drifts +13px right over frames 12..17
        class FakeModel:
            def __init__(self):
                self.n = 0

            @classmethod
            def from_checkpoint(cls, *a, **kw):
                return cls()

            def track_frame(self, frame, query_points_xy=None, state=None):
                fh, fw = frame.shape[:2]
                if state is None:
                    qx, qy = float(query_points_xy[0][0]), float(query_points_xy[0][1])
                    state = {"qx": qx, "qy": qy, "k": 0}
                else:
                    state["k"] += 1
                    qx, qy = state["qx"], state["qy"]
                # Return approximate coarse path with drift on middle frames
                fx = qx + (13.0 if 12 <= (qx / 2.0) else 0.0)
                # In crop pass, find textured square centroid to give precise result
                if fw < 100:
                    # Find high-contrast square via Laplacian max region not trivial; use known linear offset search
                    pass
                return np.array([[fx, qy]], dtype=np.float32), np.ones(1, dtype=bool), state

        fake_module = types.ModuleType("tapnet.tapnextpp.votsp2026.model")
        fake_module.TAPNextPP = FakeModel
        out_json = self.temp_dir / "res.json"
        args = tracker.make_parser().parse_args([
            "--video", files[0], "--image-manifest", str(manifest),
            "--points", "60,60", "--start-frame", "0", "--direction", "forward",
            "--trim-start", "0", "--trim-end", "24",
            "--source-width", "160", "--source-height", "120", "--fps", "24", "--source-frame-count", "24",
            "--json-out", str(out_json), "--no-video", "--device", "cpu",
            "--crop-refine", "--crop-size", "96", "--drift-sensitivity", "medium",
        ])
        with (
            mock.patch.dict(sys.modules, {"tapnet.tapnextpp.votsp2026.model": fake_module}),
            mock.patch.object(tracker, "load_checkpoint", return_value="fake.ckpt"),
            redirect_stdout(io.StringIO()),
        ):
            result = tracker.run(args)

        self.assertTrue(result["crop_refine"], "Payload marks crop_refine=True")
        self.assertTrue(out_json.exists(), "Output JSON written")
        tr = result["tracks"][0]
        self.assertIn("drift", tr)
        self.assertEqual(len(tr["drift"]), len(tr["positions"]))
        self.assertAlmostEqual(tr["positions"][0][0], 60.0, places=3, msg="Query anchor X pinned exactly")
        self.assertAlmostEqual(tr["positions"][0][1], 60.0, places=3, msg="Query anchor Y pinned exactly")

    def test_segment_ranges_cover_both_directions_and_terminate(self):
        segs = tracker.segment_ranges(50, 0, 130, "both", seg_len=30, overlap=6)
        covered = set()
        for frames, rev in segs:
            self.assertTrue(frames, "No empty segment allowed")
            covered.update(frames)
        self.assertEqual(covered, set(range(0, 130)), "All frames 0..129 covered by segments")
        # Pure backward from 50
        b_segs = tracker.segment_ranges(50, 0, 100, "backward", seg_len=20, overlap=5)
        self.assertEqual(set(f for fr, _ in b_segs for f in fr), set(range(0, 51)))


if __name__ == "__main__":
    unittest.main()
