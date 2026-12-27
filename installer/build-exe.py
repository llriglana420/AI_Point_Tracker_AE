#!/usr/bin/env python3
"""Build the standalone OpenTrack Windows installer (OpenTrack-Setup-vX.Y.Z.exe).

Usage:
    python installer/build-exe.py [--iscc PATH_TO_ISCC] [--output-dir release]

ISCC is located in this order: --iscc argument, ISCC environment variable,
PATH, working files/innosetup/ISCC.exe, standard Program Files locations.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ISS_PATH = ROOT / "installer" / "OpenTrack.iss"


def find_iscc(explicit: str | None) -> Path:
    candidates: list[Path] = []
    if explicit:
        candidates.append(Path(explicit))
    if os.environ.get("ISCC"):
        candidates.append(Path(os.environ["ISCC"]))
    on_path = shutil.which("ISCC") or shutil.which("iscc")
    if on_path:
        candidates.append(Path(on_path))
    candidates.append(ROOT / "working files" / "innosetup" / "ISCC.exe")
    for base_var in ("ProgramFiles(x86)", "ProgramFiles"):
        base = os.environ.get(base_var)
        if base:
            candidates.append(Path(base) / "Inno Setup 6" / "ISCC.exe")
    for candidate in candidates:
        if candidate.is_file():
            return candidate.resolve()
    raise SystemExit(
        "ISCC.exe (Inno Setup 6) not found. Pass --iscc or install Inno Setup 6 "
        "from https://jrsoftware.org/isdl.php (portable mode works too)."
    )


def read_version() -> str:
    manifest = (ROOT / "cep" / "CSXS" / "manifest.xml").read_text(encoding="utf-8")
    match = re.search(r'ExtensionBundleVersion="([^"]+)"', manifest)
    if not match:
        raise SystemExit("ExtensionBundleVersion not found in cep/CSXS/manifest.xml")
    return match.group(1)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--iscc", default=None)
    parser.add_argument("--output-dir", type=Path, default=ROOT / "release")
    args = parser.parse_args()

    version = read_version()
    iscc = find_iscc(args.iscc)
    output_dir = args.output_dir.resolve()
    output_dir.mkdir(parents=True, exist_ok=True)

    command = [
        str(iscc),
        f"/DAppVersion={version}",
        f"/O{output_dir}",
        str(ISS_PATH),
    ]
    print("Running:", subprocess.list2cmdline(command), flush=True)
    env = dict(os.environ)
    result = subprocess.run(command, cwd=ROOT, env=env, check=False)
    if result.returncode != 0:
        return result.returncode

    exe_path = output_dir / f"OpenTrack-Setup-v{version}.exe"
    if not exe_path.is_file():
        print(f"Expected output missing: {exe_path}", file=sys.stderr)
        return 1
    data = exe_path.read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    print(f"Installer: {exe_path}")
    print(f"Size: {len(data)} bytes")
    print(f"SHA256: {digest}")
    (output_dir / f"OpenTrack-Setup-v{version}.exe.sha256.txt").write_text(
        f"{digest}  {exe_path.name}\n", encoding="utf-8"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
