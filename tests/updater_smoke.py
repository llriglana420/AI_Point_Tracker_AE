import importlib.util
import io
import urllib.error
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
<ExtensionManifest ExtensionBundleId="com.opentrack.panel"
                   ExtensionBundleVersion="{version}" />
'''


def package_bytes(version="1.0.1", footer=None, include_ui=True):
    content = io.BytesIO()
    with zipfile.ZipFile(content, "w", zipfile.ZIP_DEFLATED) as archive:
        prefix = "AI_Point_Tracker_AE-release/cep/"
        archive.writestr(prefix + "index.html", footer or f"<footer>v{version}</footer>")
        archive.writestr(prefix + "CSXS/manifest.xml", manifest(version))
        archive.writestr(prefix + "backend/updater.py", "# new updater\n")
        archive.writestr(prefix + "js/panel.js", f'var CURRENT_VERSION = "{version}";\n')
        if include_ui:
            archive.writestr(prefix + "js/ui.js", "// React + Motion presentation bundle\n")
        archive.writestr(prefix + "js/multi-track.js", "// multi-track model\n")
        archive.writestr(prefix + "LICENSE", "MIT license text\n")
        archive.writestr(prefix + "THIRD_PARTY_NOTICES.md", "Third-party notices\n")
        archive.writestr(prefix + "licenses/LICENSE-Apache-2.0.txt", "Apache 2.0 text\n")
        archive.writestr("README.md", "Files outside cep must not be installed")
    return content.getvalue()


def release(version, prerelease=False, draft=False):
    return {
        "tag_name": f"v{version}",
        "prerelease": prerelease,
        "draft": draft,
        "zipball_url": f"https://api.github.com/repos/test/repo/zipball/v{version}",
    }


def releases_bytes(releases):
    return json.dumps(releases).encode("utf-8")


def make_target(root, version="1.0.0"):
    target = Path(root) / "extension"
    (target / "CSXS").mkdir(parents=True)
    (target / "backend" / "weights").mkdir(parents=True)
    (target / "index.html").write_text(f"v{version}", encoding="utf-8")
    (target / "CSXS" / "manifest.xml").write_text(manifest(version), encoding="utf-8")
    (target / "backend" / "updater.py").write_text("old", encoding="utf-8")
    (target / "backend" / "weights" / "user.ckpt").write_text("keep", encoding="utf-8")
    (target / "venv").mkdir()
    (target / "venv" / "marker.txt").write_text("keep", encoding="utf-8")
    return target


class UpdaterSmokeTest(unittest.TestCase):
    def setUp(self):
        tempfile.tempdir = str(ROOT / "tests")

    def tearDown(self):
        tempfile.tempdir = None

    def test_request_bytes_retries_transient_network_failures(self):
        class FakeResponse:
            headers = {}
            def __enter__(self):
                return self
            def __exit__(self, *args):
                return False
            def read(self, limit):
                return b'[{"tag_name":"v1.0.1"}]'

        with mock.patch.object(updater.urllib.request, "urlopen",
                               side_effect=[urllib.error.URLError("timed out"), FakeResponse()]) as opener, \
             mock.patch.object(updater.time, "sleep") as sleeper:
            data = updater.request_bytes("https://api.github.com/repos/test/repo/releases")
        self.assertEqual(data, b'[{"tag_name":"v1.0.1"}]')
        self.assertEqual(opener.call_count, 2)
        self.assertEqual(sleeper.call_count, 1)

        with mock.patch.object(updater.urllib.request, "urlopen",
                               side_effect=urllib.error.HTTPError("u", 404, "Not Found", {}, None)), \
             mock.patch.object(updater.time, "sleep") as sleeper:
            with self.assertRaises(updater.UpdateError) as caught:
                updater.request_bytes("https://api.github.com/repos/test/repo/releases")
        self.assertEqual(caught.exception.code, "network")
        sleeper.assert_not_called()

    def test_versions_and_repository_urls(self):
        self.assertEqual(updater.parse_version("v1.0.1"), (1, 0, 1, 1000))
        self.assertEqual(updater.normalize_version("v01.02.003b"), "1.2.3b")
        self.assertGreater(updater.parse_version("1.10.0"), updater.parse_version("1.9.9"))
        self.assertGreater(updater.parse_version("1.0.8"), updater.parse_version("1.0.8a"))
        self.assertGreater(updater.parse_version("1.0.8b"), updater.parse_version("1.0.8a"))
        for invalid in ("1.0", "1.0.8-beta", "1.0.8A", "1.0.8aa"):
            with self.assertRaises(updater.UpdateError):
                updater.parse_version(invalid)
        updater.validate_archive_url(
            "https://api.github.com/repos/test/repo/zipball/v1.0.1",
            "test/repo",
        )
        with self.assertRaises(updater.UpdateError):
            updater.validate_archive_url("https://example.com/update.zip", "test/repo")

    def test_main_uses_stable_releases_and_stable_rollbacks_only(self):
        response = releases_bytes([
            release("1.1.2a", True),
            release("1.1.1a", True),
            release("1.1.1"),
            release("1.1.0"),
            release("1.0.9"),
            release("1.2.0", False, True),
        ])
        with mock.patch.object(updater, "request_bytes", return_value=response):
            result = updater.check_update("test/repo", "1.1.1", "main")
        self.assertFalse(result["update_available"])
        self.assertEqual(result["latest_version"], "1.1.1")
        self.assertEqual([item["version"] for item in result["rollbacks"]], ["1.1.0", "1.0.9"])
        self.assertTrue(all(not item["prerelease"] for item in result["rollbacks"]))

    def test_main_can_return_from_beta_to_newer_stable(self):
        response = releases_bytes([release("1.1.1"), release("1.1.0")])
        with mock.patch.object(updater, "request_bytes", return_value=response):
            result = updater.check_update("test/repo", "1.1.1a", "main")
        self.assertTrue(result["update_available"])
        self.assertEqual(result["version"], "1.1.1")

    def test_beta_orders_letters_and_includes_stable_upgrades(self):
        response = releases_bytes([
            release("1.0.8"),
            release("1.0.8b", True),
            release("1.0.8a", True),
            release("1.0.7"),
        ])
        with mock.patch.object(updater, "request_bytes", return_value=response):
            beta = updater.check_update("test/repo", "1.0.8a", "beta")
            stable = updater.check_update("test/repo", "1.0.8b", "beta")
        self.assertEqual(beta["version"], "1.0.8")
        self.assertTrue(beta["update_available"])
        self.assertEqual([item["version"] for item in beta["rollbacks"]], ["1.0.7"])
        self.assertTrue(stable["update_available"])
        self.assertEqual(stable["version"], "1.0.8")
        self.assertEqual([item["version"] for item in stable["rollbacks"]], ["1.0.8a", "1.0.7"])

    def test_mismatched_release_flags_and_drafts_are_ignored(self):
        response = releases_bytes([
            release("1.0.9", True),
            release("1.0.8a", False),
            release("1.0.8", False, True),
            release("1.0.7"),
        ])
        with mock.patch.object(updater, "request_bytes", return_value=response) as request:
            result = updater.check_update("test/repo", "1.0.6", "main")
        self.assertEqual(result["version"], "1.0.7")
        self.assertIn("/releases?per_page=100", request.call_args.args[0])

    def test_install_replaces_only_cep_and_preserves_custom_files(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "tests") as temporary:
            target = make_target(temporary)
            with mock.patch.object(updater, "request_bytes", return_value=package_bytes()):
                result = updater.install_update(
                    "test/repo", "1.0.0", target,
                    "https://api.github.com/repos/test/repo/zipball/v1.0.1", "1.0.1",
                )
            self.assertTrue(result["installed"])
            self.assertFalse(result["rollback"])
            self.assertEqual((target / "index.html").read_text(encoding="utf-8"), "<footer>v1.0.1</footer>")
            self.assertEqual((target / "backend" / "updater.py").read_text(encoding="utf-8"), "# new updater\n")
            self.assertEqual((target / "backend" / "weights" / "user.ckpt").read_text(encoding="utf-8"), "keep")
            self.assertEqual((target / "venv" / "marker.txt").read_text(encoding="utf-8"), "keep")
            self.assertFalse((target / "README.md").exists())
            self.assertEqual((target / "LICENSE").read_text(encoding="utf-8"), "MIT license text\n")
            self.assertEqual((target / "THIRD_PARTY_NOTICES.md").read_text(encoding="utf-8"), "Third-party notices\n")
            self.assertEqual((target / "licenses" / "LICENSE-Apache-2.0.txt").read_text(encoding="utf-8"), "Apache 2.0 text\n")

    def test_main_rollback_installs_older_numbered_release(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "tests") as temporary:
            target = make_target(temporary, "1.1.1")
            with mock.patch.object(updater, "request_bytes", return_value=package_bytes("1.1.0")):
                result = updater.rollback_update(
                    "test/repo", "1.1.1", target,
                    "https://api.github.com/repos/test/repo/zipball/v1.1.0", "1.1.0", "main",
                )
            self.assertTrue(result["rollback"])
            self.assertEqual(result["version"], "1.1.0")
            self.assertEqual((target / "index.html").read_text(encoding="utf-8"), "<footer>v1.1.0</footer>")
            self.assertEqual((target / "backend" / "weights" / "user.ckpt").read_text(encoding="utf-8"), "keep")

    def test_main_rejects_beta_and_rollback_rejects_newer_release(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "tests") as temporary:
            target = make_target(temporary, "1.1.1")
            with mock.patch.object(updater, "request_bytes") as request:
                with self.assertRaises(updater.UpdateError):
                    updater.install_update(
                        "test/repo", "1.1.0", target,
                        "https://api.github.com/repos/test/repo/zipball/v1.1.1a", "1.1.1a", "main",
                    )
                with self.assertRaises(updater.UpdateError):
                    updater.rollback_update(
                        "test/repo", "1.1.1", target,
                        "https://api.github.com/repos/test/repo/zipball/v1.1.1", "1.1.1", "main",
                    )
            request.assert_not_called()
            self.assertEqual((target / "index.html").read_text(encoding="utf-8"), "v1.1.1")

    def test_invalid_package_does_not_replace_files(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "tests") as temporary:
            target = make_target(temporary)
            with mock.patch.object(updater, "request_bytes", return_value=package_bytes(version="1.0.2")):
                with self.assertRaises(updater.UpdateError) as error:
                    updater.install_update(
                        "test/repo", "1.0.0", target,
                        "https://api.github.com/repos/test/repo/zipball/v1.0.1", "1.0.1",
                    )
            self.assertEqual(error.exception.code, "invalid_package")
            self.assertEqual((target / "index.html").read_text(encoding="utf-8"), "v1.0.0")

    def test_missing_react_bundle_is_rejected(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "tests") as temporary:
            target = make_target(temporary)
            html = '<script src="js/ui.js"></script>'
            with mock.patch.object(updater, "request_bytes", return_value=package_bytes(include_ui=False, footer=html)):
                with self.assertRaises(updater.UpdateError) as error:
                    updater.install_update(
                        "test/repo", "1.0.0", target,
                        "https://api.github.com/repos/test/repo/zipball/v1.0.1", "1.0.1",
                    )
            self.assertEqual(error.exception.code, "invalid_package")
            self.assertEqual((target / "index.html").read_text(encoding="utf-8"), "v1.0.0")

    def test_rollback_accepts_legacy_static_interface(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "tests") as temporary:
            target = make_target(temporary, "1.0.8a")
            with mock.patch.object(
                updater, "request_bytes",
                return_value=package_bytes("1.0.7", footer="<footer>v1.0.7</footer>", include_ui=False),
            ):
                result = updater.rollback_update(
                    "test/repo", "1.0.8a", target,
                    "https://api.github.com/repos/test/repo/zipball/v1.0.7", "1.0.7", "beta",
                )
            self.assertTrue(result["rollback"])
            self.assertEqual(result["version"], "1.0.7")
            self.assertEqual((target / "index.html").read_text(encoding="utf-8"), "<footer>v1.0.7</footer>")

    def test_failed_write_restores_original_files(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "tests") as temporary:
            target = make_target(temporary)
            original_replace = updater.os.replace
            calls = []
            def flaky_replace(source, destination):
                calls.append((source, destination))
                if len(calls) == 2:
                    raise OSError("simulated write failure")
                return original_replace(source, destination)
            with mock.patch.object(updater, "request_bytes", return_value=package_bytes()), \
                 mock.patch.object(updater.os, "replace", side_effect=flaky_replace):
                with self.assertRaises(updater.UpdateError) as error:
                    updater.install_update(
                        "test/repo", "1.0.0", target,
                        "https://api.github.com/repos/test/repo/zipball/v1.0.1", "1.0.1",
                    )
            self.assertEqual(error.exception.code, "install_failed")
            self.assertEqual((target / "index.html").read_text(encoding="utf-8"), "v1.0.0")
            self.assertEqual((target / "CSXS" / "manifest.xml").read_text(encoding="utf-8"), manifest("1.0.0"))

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
