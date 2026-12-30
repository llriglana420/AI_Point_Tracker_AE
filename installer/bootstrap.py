#!/usr/bin/env python3
"""Create and verify the dedicated OpenTrack runtime using only stdlib.

OpenTrack 1.0.16+ uses clean bundle ID com.opentrack.panel, CEP folder
com.opentrack.panel and runtime directory %LOCALAPPDATA%\OpenTrack. On install it
moves our legacy com.aipointtracker.panel folder out of CEP extensions into a
backup folder so users never see duplicate entries in Window > Extensions.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
from contextlib import redirect_stderr, redirect_stdout
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP_DIR_NAME = "OpenTrack"
EXTENSION_ID = "com.opentrack.panel"
LEGACY_EXTENSION_ID = "com.aipointtracker.panel"
REQUIREMENTS = ROOT / "requirements.txt"
CEP_SOURCE = ROOT / "cep"
CPU_TORCH_INDEX = "https://download.pytorch.org/whl/cpu"
CUDA_TORCH_INDEX = "https://download.pytorch.org/whl/cu128"
TORCH_VERSION = "2.11.0"
TORCHVISION_VERSION = "0.26.0"

VERIFY_SCRIPT = r"""
import importlib
import json
import sys
modules = {}
for name in ("numpy", "cv2", "torch", "torchvision", "imageio_ffmpeg", "tapnet"):
    try:
        importlib.import_module(name)
        modules[name] = {"ok": True}
    except Exception as exc:
        modules[name] = {"ok": False, "error": str(exc)}
model_error = ""
if all(item["ok"] for item in modules.values()):
    try:
        from tapnet.tapnextpp.votsp2026.model import TAPNextPP
    except Exception as exc:
        model_error = str(exc)
result = {
    "ok": all(item["ok"] for item in modules.values()) and not model_error
          and (3, 10) <= sys.version_info < (3, 13) and sys.maxsize > 2**32,
    "supported": (3, 10) <= sys.version_info < (3, 13) and sys.maxsize > 2**32,
    "python": sys.executable,
    "pythonVersion": sys.version.split()[0],
    "modules": modules,
    "modelError": model_error,
}
try:
    import torch
    result["torchVersion"] = torch.__version__
    result["cudaRuntime"] = torch.version.cuda
    result["cudaAvailable"] = bool(torch.cuda.is_available())
    result["cudaDevice"] = torch.cuda.get_device_name(0) if result["cudaAvailable"] else ""
except Exception:
    pass
