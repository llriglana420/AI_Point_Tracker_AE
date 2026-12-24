import importlib.util
import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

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
