"""Offline smoke checks for the standalone Inno Setup installer sources."""

from __future__ import annotations

import re
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ISS = ROOT / "installer" / "OpenTrack.iss"
PS_ENGINE = ROOT / "installer" / "install-engine.ps1"
PS_PYTHON = ROOT / "installer" / "install-python.ps1"
BUILD_SCRIPT = ROOT / "installer" / "build-exe.py"
ICO = ROOT / "installer" / "assets" / "opentrack.ico"


class InstallerExeSmokeTests(unittest.TestCase):
    def setUp(self) -> None:
        self.text = ISS.read_text(encoding="utf-8")

    def test_required_files_exist(self) -> None:
        for path in (ISS, PS_ENGINE, PS_PYTHON, BUILD_SCRIPT, ICO, ROOT / "requirements.txt"):
            self.assertTrue(path.is_file(), f"Missing installer file: {path}")
        self.assertTrue((ROOT / "cep" / "CSXS" / "manifest.xml").is_file())

    def test_per_user_install_and_stable_appid(self) -> None:
        self.assertIn("PrivilegesRequired=lowest", self.text)
        self.assertRegex(self.text, r"#define AppIdGuid \"\{\{[0-9A-Fa-f-]{36}\}\"")
        self.assertIn(r"DefaultDirName={userappdata}\Adobe\CEP\extensions\com.aipointtracker.panel", self.text)
        self.assertNotIn("UseSetupLdr=x64", self.text, "Experimental SetupLdr=x64 must stay disabled")
        for ver in range(9, 15):
            self.assertIn(f'Subkey: "Software\\Adobe\\CSXS.{ver}"', self.text)

    def test_gpu_page_uses_exclusive_radio_buttons(self) -> None:
        self.assertRegex(self.text, r"CreateInputOptionPage\([\s\S]*?True,\s*False\);")
        self.assertIn("{param:ENGINE|yes}", self.text)
        self.assertIn("{param:GPU|auto}", self.text)
        self.assertIn("{param:RUNTIMEDIR|}", self.text)

    def test_all_custom_message_keys_are_translated(self) -> None:
        used_keys = set(re.findall(r"CustomMessage\('([^']+)'\)", self.text))
        self.assertGreater(len(used_keys), 10)
        message_lines = {}
        in_custom = False
        for line in self.text.splitlines():
            if line.strip() == "[CustomMessages]":
                in_custom = True
                continue
            if in_custom and line.startswith("["):
                break
            if in_custom and "=" in line and not line.startswith(";"):
                key, value = line.split("=", 1)
                message_lines[key] = value
        for key in used_keys:
            self.assertIn(key, message_lines, f"Missing English CustomMessage: {key}")
            self.assertIn(f"russian.{key}", message_lines, f"Missing Russian translation: {key}")
            self.assertNotIn("{app}", message_lines[key], f"Unexpanded {{app}} inside message {key}")

    def test_files_section_sources_resolve(self) -> None:
        for line in self.text.splitlines():
            if not line.startswith("Source:"):
                continue
            match = re.search(r'Source:\s*"([^"]+)"', line)
            self.assertIsNotNone(match)
            rel = match.group(1).replace("\\", "/")
            if "*" in rel:
                base = rel.split("*", 1)[0].rstrip("/")
                folder = (ISS.parent / base).resolve()
                self.assertTrue(folder.is_dir(), f"Missing source directory: {folder}")
            else:
                target = (ISS.parent / rel).resolve()
                self.assertTrue(target.is_file(), f"Missing source file: {target}")

    def test_powershell_scripts_parse_cleanly(self) -> None:
        ps = shutil.which("powershell.exe") or shutil.which("powershell")
        if not ps:
            self.skipTest("PowerShell is not available on this machine")
        for script in (PS_ENGINE, PS_PYTHON):
            cmd = (
                "$tokens = $null; $errors = $null; "
                f"[System.Management.Automation.Language.Parser]::ParseFile('{script}', [ref]$tokens, [ref]$errors) | Out-Null; "
                "if ($errors.Count -gt 0) { $errors | ForEach-Object { Write-Error $_.Message }; exit 1 }"
            )
            result = subprocess.run(
                [ps, "-NoProfile", "-Command", cmd],
                capture_output=True, text=True, timeout=60, check=False,
            )
            self.assertEqual(result.returncode, 0, f"PowerShell parse failed for {script.name}: {result.stderr}")


if __name__ == "__main__":
    unittest.main()
