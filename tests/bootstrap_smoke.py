import importlib.util
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("bootstrap", ROOT / "installer" / "bootstrap.py")
bootstrap = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(bootstrap)


class BootstrapSmokeTest(unittest.TestCase):
    def test_current_runtime_verification(self):
        result = bootstrap.verify_environment(ROOT / "venv" / "Scripts" / "python.exe")
        self.assertTrue(result.get("ok"), json.dumps(result, ensure_ascii=False))
        self.assertEqual(result["modelError"], "")
        self.assertTrue(result["pythonVersion"])

    def test_panel_copy_preserves_custom_files(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "tests") as temporary:
            destination = Path(temporary) / "extension"
            custom = destination / "backend" / "weights" / "custom.ckpt"
            custom.parent.mkdir(parents=True)
            custom.write_bytes(b"keep-me")
            bootstrap.install_panel(destination, enable_debug=False)
            self.assertTrue((destination / "CSXS" / "manifest.xml").is_file())
            self.assertTrue((destination / "backend" / "media.py").is_file())
            self.assertEqual(custom.read_bytes(), b"keep-me")

    def test_tracking_runtime_dependencies(self):
        requirements = (ROOT / "requirements.txt").read_text(encoding="utf-8")
        self.assertRegex(requirements, r"(?m)^einops>=0\.8,<1$")

    def test_tapnet_uses_pinned_source_archive(self):
        requirements = (ROOT / "requirements.txt").read_text(encoding="utf-8")
        self.assertNotIn("tapnet==0.1.0", requirements)
        self.assertNotIn("git+https://", requirements)
        self.assertIn(
            "tapnet @ https://github.com/google-deepmind/tapnet/archive/"
            "ceedd60bb9f6c9f7c74796e4445aff6c6ddf7c9b.zip",
            requirements,
        )

    def test_supported_python_versions(self):
        architecture_64 = 2**63
        self.assertFalse(bootstrap.python_is_supported((3, 9, 18), architecture_64))
        self.assertTrue(bootstrap.python_is_supported((3, 10, 11), architecture_64))
        self.assertTrue(bootstrap.python_is_supported((3, 12, 9), architecture_64))
        self.assertFalse(bootstrap.python_is_supported((3, 13, 0), architecture_64))
        self.assertFalse(bootstrap.python_is_supported((3, 15, 0), architecture_64))
        self.assertFalse(bootstrap.python_is_supported((3, 12, 9), 2**31))

    def test_missing_torchvision_reinstalls_matching_torch_pair(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "tests") as temporary:
            runtime = Path(temporary) / "runtime"
            python_path = bootstrap.runtime_python(runtime)
            python_path.parent.mkdir(parents=True)
            python_path.write_bytes(b"incomplete-runtime")
            args = bootstrap.make_parser().parse_args([
                "--runtime-dir", str(runtime), "--cpu",
            ])
            initial = {
                "ok": False,
                "modules": {"torch": {"ok": True}, "torchvision": {"ok": False}},
            }
            with mock.patch.object(
                bootstrap, "verify_environment", side_effect=[initial, {"ok": True}],
            ), mock.patch.object(
                bootstrap, "archive_incompatible_runtime", return_value=None,
            ), mock.patch.object(bootstrap, "run_command") as run:
                bootstrap.ensure_runtime(args)
            commands = [call.args[0] for call in run.call_args_list]
            torch_command = next(command for command in commands if "torchvision" in command)
            self.assertEqual(torch_command[-4:], [
                "torch", "torchvision", "--index-url", bootstrap.CPU_TORCH_INDEX,
            ])

    def test_incompatible_runtime_is_preserved(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "tests") as temporary:
            runtime = Path(temporary) / "runtime"
            python_path = bootstrap.runtime_python(runtime)
            python_path.parent.mkdir(parents=True)
            python_path.write_bytes(b"incomplete-runtime")
            with mock.patch.object(
                bootstrap, "inspect_runtime_python", return_value={"supported": False},
            ):
                backup = bootstrap.archive_incompatible_runtime(runtime)
            self.assertIsNotNone(backup)
            self.assertFalse((runtime / "venv").exists())
            backed_up_python = backup / python_path.relative_to(runtime / "venv")
            self.assertEqual(backed_up_python.read_bytes(), b"incomplete-runtime")

    def test_compatible_runtime_is_not_archived(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "tests") as temporary:
            runtime = Path(temporary) / "runtime"
            python_path = bootstrap.runtime_python(runtime)
            python_path.parent.mkdir(parents=True)
            python_path.write_bytes(b"working-runtime")
            with mock.patch.object(
                bootstrap, "inspect_runtime_python", return_value={"supported": True},
            ):
                backup = bootstrap.archive_incompatible_runtime(runtime)
            self.assertIsNone(backup)
            self.assertTrue(python_path.is_file())

    def test_missing_runtime_has_clear_result(self):
        result = bootstrap.verify_environment(ROOT / "tests" / "missing" / "python.exe")
        self.assertFalse(result["ok"])
        self.assertIn("missing", result["error"])

    @unittest.skipUnless(os.name == "nt", "Windows installer test")
    def test_bat_dry_run_without_repository_venv(self):
        if not shutil.which("py") and not shutil.which("python"):
            self.skipTest("No system Python launcher")
        with tempfile.TemporaryDirectory(dir=ROOT / "tests") as temporary:
            package = Path(temporary) / "package"
            (package / "installer").mkdir(parents=True)
            shutil.copy2(ROOT / "install.bat", package / "install.bat")
            shutil.copy2(ROOT / "requirements.txt", package / "requirements.txt")
            shutil.copy2(ROOT / "installer" / "bootstrap.py", package / "installer" / "bootstrap.py")
            runtime = package / "new-runtime"
            extension = package / "new-extension"
            result = subprocess.run([
                "cmd.exe", "/c", str(package / "install.bat"), "--dry-run",
                "--runtime-dir", str(runtime), "--extension-dir", str(extension),
            ], cwd=package, capture_output=True, text=True, encoding="utf-8", errors="replace")
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            self.assertIn("Dry run", result.stdout)
            self.assertFalse(runtime.exists())
            self.assertFalse(extension.exists())


if __name__ == "__main__":
    unittest.main()
