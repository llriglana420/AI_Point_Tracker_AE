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

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "cep" / "backend"))
import tracker  # noqa: E402


class FakeResponse(io.BytesIO):
    def __init__(self, data: bytes, content_length: int | None = None):
        super().__init__(data)
        self.headers = {"Content-Length": str(len(data) if content_length is None else content_length)}


class BrokenResponse(FakeResponse):
    def read(self, n=-1):
        chunk = super().read(min(n, 1024) if n < 0 else n)
        if not chunk and self.tell() < len(self.getvalue()):
            raise OSError("connection reset")
        if self.tell() >= min(2048, len(self.getvalue())) and len(self.getvalue()) > 2048:
            raise OSError("connection reset mid-download")
        return chunk


class CheckpointDownloadSmokeTest(unittest.TestCase):
    def setUp(self):
        self.temp_dir = Path(tempfile.mkdtemp(dir=str(ROOT / "tests"), prefix="ckpt-smoke-"))
        tracker.set_language("ru")

    def tearDown(self):
        shutil.rmtree(self.temp_dir, ignore_errors=True)

    def read_events(self, buf: io.StringIO):
        return [json.loads(line) for line in buf.getvalue().splitlines() if line.strip()]

    def test_atomic_download_and_progress_events(self):
        payload = b"ABCD" * (1024 * 1024 // 4)  # 1 MiB
        destination = self.temp_dir / "weights" / "tapnextpp_256.ckpt"
        part_path = destination.with_name(destination.name + ".part")
        part_path.parent.mkdir(parents=True)
        part_path.write_bytes(b"stale partial")

        buf = io.StringIO()
        with mock.patch.object(tracker.urllib.request, "urlopen", return_value=FakeResponse(payload)), redirect_stdout(buf):
            result = tracker.download_checkpoint("https://example.invalid/model.ckpt", destination, 256, interval=0)

        self.assertEqual(result, destination)
        self.assertTrue(destination.is_file())
        self.assertEqual(destination.read_bytes(), payload)
        self.assertFalse(part_path.exists(), ".part must be renamed, not left behind")
        events = self.read_events(buf)
        stages = [e for e in events if e["type"] == "stage" and e["stage"] == "downloading_checkpoint"]
        self.assertEqual(len(stages), 1)
        self.assertIn("только один раз", stages[0]["message"])
        progress = [e for e in events if e["type"] == "checkpoint_progress"]
        self.assertTrue(progress)
        self.assertEqual(progress[-1]["percent"], 100.0)
        self.assertAlmostEqual(progress[-1]["downloadedMb"], 1.0, places=1)

    def test_partial_file_removed_on_connection_failure(self):
        destination = self.temp_dir / "tapnextpp_256.ckpt"
        part_path = destination.with_name(destination.name + ".part")
        big_payload = b"Z" * 8192

        def flaky_open(*args, **kwargs):
            response = io.BytesIO(big_payload)
            real_read = response.read

            def broken_read(size=-1):
                if response.tell() >= 2048:
                    raise OSError("network dropped")
                return real_read(size)

            response.read = broken_read
            response.headers = {"Content-Length": str(len(big_payload))}
            return response

        buf = io.StringIO()
        with mock.patch.object(tracker.urllib.request, "urlopen", side_effect=flaky_open), redirect_stdout(buf):
            with self.assertRaises(OSError):
                tracker.download_checkpoint("https://example.invalid/model.ckpt", destination, 256, interval=0)

        self.assertFalse(destination.exists(), "Destination must not exist after failed download")
        self.assertFalse(part_path.exists(), ".part must be cleaned up after failure")

    def test_corrupt_cached_checkpoint_redownloaded_once(self):
        fake_home = self.temp_dir / "home"
        cache_dir = fake_home / ".cache" / "tapnextpp"
        cache_dir.mkdir(parents=True)
        corrupt = cache_dir / "tapnextpp_512.ckpt"
        corrupt.write_bytes(b"CORRUPT")

        attempts = []

        class FakeTAP:
            @classmethod
            def from_checkpoint(cls, path_str, **kw):
                attempts.append(path_str)
                data = Path(path_str).read_bytes()
                if data != b"GOOD_WEIGHTS":
                    raise RuntimeError("PytorchStreamReader failed reading file data")
                return {"ok": True}

        fake_module = types.ModuleType("tapnet.tapnextpp.votsp2026.model")
        fake_module.TAPNextPP = FakeTAP
        good_bytes = b"GOOD_WEIGHTS"

        buf = io.StringIO()
        with (
            mock.patch.object(Path, "home", return_value=fake_home),
            mock.patch.dict(sys.modules, {"tapnet.tapnextpp.votsp2026.model": fake_module}),
            mock.patch.object(tracker.urllib.request, "urlopen", return_value=FakeResponse(good_bytes)),
            redirect_stdout(buf),
        ):
            model = tracker.build_model_from_checkpoint(512, str(corrupt), "cpu", False, None)

        self.assertEqual(model, {"ok": True})
        self.assertEqual(len(attempts), 2, "Exactly one retry after deleting corrupt cache file")
        self.assertEqual(corrupt.read_bytes(), good_bytes)

    def test_explicit_user_checkpoint_never_deleted_on_error(self):
        custom = self.temp_dir / "my_custom.ckpt"
        custom.write_bytes(b"MY CUSTOM DATA")
        fake_module = types.ModuleType("tapnet.tapnextpp.votsp2026.model")

        class AlwaysFail:
            @classmethod
            def from_checkpoint(cls, *args, **kwargs):
                raise RuntimeError("bad custom checkpoint")

        fake_module.TAPNextPP = AlwaysFail
        with (
            mock.patch.dict(sys.modules, {"tapnet.tapnextpp.votsp2026.model": fake_module}),
            mock.patch.object(tracker.urllib.request, "urlopen") as urlopen_mock,
        ):
            with self.assertRaises(RuntimeError):
                tracker.build_model_from_checkpoint(512, str(custom), "cpu", False, str(custom))

        urlopen_mock.assert_not_called()
        self.assertEqual(custom.read_bytes(), b"MY CUSTOM DATA", "Explicit user file must never be deleted")


if __name__ == "__main__":
    unittest.main()
