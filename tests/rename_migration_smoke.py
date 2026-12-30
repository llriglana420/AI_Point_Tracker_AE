"""Offline smoke test for the 1.0.16 clean-name OpenTrack migration and safety guards."""

from __future__ import annotations

import importlib.util
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def load_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


bootstrap = load_module("bootstrap_rename", ROOT / "installer" / "bootstrap.py")
updater = load_module("updater_rename", ROOT / "cep" / "backend" / "updater.py")


class RenameMigrationSmokeTest(unittest.TestCase):
    def test_clean_identifiers(self) -> None:
        manifest = (ROOT / "cep" / "CSXS" / "manifest.xml").read_text(encoding="utf-8")
        self.assertIn('ExtensionBundleId="com.opentrack.panel"', manifest)
        self.assertNotIn('Id="com.aipointtracker', manifest)
        self.assertEqual(bootstrap.EXTENSION_ID, "com.opentrack.panel")
        self.assertEqual(bootstrap.APP_DIR_NAME, "OpenTrack")
        self.assertEqual(updater.EXTENSION_ID, "com.opentrack.panel")
        self.assertIn('APP_ROOT=%LOCALAPPDATA%\\OpenTrack', (ROOT / "install.bat").read_text(encoding="utf-8"))
        self.assertIn("com.opentrack.panel", (ROOT / "installer" / "install-engine.ps1").read_text(encoding="utf-8"))
        self.assertIn('"OpenTrack", "venv", "Scripts", "python.exe"', (ROOT / "cep" / "js" / "panel.js").read_text(encoding="utf-8"))

    def test_archive_legacy_panel_moves_only_our_legacy_folder(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            ext_root = base / "extensions"
            new_ext = ext_root / "com.opentrack.panel"
            legacy_ext = ext_root / "com.aipointtracker.panel"
            (legacy_ext / "CSXS").mkdir(parents=True)
            (legacy_ext / "CSXS" / "manifest.xml").write_text(
                '<ExtensionManifest ExtensionBundleId="com.aipointtracker.panel" ExtensionBundleVersion="1.0.15b"/>',
                encoding="utf-8",
            )
            other_ext = ext_root / "com.other.panel"
            (other_ext / "CSXS").mkdir(parents=True)
            (other_ext / "CSXS" / "manifest.xml").write_text(
                '<ExtensionManifest ExtensionBundleId="com.other.panel"/>', encoding="utf-8"
            )
            fake_extensions_root = ext_root / "com.aipointtracker.panel"
            # decoy folder with wrong manifest inside another directory name:
            wrong_named = ext_root / "com.opentrack.fake"
            (wrong_named / "CSXS").mkdir(parents=True)
            (wrong_named / "CSXS" / "manifest.xml").write_text(
                '<ExtensionManifest ExtensionBundleId="com.other.panel"/>', encoding="utf-8"
            )

            bootstrap.install_panel(new_ext, enable_debug=False)
            backup_base = base / "runtime" / "legacy-panel-backup"
            moved = bootstrap.archive_legacy_panel(new_ext, backup_base)

            self.assertIsNotNone(moved, "Legacy panel folder was not archived")
            self.assertFalse(legacy_ext.exists(), "Legacy folder still inside extensions (would duplicate menu)")
            self.assertTrue((Path(moved) / "CSXS" / "manifest.xml").is_file(), "Backup lost files")
            self.assertTrue(other_ext.is_dir(), "Third-party extension folder was touched!")
            self.assertTrue(wrong_named.is_dir(), "Unrelated folder was touched!")
            self.assertTrue((new_ext / "CSXS" / "manifest.xml").is_file(), "New panel missing")
            # Running again when legacy folder is gone is a safe no-op
            self.assertIsNone(bootstrap.archive_legacy_panel(new_ext, backup_base))
            self.assertTrue(fake_extensions_root is not None)

    def test_inno_setup_migration_guards(self) -> None:
        iss = (ROOT / "installer" / "OpenTrack.iss").read_text(encoding="utf-8")
        self.assertIn("UsePreviousAppDir=no", iss)
        self.assertIn("MigrateLegacyPanel", iss)
        self.assertIn("Pos('ExtensionBundleId=\"com.aipointtracker.panel\"', Content)", iss)
        self.assertIn("RenameFile(OldDir, DestDir)", iss)
        self.assertIn(r"{localappdata}\OpenTrack\legacy-panel-backup", iss)
        self.assertIn('{{5A86C8ED-C87A-4904-8D33-C64451964521}', iss)
        self.assertNotIn(r"DefaultDirName={userappdata}\Adobe\CEP\extensions\com.aipointtracker.panel", iss)

    def test_validate_archive_url_allows_transition_only_for_owner(self) -> None:
        repo_new = "llriglana420/Open_tracker_AE"
        repo_old = "llriglana420/AI_Point_Tracker_AE"
        # Allowed: new repo URL and legacy repo zipball during transition
        updater.validate_archive_url("https://api.github.com/repos/llriglana420/Open_tracker_AE/zipball/v1.0.16", repo_new)
        updater.validate_archive_url("https://api.github.com/repos/llriglana420/AI_Point_Tracker_AE/zipball/v1.0.16", repo_new)
        updater.validate_archive_url("https://codeload.github.com/llriglana420/Open_tracker_AE/zip/refs/tags/v1.0.16", repo_new)
        updater.validate_archive_url("https://api.github.com/repos/llriglana420/AI_Point_Tracker_AE/zipball/v1.0.14", repo_old)
        # Rejected: untrusted host, other owner, plain http
        for bad in (
            "https://evil.com/repos/llriglana420/Open_tracker_AE/zipball/v1.0.16",
            "http://api.github.com/repos/llriglana420/Open_tracker_AE/zipball/v1.0.16",
            "https://api.github.com/repos/someone-else/Open_tracker_AE/zipball/v1.0.16",
        ):
            with self.assertRaises(Exception, msg=f"Should have rejected {bad}"):
                updater.validate_archive_url(bad, repo_new)
        # A legacy-repo caller must not get blanket permission for unrelated repos
        with self.assertRaises(Exception):
            updater.validate_archive_url("https://api.github.com/repos/llriglana420/Open_tracker_AE/zipball/v1.0.16", repo_old) or None


if __name__ == "__main__":
    unittest.main()
