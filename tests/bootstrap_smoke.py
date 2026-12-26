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
            for legal in (
                "LICENSE",
                "THIRD_PARTY_NOTICES.md",
                "licenses/LICENSE-Apache-2.0.txt",
                "licenses/LICENSE-MIT.txt",
                "licenses/LICENSE-BSD-2-Clause.txt",
                "licenses/LICENSE-BSD-3-Clause.txt",
            ):
                self.assertEqual((destination / legal).read_bytes(), (ROOT / legal).read_bytes())

    def test_legal_files_synced_between_root_and_cep(self):
        for legal in (
            "LICENSE",
            "THIRD_PARTY_NOTICES.md",
            "licenses/LICENSE-Apache-2.0.txt",
            "licenses/LICENSE-MIT.txt",
            "licenses/LICENSE-BSD-2-Clause.txt",
            "licenses/LICENSE-BSD-3-Clause.txt",
        ):
            self.assertEqual((ROOT / legal).read_bytes(), (ROOT / "cep" / legal).read_bytes())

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
            torch_command = next(command for command in commands if "torchvision==0.26.0+cpu" in command)
            self.assertEqual(torch_command[-4:], [
                "torch==2.11.0+cpu", "torchvision==0.26.0+cpu",
                "--index-url", bootstrap.CPU_TORCH_INDEX,
            ])

    def test_complete_cpu_runtime_is_repaired_for_nvidia(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "tests") as temporary:
            runtime = Path(temporary) / "runtime"
            python_path = bootstrap.runtime_python(runtime)
            python_path.parent.mkdir(parents=True)
            python_path.write_bytes(b"complete-cpu-runtime")
            args = bootstrap.make_parser().parse_args(["--runtime-dir", str(runtime)])
            initial = {
                "ok": True, "torchVersion": "2.16.0+cpu", "cudaRuntime": None,
                "modules": {"torch": {"ok": True}, "torchvision": {"ok": True}},
            }
            upgraded = {"ok": True, "cudaRuntime": "12.8", "cudaAvailable": True}
            with mock.patch.object(
                bootstrap, "verify_environment", side_effect=[initial, upgraded],
            ), mock.patch.object(
                bootstrap, "archive_incompatible_runtime", return_value=None,
            ), mock.patch.object(
                bootstrap, "nvidia_available", return_value=True,
            ), mock.patch.object(bootstrap, "run_command") as run:
                _, result = bootstrap.ensure_runtime(args)
            self.assertIs(result["cudaAvailable"], True)
            commands = [call.args[0] for call in run.call_args_list]
            torch_command = next(command for command in commands if "torchvision==0.26.0+cu128" in command)
            self.assertEqual(torch_command[-4:], [
                "torch==2.11.0+cu128", "torchvision==0.26.0+cu128",
                "--index-url", bootstrap.CUDA_TORCH_INDEX,
            ])

    def test_forced_cuda_ignores_failed_nvidia_detection(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "tests") as temporary:
            runtime = Path(temporary) / "runtime"
            python_path = bootstrap.runtime_python(runtime)
            python_path.parent.mkdir(parents=True)
            python_path.write_bytes(b"complete-cpu-runtime")
            args = bootstrap.make_parser().parse_args([
                "--runtime-dir", str(runtime), "--cuda",
            ])
            initial = {
                "ok": True, "torchVersion": "2.16.0+cpu", "cudaRuntime": None,
                "modules": {"torch": {"ok": True}, "torchvision": {"ok": True}},
            }
            upgraded = {"ok": True, "cudaRuntime": "12.8", "cudaAvailable": True}
            with mock.patch.object(
                bootstrap, "verify_environment", side_effect=[initial, upgraded],
            ), mock.patch.object(
                bootstrap, "archive_incompatible_runtime", return_value=None,
            ), mock.patch.object(
                bootstrap, "nvidia_available", side_effect=AssertionError("must not be called"),
            ), mock.patch.object(bootstrap, "run_command") as run:
                bootstrap.ensure_runtime(args)
            commands = [call.args[0] for call in run.call_args_list]
            self.assertTrue(any(bootstrap.CUDA_TORCH_INDEX in command for command in commands))

    def test_complete_cpu_runtime_is_preserved_without_nvidia(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "tests") as temporary:
            runtime = Path(temporary) / "runtime"
            python_path = bootstrap.runtime_python(runtime)
            python_path.parent.mkdir(parents=True)
            python_path.write_bytes(b"complete-cpu-runtime")
            args = bootstrap.make_parser().parse_args(["--runtime-dir", str(runtime)])
            initial = {"ok": True, "cudaRuntime": None}
            with mock.patch.object(
                bootstrap, "verify_environment", return_value=initial,
            ), mock.patch.object(
                bootstrap, "archive_incompatible_runtime", return_value=None,
            ), mock.patch.object(
                bootstrap, "nvidia_available", return_value=False,
            ), mock.patch.object(bootstrap, "run_command") as run:
                bootstrap.ensure_runtime(args)
            run.assert_not_called()

    def test_failed_cuda_initialization_has_clear_error(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "tests") as temporary:
            runtime = Path(temporary) / "runtime"
            python_path = bootstrap.runtime_python(runtime)
            python_path.parent.mkdir(parents=True)
            python_path.write_bytes(b"complete-cpu-runtime")
            args = bootstrap.make_parser().parse_args([
                "--runtime-dir", str(runtime), "--cuda",
            ])
            initial = {
                "ok": True, "cudaRuntime": None,
                "modules": {"torch": {"ok": True}, "torchvision": {"ok": True}},
            }
            unavailable = {"ok": True, "cudaRuntime": "12.8", "cudaAvailable": False}
            with mock.patch.object(
                bootstrap, "verify_environment", side_effect=[initial, unavailable],
            ), mock.patch.object(
                bootstrap, "archive_incompatible_runtime", return_value=None,
            ), mock.patch.object(bootstrap, "run_command"):
                with self.assertRaisesRegex(bootstrap.InstallError, "NVIDIA driver"):
                    bootstrap.ensure_runtime(args)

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

    def test_private_python_bootstrap_is_pinned_and_isolated(self):
        script = (ROOT / "installer" / "install-python.ps1").read_text(encoding="utf-8")
        self.assertIn("https://github.com/astral-sh/python-build-standalone/", script)
        self.assertIn("355EE61B8207B91574491B1C6DC9B0EBB4408FC56BFAFE498F3EF439314B52DC", script)
        self.assertIn("Get-FileHash", script)
        self.assertIn("tar.exe", script)
        self.assertNotIn("InstallAllUsers", script)
        self.assertNotIn("PrependPath=1", script)
        installer = (ROOT / "install.bat").read_text(encoding="utf-8")
        self.assertIn("installer\\install-python.ps1", installer)
        self.assertIn("pause", installer)
        cuda_installer = (ROOT / "install-cuda.bat").read_text(encoding="utf-8")
        self.assertIn("install.bat\" --cuda", cuda_installer)

    def test_failed_installation_writes_log(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "tests") as temporary:
            runtime = Path(temporary) / "runtime"
            result = subprocess.run([
                str(ROOT / "venv" / "Scripts" / "python.exe"),
                str(ROOT / "installer" / "bootstrap.py"),
                "--verify-only", "--runtime-dir", str(runtime),
            ], capture_output=True, text=True, encoding="utf-8", errors="replace")
            self.assertNotEqual(result.returncode, 0)
            log = (runtime / "install.log").read_text(encoding="utf-8")
            self.assertIn("Runtime verification failed", log)
            self.assertIn("Python executable is missing", log)

    @unittest.skipUnless(os.name == "nt", "PowerShell syntax test")
    def test_private_python_bootstrap_syntax(self):
        command = (
            "$tokens=$null; $errors=$null; "
            "[System.Management.Automation.Language.Parser]::ParseFile("
            "$env:AI_TRACK_PS1,[ref]$tokens,[ref]$errors) | Out-Null; "
            "if ($errors.Count) { $errors | ForEach-Object { $_.Message }; exit 1 }"
        )
        environment = dict(os.environ, AI_TRACK_PS1=str(ROOT / "installer" / "install-python.ps1"))
        result = subprocess.run([
            "powershell.exe", "-NoProfile", "-Command", command,
        ], capture_output=True, text=True, encoding="utf-8", errors="replace", env=environment)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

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
            shutil.copy2(ROOT / "installer" / "install-python.ps1", package / "installer" / "install-python.ps1")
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
