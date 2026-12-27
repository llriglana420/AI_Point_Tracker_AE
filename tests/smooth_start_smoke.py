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


def step_jitter(series):
    deltas = np.diff(np.asarray(series, dtype=float), axis=0)
    norms = np.linalg.norm(deltas, axis=-1)
    return float(np.mean(np.abs(np.diff(norms))))


class SmoothStartupPositionsTest(unittest.TestCase):
    def test_zero_fade_is_bit_identical_and_preserves_dtype(self):
        rng = np.random.default_rng(5)
        arr = rng.normal(100, 5, (30, 2)).astype(np.float32)
        out = tracker.smooth_startup_positions(arr, 0)
        self.assertIsInstance(out, np.ndarray)
        self.assertEqual(out.dtype, np.float32)
        self.assertTrue(np.array_equal(out, arr))
        out2 = tracker.smooth_startup_positions(arr, -3)
        self.assertTrue(np.array_equal(out2, arr))

    def test_anchor_is_pinned_and_tail_is_untouched(self):
        k = np.arange(40, dtype=float)
        arr = np.stack([100 + 2 * k + np.where(k < 14, (k % 2) * 8 - 4, 0), 50 + 3 * k], axis=1)
        original = arr.copy()
        out = tracker.smooth_startup_positions(arr, 14)
        self.assertEqual(out[0].tolist(), original[0].tolist(), "Query frame must not move")
        self.assertTrue(np.array_equal(out[14:], original[14:]), "Frames after fade must be unchanged")

    def test_constant_velocity_motion_is_preserved(self):
        k = np.arange(30, dtype=float)
        arr = np.stack([10 + 2.5 * k, 20 - 1.3 * k], axis=1)
        out = tracker.smooth_startup_positions(arr, 14)
        self.assertTrue(np.allclose(out, arr, atol=1e-6), "Straight-line constant velocity must not bend")

    def test_sawtooth_startup_jitter_is_reduced(self):
        # TAPNext++ startup jitter is a velocity sawtooth (steps alternate around true speed
        # while the motion-memory state fills), integrated into positions.
        k = np.arange(30, dtype=float)
        vel_jit = np.where(k < 14, (k % 2) * 1.4 - 0.7, 0.0)
        arr = np.stack([100 + np.cumsum(2.0 + vel_jit), 50 + np.cumsum(1.0 + vel_jit)], axis=1)
        before = step_jitter(arr[:14])
        after = step_jitter(tracker.smooth_startup_positions(arr, 14)[:14])
        self.assertLess(after, before * 0.5, f"Expected strong jitter reduction: {before} -> {after}")

    def test_multi_point_3d_input_is_supported(self):
        k = np.arange(20, dtype=float)
        p1 = np.stack([10 + 2 * k, 20 + k], axis=1)
        p2 = np.stack([200 - k + np.where(k < 10, (k % 2) * 5, 0), 80 + 3 * k], axis=1)
        batch = np.stack([p1, p2], axis=1)
        out = tracker.smooth_startup_positions(batch, 10)
        self.assertEqual(out.shape, (20, 2, 2))
        self.assertTrue(np.allclose(out[:, 0, :], p1, atol=1e-6))
        self.assertTrue(np.array_equal(out[0], batch[0]))


class SmoothStartTrackerRunTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp(dir=str(ROOT / "tests"), prefix="smooth-start-"))

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def _run_with_fake(self, extra_args, direction="both", with_warmup=False):
        files = []
        for idx in range(24):
            frame = np.full((40, 60, 3), idx * 5, dtype=np.uint8)
            p = self.root / f"f_{idx:04d}.png"
            cv2.imwrite(str(p), frame)
            files.append(str(p))
        manifest = self.root / "manifest.json"
        manifest.write_text(json.dumps({
            "files": files, "start_frame": 0, "width": 60, "height": 40, "fps": 25,
        }), encoding="utf-8")

        warmup_calls = []

        class FakeModel:
            @classmethod
            def from_checkpoint(cls, *a, **kw):
                return cls()

            def warmup(self):
                warmup_calls.append("warmed")

            def track_frame(self, frame, query_points_xy=None, state=None):
                if state is None:
                    state = {"k": 0, "x": 30.0, "y": 20.0}
                else:
                    kk = state["k"] + 1
                    jit = ((kk % 2) * 1.4 - 0.7) if kk < 14 else 0.0
                    state = {"k": kk, "x": state["x"] + 1.5 + jit, "y": state["y"] + 1.0 + jit}
                pos = np.array([[state["x"], state["y"]]], dtype=np.float32)
                vis = np.ones((1,), dtype=bool)
                return pos, vis, state

        if not with_warmup:
            FakeModel.warmup = None
            delattr(FakeModel, "warmup")

        fake_module = types.ModuleType("tapnet.tapnextpp.votsp2026.model")
        fake_module.TAPNextPP = FakeModel
        out_json = self.root / "res.json"
        argv = [
            "--video", files[0], "--image-manifest", str(manifest),
            "--points", "30,20", "--start-frame", "10", "--direction", direction,
            "--trim-start", "0", "--trim-end", "20",
            "--source-width", "60", "--source-height", "40", "--fps", "25", "--source-frame-count", "24",
            "--json-out", str(out_json), "--no-video", "--device", "cpu",
        ] + extra_args
        args = tracker.make_parser().parse_args(argv)
        with (
            mock.patch.dict(sys.modules, {"tapnet.tapnextpp.votsp2026.model": fake_module}),
            mock.patch.object(tracker, "load_checkpoint", return_value="fake.ckpt"),
            redirect_stdout(io.StringIO()),
        ):
            result = tracker.run(args)
        return result, warmup_calls

    def test_default_flag_is_off_and_warmup_is_optional(self):
        default_res, warmup_calls = self._run_with_fake([], direction="both")
        self.assertEqual(warmup_calls, [], "FakeModel without warmup must not fail and warmup not be required")
        explicit_zero, _ = self._run_with_fake(["--smooth-start", "0"], direction="both")
        self.assertEqual(default_res["tracks"], explicit_zero["tracks"], "Default must be bit-identical to --smooth-start 0")

        _, warm = self._run_with_fake(["--smooth-start", "0"], direction="forward", with_warmup=True)
        self.assertEqual(warm, ["warmed"], "model.warmup() must be called once when available")

    def test_smooth_start_14_smooths_both_directions_and_pins_query(self):
        raw, _ = self._run_with_fake(["--smooth-start", "0"], direction="both")
        sm, _ = self._run_with_fake(["--smooth-start", "14"], direction="both")
        q = 10
        # Both passes start at frame 10 with (30, 20); query frame is exact and identical.
        q_idx = q - raw["start_frame"]
        self.assertEqual(raw["tracks"][0]["positions"][q_idx], sm["tracks"][0]["positions"][q_idx])
        self.assertAlmostEqual(sm["tracks"][0]["positions"][q_idx][0], 30.0, places=4)
        self.assertAlmostEqual(sm["tracks"][0]["positions"][q_idx][1], 20.0, places=4)

        # Forward tail (after query+14) untouched.
        positions_raw = np.array(raw["tracks"][0]["positions"])
        positions_sm = np.array(sm["tracks"][0]["positions"])
        self.assertTrue(np.array_equal(positions_raw[q_idx + 14:], positions_sm[q_idx + 14:]))

        # Forward segment near query has less step jitter.
        fwd_raw = positions_raw[q_idx:q_idx + 14]
        fwd_sm = positions_sm[q_idx:q_idx + 14]
        self.assertLess(step_jitter(fwd_sm), step_jitter(fwd_raw) * 0.5)


if __name__ == "__main__":
    unittest.main()
