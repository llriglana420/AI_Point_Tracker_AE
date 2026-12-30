"""Offline smoke checks for the standalone Inno Setup installer sources."""

from __future__ import annotations

import os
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
        self.assertIn(r"DefaultDirName={userappdata}\Adobe\CEP\extensions\com.opentrack.panel", self.text)
        self.assertIn("UsePreviousAppDir=no", self.text)
        self.assertIn('{{5A86C8ED-C87A-4904-8D33-C64451964521}', self.text)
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

    def test_write_line_survives_concurrent_deny_write_reader(self) -> None:
        if os.name != "nt":
            self.skipTest("Win32 file sharing semantics test only runs on Windows")
        ps = shutil.which("powershell.exe") or shutil.which("powershell")
        if not ps:
            self.skipTest("PowerShell is not available on this machine")

        import ctypes
        import tempfile
        import threading
        import time
        from ctypes import wintypes

        # Extract real Write-Line and Write-LogBytes from install-engine.ps1 via PowerShell AST.
        extract_cmd = (
            f"$ast = [System.Management.Automation.Language.Parser]::ParseFile('{PS_ENGINE}', [ref]$null, [ref]$null); "
            "$funcs = $ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] "
            " -and ($n.Name -eq 'Write-Line' -or $n.Name -eq 'Write-LogBytes') }, $true); "
            "($funcs | ForEach-Object { $_.Extent.Text }) -join \"`r`n\""
        )
        extracted = subprocess.run(
            [ps, "-NoProfile", "-Command", extract_cmd],
            capture_output=True, text=True, timeout=30, check=False,
        )
        self.assertEqual(extracted.returncode, 0, extracted.stderr)
        self.assertIn("function Write-Line", extracted.stdout)

        kernel32 = ctypes.windll.kernel32
        kernel32.CreateFileW.argtypes = [
            wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD,
            wintypes.LPVOID, wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE,
        ]
        kernel32.CreateFileW.restype = wintypes.HANDLE
        kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
        invalid_handle = wintypes.HANDLE(-1).value

        with tempfile.TemporaryDirectory() as tmp_dir:
            log_path = Path(tmp_dir) / "opentrack-engine-setup.log"
            log_path.write_bytes(b"")
            stop = threading.Event()

            def hammer_reader() -> None:
                # Mimics Inno Setup LoadStringFromFile polling bursts: read handle denying
                # concurrent writes, released between polls (2 ms lock / 15 ms gap).
                while not stop.is_set():
                    handle = kernel32.CreateFileW(
                        str(log_path), 0x80000000, 0x00000001,  # GENERIC_READ, FILE_SHARE_READ (deny write)
                        None, 3, 0x80, None,  # OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL
                    )
                    if handle != invalid_handle:
                        time.sleep(0.002)
                        kernel32.CloseHandle(handle)
                    stop.wait(0.015)

            script = (
                "$LogPath = '" + str(log_path).replace("'", "''") + "'\r\n"
                "$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)\r\n"
                + extracted.stdout
                + "\r\nWrite-LogBytes ($Utf8NoBom.GetPreamble()) -Truncate\r\n"
                + "for ($i = 0; $i -lt 400; $i++) { Write-Line (\"line-\" + $i + \" payload text\") }\r\n"
                + "exit 0\r\n"
            )
            runner_path = Path(tmp_dir) / "race-test.ps1"
            runner_path.write_text(script, encoding="utf-8")

            thread = threading.Thread(target=hammer_reader, daemon=True)
            thread.start()
            try:
                result = subprocess.run(
                    [ps, "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(runner_path)],
                    capture_output=True, text=True, timeout=60, check=False,
                )
            finally:
                stop.set()
                thread.join(timeout=5)

            self.assertEqual(result.returncode, 0, f"PowerShell failed under reader lock: {result.stderr}")
            content = log_path.read_text(encoding="utf-8")
            missing = [f"line-{i} payload text" for i in range(400) if f"line-{i} payload text" not in content]
            self.assertEqual(missing, [], f"Lost log lines under concurrent reader lock: {missing[:5]}")


if __name__ == "__main__":
    unittest.main()
