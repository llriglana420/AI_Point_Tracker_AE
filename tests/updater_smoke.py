import importlib.util
import io
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("updater", ROOT / "cep" / "backend" / "updater.py")
updater = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(updater)


def manifest(version):
    return f'''<?xml version="1.0" encoding="UTF-8"?>
<ExtensionManifest ExtensionBundleId="com.aipointtracker.panel"
                   ExtensionBundleVersion="{version}" />
'''


def package_bytes(version="1.0.1", footer=None):
    content = io.BytesIO()
    with zipfile.ZipFile(content, "w", zipfile.ZIP_DEFLATED) as archive:
        prefix = "AI_Point_Tracker_AE-1.0.1/cep/"
        archive.writestr(prefix + "index.html", footer or f"<footer>v{version}</footer>")
        archive.writestr(prefix + "CSXS/manifest.xml", manifest(version))
        archive.writestr(prefix + "backend/updater.py", "# new updater\n")
        archive.writestr(prefix + "js/panel.js", f'var CURRENT_VERSION = "{version}";\n')
        archive.writestr("README.md", "Files outside cep must not be installed")
    return content.getvalue()


class UpdaterSmokeTest(unittest.TestCase):
    def test_versions_and_repository_urls(self):
        self.assertEqual(updater.parse_version("v1.0.1"), (1, 0, 1))
        self.assertGreater(updater.parse_version("1.10.0"), updater.parse_version("1.9.9"))
        updater.validate_archive_url(
            "https://api.github.com/repos/test/repo/zipball/v1.0.1",
            "test/repo",
        )
        with self.assertRaises(updater.UpdateError):
            updater.validate_archive_url("https://example.com/update.zip", "test/repo")

    def test_check_selects_latest_semantic_tag(self):
        response = json.dumps([
            {"name": "v1.0.0", "zipball_url": "https://api.github.com/repos/test/repo/zipball/v1.0.0"},
            {"name": "v1.0.1", "zipball_url": "https://api.github.com/repos/test/repo/zipball/v1.0.1"},
            {"name": "draft", "zipball_url": "https://api.github.com/repos/test/repo/zipball/draft"},
        ]).encode("utf-8")
        with mock.patch.object(updater, "request_bytes", return_value=response):
            available = updater.check_update("test/repo", "1.0.0")
            latest = updater.check_update("test/repo", "1.0.1")
        self.assertTrue(available["update_available"])
        self.assertEqual(available["version"], "1.0.1")
        self.assertFalse(latest["update_available"])

    def test_install_replaces_only_cep_and_preserves_custom_files(self):
        tempfile.tempdir = str(ROOT / "tests")
        with tempfile.TemporaryDirectory(dir=ROOT / "tests") as temporary:
            target = Path(temporary) / "extension"
            (target / "CSXS").mkdir(parents=True)
            (target / "backend" / "weights").mkdir(parents=True)
            (target / "index.html").write_text("v1.0.0", encoding="utf-8")
            (target / "CSXS" / "manifest.xml").write_text(manifest("1.0.0"), encoding="utf-8")
            (target / "backend" / "updater.py").write_text("old", encoding="utf-8")
            (target / "backend" / "weights" / "user.ckpt").write_text("keep", encoding="utf-8")
            (target / "venv").mkdir()
            (target / "venv" / "marker.txt").write_text("keep", encoding="utf-8")

            with mock.patch.object(updater, "request_bytes", return_value=package_bytes()):
                result = updater.install_update(
                    "test/repo",
                    "1.0.0",
                    target,
                    "https://api.github.com/repos/test/repo/zipball/v1.0.1",
                    "1.0.1",
                )
            self.assertTrue(result["installed"])
            self.assertEqual((target / "index.html").read_text(encoding="utf-8"), "<footer>v1.0.1</footer>")
            self.assertEqual((target / "backend" / "updater.py").read_text(encoding="utf-8"), "# new updater\n")
            self.assertEqual((target / "backend" / "weights" / "user.ckpt").read_text(encoding="utf-8"), "keep")
            self.assertEqual((target / "venv" / "marker.txt").read_text(encoding="utf-8"), "keep")
            self.assertFalse((target / "README.md").exists())

    def test_invalid_package_does_not_replace_files(self):
        tempfile.tempdir = str(ROOT / "tests")
        with tempfile.TemporaryDirectory(dir=ROOT / "tests") as temporary:
            target = Path(temporary) / "extension"
            (target / "CSXS").mkdir(parents=True)
            (target / "index.html").write_text("original", encoding="utf-8")
            (target / "CSXS" / "manifest.xml").write_text(manifest("1.0.0"), encoding="utf-8")
            with mock.patch.object(
                updater,
                "request_bytes",
                return_value=package_bytes(version="1.0.2"),
            ):
                with self.assertRaises(updater.UpdateError) as error:
                    updater.install_update(
                        "test/repo",
                        "1.0.0",
                        target,
                        "https://api.github.com/repos/test/repo/zipball/v1.0.1",
                        "1.0.1",
                    )
            self.assertEqual(error.exception.code, "invalid_package")
            self.assertEqual((target / "index.html").read_text(encoding="utf-8"), "original")

    def test_unsafe_archive_path_is_rejected(self):
        content = io.BytesIO()
        with zipfile.ZipFile(content, "w") as archive:
            archive.writestr("../outside.txt", "unsafe")
            archive.writestr("repo/cep/CSXS/manifest.xml", manifest("1.0.1"))
        with zipfile.ZipFile(io.BytesIO(content.getvalue())) as archive:
            with self.assertRaises(updater.UpdateError) as error:
                updater.package_members(archive)
        self.assertEqual(error.exception.code, "invalid_package")


if __name__ == "__main__":
    unittest.main()