print(json.dumps(result, ensure_ascii=False))
"""


class InstallError(RuntimeError):
    pass


class TeeStream:
    """Write installer output to the console and a UTF-8 log simultaneously."""

    def __init__(self, *streams):
        self.streams = streams

    def write(self, text):
        for stream in self.streams:
            stream.write(text)
        return len(text)

    def flush(self):
        for stream in self.streams:
            stream.flush()


def default_runtime_dir() -> Path:
    base = os.environ.get("LOCALAPPDATA")
    return Path(base) / APP_DIR_NAME if base else Path.home() / ".local" / "share" / APP_DIR_NAME


def default_extension_dir() -> Path:
    base = os.environ.get("APPDATA")
    if not base:
        raise InstallError("APPDATA is unavailable; use --extension-dir")
    return Path(base) / "Adobe" / "CEP" / "extensions" / EXTENSION_ID


def runtime_python(runtime_dir: Path) -> Path:
    return runtime_dir / "venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def python_is_supported(version_info, maxsize: int) -> bool:
    return (3, 10) <= tuple(version_info[:2]) < (3, 13) and maxsize > 2**32


def inspect_runtime_python(python_path: Path) -> dict:
    command = (
        "import json,sys; print(json.dumps({"
        "'version': list(sys.version_info[:3]), 'maxsize': sys.maxsize}))"
    )
    try:
        result = subprocess.run(
            [str(python_path), "-c", command], capture_output=True, text=True,
            encoding="utf-8", errors="replace", timeout=20, check=False,
        )
        payload = json.loads(result.stdout.strip().splitlines()[-1])
        payload["supported"] = python_is_supported(payload["version"], payload["maxsize"])
        return payload
    except (OSError, subprocess.TimeoutExpired, ValueError, IndexError, KeyError) as exc:
        return {"supported": False, "error": str(exc)}


def archive_incompatible_runtime(runtime_dir: Path) -> Path | None:
    venv_dir = runtime_dir / "venv"
    python_path = runtime_python(runtime_dir)
    if not python_path.is_file() or inspect_runtime_python(python_path).get("supported"):
        return None

    backup_root = runtime_dir / "backups"
    backup_root.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    backup = backup_root / f"venv-{stamp}"
    suffix = 1
    while backup.exists():
        backup = backup_root / f"venv-{stamp}-{suffix}"
        suffix += 1
    print(f"Incompatible runtime will be preserved as a backup: {backup}")
    venv_dir.rename(backup)
    return backup


def nvidia_available() -> bool:
    executable = shutil.which("nvidia-smi")
    if not executable:
        return False
    try:
        return subprocess.run(
            [executable], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            timeout=10, check=False,
        ).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def run_command(command: list[str]) -> None:
    print("\n> " + subprocess.list2cmdline(command), flush=True)
    process = subprocess.Popen(
        command, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        text=True, encoding="utf-8", errors="replace", bufsize=1,
    )
    assert process.stdout is not None
    for line in process.stdout:
        print(line, end="", flush=True)
    returncode = process.wait()
    if returncode:
        raise InstallError(f"Command failed with exit code {returncode}")


def verify_environment(python_path: Path) -> dict:
    if not python_path.is_file():
        return {"ok": False, "python": str(python_path), "error": "Python executable is missing"}
    result = subprocess.run(
        [str(python_path), "-c", VERIFY_SCRIPT],
        cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace",
        check=False,
    )
    lines = [line for line in result.stdout.splitlines() if line.strip()]
    if not lines:
        detail = result.stderr.strip()[-1000:] or f"Verification exited with {result.returncode}"
        return {"ok": False, "python": str(python_path), "error": detail}
    try:
        payload = json.loads(lines[-1])
    except json.JSONDecodeError:
        return {"ok": False, "python": str(python_path), "error": lines[-1][-1000:]}
    if result.returncode:
        payload["ok"] = False
        payload["error"] = result.stderr.strip()[-1000:]
    return payload


def verification_summary(result: dict) -> str:
    missing = [name for name, item in result.get("modules", {}).items() if not item.get("ok")]
    if result.get("supported") is False:
        missing.append("Python 3.10-3.12 x64 is required")
    if result.get("modelError"):
        missing.append("TAPNextPP model import")
    if result.get("error"):
        missing.append(result["error"])
    return ", ".join(missing) if missing else "all checks passed"


def torch_packages(index_url: str | None) -> list[str]:
    suffix = ""
    if index_url == CPU_TORCH_INDEX:
        suffix = "+cpu"
    elif index_url == CUDA_TORCH_INDEX:
        suffix = "+cu128"
    return [
        f"torch=={TORCH_VERSION}{suffix}",
        f"torchvision=={TORCHVISION_VERSION}{suffix}",
    ]


def require_cuda(result: dict) -> None:
    if result.get("cudaAvailable"):
        return
    if not result.get("cudaRuntime"):
        raise InstallError("The installed PyTorch does not contain CUDA support. Run install-cuda.bat again.")
    raise InstallError(
        "The CUDA PyTorch build is installed, but the GPU is unavailable. "
        "Update or reinstall the NVIDIA driver, then run install-cuda.bat --verify-only."
    )


def ensure_runtime(args: argparse.Namespace) -> tuple[Path, dict]:
    runtime_dir = args.runtime_dir.expanduser().resolve()
    python_path = runtime_python(runtime_dir)
    if args.verify_only:
        result = verify_environment(python_path)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        if not result.get("ok"):
            raise InstallError("Runtime verification failed: " + verification_summary(result))
        if args.cuda:
            require_cuda(result)
        return python_path, result

    archive_incompatible_runtime(runtime_dir)
    initial = verify_environment(python_path)
    use_cuda = not args.cpu and (
        args.cuda or (not args.torch_index and nvidia_available())
    )
    cuda_upgrade = bool(use_cuda and initial.get("ok") and not initial.get("cudaRuntime"))
    if initial.get("ok") and not cuda_upgrade:
        if use_cuda:
            require_cuda(initial)
        print("Existing runtime is complete; package installation is skipped.")
        return python_path, initial

    if not python_path.is_file():
        print(f"Creating runtime: {runtime_dir / 'venv'}")
        runtime_dir.mkdir(parents=True, exist_ok=True)
        run_command([sys.executable, "-m", "venv", str(runtime_dir / "venv")])
    elif cuda_upgrade:
        print("A CPU PyTorch build was found. Replacing it with the CUDA 12.8 build.")
    else:
        print("Incomplete runtime found; missing packages will be installed.")

    run_command([str(python_path), "-m", "pip", "install", "--upgrade", "pip"])
    modules = initial.get("modules", {})
    if cuda_upgrade or not modules.get("torch", {}).get("ok") or not modules.get("torchvision", {}).get("ok"):
        if args.torch_index:
            torch_index = args.torch_index
        elif args.cpu:
            torch_index = CPU_TORCH_INDEX
        elif use_cuda:
            torch_index = CUDA_TORCH_INDEX
        else:
            torch_index = CPU_TORCH_INDEX
        if torch_index == CPU_TORCH_INDEX:
            print("Installing the pinned CPU PyTorch build.")
        elif torch_index == CUDA_TORCH_INDEX:
            print("Installing the pinned NVIDIA CUDA 12.8 PyTorch build (large download).")
        else:
            print(f"Installing PyTorch from the custom index: {torch_index}")
        torch_command = [str(python_path), "-m", "pip", "install", "--upgrade"]
        torch_command += torch_packages(torch_index) + ["--index-url", torch_index]
        run_command(torch_command)

    run_command([str(python_path), "-m", "pip", "install", "-r", str(REQUIREMENTS)])
    result = verify_environment(python_path)
    if not result.get("ok"):
        raise InstallError("Runtime verification failed: " + verification_summary(result))
    if use_cuda:
        require_cuda(result)
    return python_path, result


def archive_legacy_panel(extension_dir: Path, backup_base: Path | None = None) -> Path | None:
    """Move our previous com.aipointtracker.panel folder out of CEP extensions into backup.

    Safety: never touches any folder whose manifest does not explicitly declare
    ExtensionBundleId="com.aipointtracker.panel". Nothing is permanently deleted.
    """
    extension_dir = extension_dir.expanduser().resolve()
    legacy_dir = extension_dir.parent / LEGACY_EXTENSION_ID
    if not legacy_dir.is_dir():
        return None
    manifest_path = legacy_dir / "CSXS" / "manifest.xml"
    if not manifest_path.is_file():
        return None
    try:
        manifest_text = manifest_path.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return None
    marker = 'ExtensionBundleId="' + LEGACY_EXTENSION_ID + '"'
    if marker not in manifest_text:
        return None
    if backup_base is None:
        backup_base = default_runtime_dir() / "legacy-panel-backup"
    backup_base = backup_base.expanduser().resolve()
    backup_base.mkdir(parents=True, exist_ok=True)
    destination = backup_base / LEGACY_EXTENSION_ID
    if destination.exists():
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        destination = backup_base / f"{LEGACY_EXTENSION_ID}-{stamp}"
    suffix = 1
    candidate = destination
    while candidate.exists():
        candidate = backup_base / f"{destination.name}-{suffix}"
        suffix += 1
    shutil.move(str(legacy_dir), str(candidate))
    return candidate


def install_panel(extension_dir: Path, enable_debug: bool = True) -> None:
    if not CEP_SOURCE.is_dir() or not (CEP_SOURCE / "CSXS" / "manifest.xml").is_file():
        raise InstallError("The cep folder or its manifest is missing")
    extension_dir = extension_dir.expanduser().resolve()
    extension_dir.mkdir(parents=True, exist_ok=True)
    for source in sorted(CEP_SOURCE.rglob("*")):
        if not source.is_file():
            continue
        relative = source.relative_to(CEP_SOURCE)
        if "__pycache__" in relative.parts or source.suffix in {".pyc", ".pyo"}:
            continue
        destination = extension_dir / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, destination)
    if enable_debug and os.name == "nt":
        for version in range(9, 15):
            subprocess.run([
                "reg", "add", rf"HKCU\Software\Adobe\CSXS.{version}",
                "/v", "PlayerDebugMode", "/t", "REG_SZ", "/d", "1", "/f",
            ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)


def make_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--runtime-dir", type=Path, default=default_runtime_dir())
    parser.add_argument("--extension-dir", type=Path, default=None)
    device = parser.add_mutually_exclusive_group()
    device.add_argument("--cpu", action="store_true", help="Force the CPU-only PyTorch build")
    device.add_argument("--cuda", action="store_true", help="Force the NVIDIA CUDA 12.8 PyTorch build")
    parser.add_argument("--torch-index", default=None, help="Custom PyTorch wheel index URL")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--verify-only", action="store_true")
    return parser


def run_installer(args: argparse.Namespace) -> int:
    if not python_is_supported(sys.version_info, sys.maxsize):
        print("Python 3.10-3.12 x64 is required; Python 3.12 is recommended.", file=sys.stderr)
        return 1
    extension_dir = args.extension_dir or default_extension_dir()
    print(f"Bootstrap Python: {sys.executable}")
    print(f"Runtime directory: {args.runtime_dir.expanduser().resolve()}")
    print(f"Extension directory: {extension_dir.expanduser().resolve()}")
    print("PyTorch mode: " + ("CPU" if args.cpu else "CUDA 12.8" if args.cuda else "automatic"))
    if args.dry_run:
        print("Dry run: no files or packages were changed.")
        return 0
    try:
        python_path, verification = ensure_runtime(args)
        if not args.verify_only:
            install_panel(extension_dir)
            archived_legacy = archive_legacy_panel(
                extension_dir, args.runtime_dir.expanduser().resolve() / "legacy-panel-backup"
            )
            if archived_legacy is not None:
                print(f"Legacy AI Point Tracker panel moved out of CEP extensions to backup: {archived_legacy}")
            verification["installedPanel"] = str(extension_dir.expanduser().resolve())
            args.runtime_dir.mkdir(parents=True, exist_ok=True)
            (args.runtime_dir / "runtime.json").write_text(
                json.dumps(verification, ensure_ascii=False, indent=2), encoding="utf-8",
            )
        print("\nRuntime verified: " + str(python_path))
        print("Torch: " + str(verification.get("torchVersion", "unknown")))
        print("CUDA runtime: " + str(verification.get("cudaRuntime") or "not included"))
        print("CUDA available: " + str(verification.get("cudaAvailable", False)))
        if verification.get("cudaDevice"):
            print("GPU: " + str(verification["cudaDevice"]))
        return 0
    except (InstallError, OSError) as exc:
        print(f"\nInstallation error: {exc}", file=sys.stderr)
        return 1


def main() -> int:
    args = make_parser().parse_args()
    if args.dry_run:
        return run_installer(args)

    runtime_dir = args.runtime_dir.expanduser().resolve()
    log_path = runtime_dir / "install.log"
    try:
        runtime_dir.mkdir(parents=True, exist_ok=True)
        log_file = log_path.open("a", encoding="utf-8")
    except OSError as exc:
        print(f"Cannot create the installation log {log_path}: {exc}", file=sys.stderr)
        return 1

    with log_file:
        stdout = TeeStream(sys.stdout, log_file)
        stderr = TeeStream(sys.stderr, log_file)
        with redirect_stdout(stdout), redirect_stderr(stderr):
            print(f"\n--- Installation {datetime.now().isoformat(timespec='seconds')} ---")
            print(f"Log: {log_path}")
            return run_installer(args)


if __name__ == "__main__":
    raise SystemExit(main())
