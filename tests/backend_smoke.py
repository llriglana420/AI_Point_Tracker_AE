import importlib.util
import io
import json
import sys
import tempfile
import types
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest import mock

import numpy as np
import cv2

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "cep" / "backend"))
SPEC = importlib.util.spec_from_file_location("tracker", ROOT / "cep" / "backend" / "tracker.py")
tracker = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(tracker)


class BackendSmokeTest(unittest.TestCase):
    def test_localization(self):
        self.assertEqual(set(tracker.MESSAGES["ru"]), set(tracker.MESSAGES["en"]))
        tracker.set_language("en")
        self.assertEqual(tracker.text("no_frames"), "The video contains no frames")
        self.assertEqual(
            tracker.text("initializing", resolution=512, device="CUDA"),
            "Initializing TAPNext++ (512, CUDA)… The first run may take 20–60 seconds.",
        )
        tracker.set_language("ru")
        self.assertEqual(tracker.text("no_frames"), "Видео не содержит кадров")

    def test_dependency_diagnostics(self):
        with (
            mock.patch.object(tracker, "np", None),
            mock.patch.object(tracker, "cv2", None),
            mock.patch.object(tracker, "torch", None),
            mock.patch.object(tracker.importlib.util, "find_spec", return_value=None),
        ):
            self.assertEqual(
                tracker.missing_dependencies(),
                ["numpy", "opencv-python", "torch", "tapnet"],
            )
        tracker.set_language("ru")
        self.assertIn("install.bat", tracker.text("dependencies_missing", packages="numpy"))

    def test_points(self):
        points = tracker.parse_points("10.5,20;30,40")
        np.testing.assert_allclose(points, [[10.5, 20], [30, 40]])
        with self.assertRaises(ValueError):
            tracker.parse_points("not-a-point")

    def test_payload_and_existing_fixture(self):
        points = np.array([[10, 20]], dtype=np.float32)
        tracks = np.array([[[10, 20]], [[11, 21]], [[12, 22]]], dtype=np.float32)
        visible = np.array([[True], [True], [False]])
        payload = tracker.build_payload(
            width=100,
            height=80,
            fps=24,
            start_frame=5,
            source_frame_count=20,
            points_text="10,20",
            points=points,
            tracks=tracks,
            visibles=visible,
        )
        self.assertEqual(payload["frame_count"], 3)
        self.assertEqual(payload["tracks"][0]["occluded"], [False, False, True])
        self.assertEqual(payload["tracks"][0]["positions"][1], [11.0, 21.0])

        fixture = json.loads((ROOT / "tracks.json").read_text(encoding="utf-8"))
        positions = fixture["tracks"][0]["positions"]
        occluded = fixture["tracks"][0]["occluded"]
        self.assertEqual(len(positions), 45)
        self.assertEqual(len(occluded), 45)
        self.assertEqual(sum(occluded), 8)

    def test_pass_ranges(self):
        self.assertEqual(
            list(tracker.pass_frame_indices(22, 10, 30, True)),
            list(range(22, 9, -1)),
        )
        self.assertEqual(
            list(tracker.pass_frame_indices(22, 10, 30, False)),
            list(range(22, 30)),
        )

    def test_bidirectional_rollout_merges_chronologically(self):
        class FakeModel:
            initializations = 0
            load_calls = 0

            @classmethod
            def from_checkpoint(cls, *args, **kwargs):
                cls.load_calls += 1
                return cls()

            def track_frame(self, frame, query_points_xy=None, state=None):
                if state is None:
                    type(self).initializations += 1
                    state = {"step": 0, "base": query_points_xy.copy()}
                else:
                    state["step"] += 1
                offset = np.array([[state["step"], 0]], dtype=np.float32)
                position = state["base"] + offset
                visible = np.ones((len(position),), dtype=bool)
                return position, visible, state

        fake_module = types.ModuleType("tapnet.tapnextpp.votsp2026.model")
        fake_module.TAPNextPP = FakeModel
        written = {}

        def capture_write(path_instance, data, encoding=None, errors=None, newline=None):
            written["data"] = data
            return len(data)

        args = tracker.make_parser().parse_args([
            "--video", str(ROOT / "test.mp4"),
            "--points", "100,100",
            "--start-frame", "22",
            "--direction", "both",
            "--trim-start", "10",
            "--trim-end", "30",
            "--json-out", str(ROOT / "tests" / "fake-result.json"),
            "--no-video",
            "--device", "cpu",
        ])
        stdout = io.StringIO()
        with (
            mock.patch.dict(sys.modules, {"tapnet.tapnextpp.votsp2026.model": fake_module}),
            mock.patch.object(tracker, "load_checkpoint", return_value="fake.ckpt"),
            mock.patch.object(Path, "write_text", new=capture_write),
            redirect_stdout(stdout),
        ):
            result = tracker.run(args)

        self.assertEqual(FakeModel.load_calls, 1)
        self.assertEqual(FakeModel.initializations, 2)
        self.assertEqual(result["start_frame"], 10)
        self.assertEqual(result["query_frame"], 22)
        self.assertEqual(result["trim_start"], 10)
        self.assertEqual(result["trim_end"], 30)
        self.assertEqual(result["frame_count"], 20)
        self.assertEqual(len(result["tracks"][0]["positions"]), 20)
        self.assertEqual(json.loads(written["data"])["frame_count"], 20)
        events = [json.loads(line) for line in stdout.getvalue().splitlines() if line]
        progress_directions = {
            event.get("direction") for event in events if event["type"] == "progress"
        }
        self.assertEqual(progress_directions, {"backward", "forward"})
        self.assertEqual(events[-1]["type"], "complete")

    def test_bidirectional_tracking_on_png_sequence(self):
        class FakeSequenceModel:
            initializations = 0

            @classmethod
            def from_checkpoint(cls, *args, **kwargs):
                return cls()

            def track_frame(self, frame, query_points_xy=None, state=None):
                if state is None:
                    type(self).initializations += 1
                    state = {"step": 0, "base": query_points_xy.copy()}
                else:
                    state["step"] += 1
                position = state["base"] + np.array([[state["step"], 0]], dtype=np.float32)
                return position, np.ones((len(position),), dtype=bool), state

        fake_module = types.ModuleType("tapnet.tapnextpp.votsp2026.model")
        fake_module.TAPNextPP = FakeSequenceModel
        with tempfile.TemporaryDirectory(dir=ROOT / "tests") as temporary:
            root = Path(temporary)
            for index in range(6):
                frame = np.full((48, 64, 3), 20 + index * 20, dtype=np.uint8)
                self.assertTrue(cv2.imwrite(str(root / f"shot_{100 + index:04d}.png"), frame))
            args = tracker.make_parser().parse_args([
                "--video", str(root / "shot_0100.png"),
                "--input", str(root / "shot_%04d.png"),
                "--use-ffmpeg",
                "--source-kind", "sequence",
                "--source-sequence-start", "100",
                "--source-width", "64",
                "--source-height", "48",
                "--fps", "24",
                "--source-frame-count", "6",
                "--points", "10,12",
                "--start-frame", "2",
                "--direction", "both",
                "--trim-start", "1",
                "--trim-end", "5",
                "--json-out", str(root / "result.json"),
                "--no-video",
                "--device", "cpu",
            ])
            with (
                mock.patch.dict(sys.modules, {"tapnet.tapnextpp.votsp2026.model": fake_module}),
                mock.patch.object(tracker, "load_checkpoint", return_value="fake.ckpt"),
                redirect_stdout(io.StringIO()),
            ):
                result = tracker.run(args)
            saved = json.loads((root / "result.json").read_text(encoding="utf-8"))

        self.assertEqual(FakeSequenceModel.initializations, 2)
        self.assertEqual(result["start_frame"], 1)
        self.assertEqual(result["query_frame"], 2)
        self.assertEqual(result["frame_count"], 4)
        self.assertEqual(saved["tracks"][0]["positions"], [[11.0, 12.0], [10.0, 12.0], [11.0, 12.0], [12.0, 12.0]])


if __name__ == "__main__":
    unittest.main()
