#!/usr/bin/env python3
"""Check and install AI Point Tracker updates from GitHub version tags.

Uses only the Python standard library. The panel passes an explicit extension
root; packages are validated before any installed file is replaced.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path, PurePosixPath

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

USER_AGENT = "AI-Point-Tracker-Updater/1.0"
MAX_DOWNLOAD_BYTES = 50 * 1024 * 1024
EXTENSION_ID = "com.aipointtracker.panel"
ALLOWED_ROOTS = {"CSXS", "css", "js", "jsx", "backend"}
VERSION_PATTERN = re.compile(r"^v?(\d+)\.(\d+)\.(\d+)$")
REPO_PATTERN = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")


class UpdateError(RuntimeError):
    def __init__(self, code: str, detail: str = ""):
        super().__init__(detail or code)
        self.code = code
        self.detail = detail


def emit(payload: dict) -> None:
    print(json.dumps(payload, ensure_ascii=False), flush=True)


def parse_version(value: str) -> tuple[int, int, int]:
    match = VERSION_PATTERN.match(str(value or ""))
    if not match:
        raise UpdateError("invalid_response", f"Invalid version: {value}")
    return tuple(int(component) for component in match.groups())


def request_bytes(url: str, timeout: int = 30) -> bytes:
    request = urllib.request.Request(url, headers={
        "Accept": "application/vnd.github+json, application/zip",
        "User-Agent": USER_AGENT,
        "X-GitHub-Api-Version": "2022-11-28",
    })
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            length = response.headers.get("Content-Length")
            if length and int(length) > MAX_DOWNLOAD_BYTES:
                raise UpdateError("invalid_package", "Update archive is too large")
            data = response.read(MAX_DOWNLOAD_BYTES + 1)
    except urllib.error.HTTPError as exc:
        if exc.code in (403, 429):
            raise UpdateError("rate_limited", f"GitHub HTTP {exc.code}") from exc
        raise UpdateError("network", f"GitHub HTTP {exc.code}") from exc
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise UpdateError("network", str(exc)) from exc
    if len(data) > MAX_DOWNLOAD_BYTES:
        raise UpdateError("invalid_package", "Update archive is too large")
    return data


def check_update(repo: str, current_version: str) -> dict:
    if not REPO_PATTERN.match(repo):
        raise UpdateError("invalid_response", "Invalid GitHub repository")
    current = parse_version(current_version)
    url = f"https://api.github.com/repos/{repo}/tags?per_page=100"
    try:
        tags = json.loads(request_bytes(url).decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise UpdateError("invalid_response", "Invalid GitHub tags response") from exc
    if not isinstance(tags, list):
        raise UpdateError("invalid_response", "GitHub tags response is not a list")

    candidates = []
    for tag in tags:
        if not isinstance(tag, dict):
            continue
        name = str(tag.get("name", ""))
        archive_url = str(tag.get("zipball_url", ""))
        try:
            version = parse_version(name)
        except UpdateError:
            continue
        validate_archive_url(archive_url, repo)
        candidates.append((version, name, archive_url))
    if not candidates:
        raise UpdateError("invalid_response", "No semantic-version tags found")

    latest, tag_name, archive_url = max(candidates, key=lambda item: item[0])
    latest_text = ".".join(str(component) for component in latest)
    return {
        "ok": True,
        "current_version": current_version,
        "latest_version": latest_text,
        "version": latest_text,
        "tag": tag_name,
        "update_available": latest > current,
        "zipball_url": archive_url,
        "release_url": f"https://github.com/{repo}/releases/tag/{tag_name}",
    }


def validate_archive_url(url: str, repo: str) -> None:
    parsed = urllib.parse.urlparse(url)
    valid_api = (
        parsed.scheme == "https"
        and parsed.hostname == "api.github.com"
        and parsed.path.startswith(f"/repos/{repo}/zipball/")
    )
    valid_codeload = (
        parsed.scheme == "https"
        and parsed.hostname == "codeload.github.com"
        and parsed.path.startswith(f"/{repo}/")
    )
    if not (valid_api or valid_codeload):
        raise UpdateError("invalid_response", f"Untrusted archive URL: {url}")


def read_manifest_version(manifest_bytes: bytes) -> tuple[str, str]:
    try:
        root = ET.fromstring(manifest_bytes)
    except ET.ParseError as exc:
        raise UpdateError("invalid_package", "Invalid CEP manifest") from exc
    extension_id = root.attrib.get("ExtensionBundleId", "")
    version = root.attrib.get("ExtensionBundleVersion", "")
    if extension_id != EXTENSION_ID:
        raise UpdateError("invalid_package", "Unexpected extension ID")
    parse_version(version)
    return extension_id, version


def package_members(archive: zipfile.ZipFile) -> tuple[str, list[tuple[zipfile.ZipInfo, str]], str]:
    prefix = None
    infos = archive.infolist()
    for info in infos:
        path = PurePosixPath(info.filename)
        if path.is_absolute() or ".." in path.parts or "\\" in info.filename:
            raise UpdateError("invalid_package", "Unsafe archive path")
        if info.filename.endswith("cep/CSXS/manifest.xml"):
            if prefix is not None:
                raise UpdateError("invalid_package", "Multiple CEP packages found")
            prefix = info.filename[:-len("CSXS/manifest.xml")]
    if prefix is None:
        raise UpdateError("invalid_package", "cep/CSXS/manifest.xml is missing")

    members = []
    for info in infos:
        if info.is_dir() or not info.filename.startswith(prefix):
            continue
        relative = info.filename[len(prefix):]
        if not relative:
            continue
        relative_path = PurePosixPath(relative)
        if relative_path.parts[0] not in ALLOWED_ROOTS and relative != "index.html":
            continue
        mode = (info.external_attr >> 16) & 0o170000
        if mode == 0o120000:
            raise UpdateError("invalid_package", "Symbolic links are not allowed")
        members.append((info, relative))

    required = {"index.html", "CSXS/manifest.xml", "backend/updater.py"}
    present = {relative for _, relative in members}
    if not required.issubset(present):
        raise UpdateError("invalid_package", "Required extension files are missing")
    version = read_manifest_version(archive.read(prefix + "CSXS/manifest.xml"))[1]
    return prefix, members, version


def install_update(repo: str, current_version: str, target: Path, archive_url: str, expected: str) -> dict:
    if not REPO_PATTERN.match(repo):
        raise UpdateError("invalid_response", "Invalid GitHub repository")
    if parse_version(expected) <= parse_version(current_version):
        raise UpdateError("invalid_package", "The update is not newer than the installed version")
    validate_archive_url(archive_url, repo)
    target = target.resolve()
    installed_manifest = target / "CSXS" / "manifest.xml"
    if not target.is_dir() or not installed_manifest.is_file():
        raise UpdateError("install_failed", "Installed extension root is invalid")
    read_manifest_version(installed_manifest.read_bytes())

    archive_bytes = request_bytes(archive_url, timeout=60)
    with tempfile.TemporaryDirectory(prefix="aipt-update-") as temporary:
        temporary_path = Path(temporary)
        archive_path = temporary_path / "update.zip"
        archive_path.write_bytes(archive_bytes)
        extracted = temporary_path / "package"
        try:
            with zipfile.ZipFile(archive_path) as archive:
                _, members, package_version = package_members(archive)
                if parse_version(package_version) != parse_version(expected):
                    raise UpdateError("invalid_package", "Manifest version does not match the tag")
                for info, relative in members:
                    destination = extracted / relative
                    destination.parent.mkdir(parents=True, exist_ok=True)
                    with archive.open(info, "r") as source, destination.open("wb") as output:
                        shutil.copyfileobj(source, output)
        except zipfile.BadZipFile as exc:
            raise UpdateError("invalid_package", "Invalid ZIP archive") from exc

        source_files = sorted(path for path in extracted.rglob("*") if path.is_file())
        if not source_files:
            raise UpdateError("invalid_package", "The update package is empty")

        backup = temporary_path / "backup"
        replaced: list[tuple[Path, Path, bool]] = []
        try:
            for source in source_files:
                relative = source.relative_to(extracted)
                destination = target / relative
                destination.parent.mkdir(parents=True, exist_ok=True)
                existed = destination.exists()
                if existed:
                    backup_path = backup / relative
                    backup_path.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(destination, backup_path)
                temporary_destination = destination.with_name(destination.name + ".aipt-new")
                shutil.copy2(source, temporary_destination)
                os.replace(temporary_destination, destination)
                replaced.append((relative, destination, existed))
        except Exception as exc:
            for relative, destination, existed in reversed(replaced):
                try:
                    if existed:
                        shutil.copy2(backup / relative, destination)
                    elif destination.exists():
                        destination.unlink()
                except OSError:
                    pass
            if isinstance(exc, UpdateError):
                raise
            raise UpdateError("install_failed", str(exc)) from exc

    return {
        "ok": True,
        "installed": True,
        "version": expected,
        "updated_files": len(source_files),
    }


def make_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("check", "install"))
    parser.add_argument("--repo", required=True)
    parser.add_argument("--current", required=True)
    parser.add_argument("--target")
    parser.add_argument("--url")
    parser.add_argument("--expected-version")
    return parser


def run(args: argparse.Namespace) -> dict:
    if args.mode == "check":
        return check_update(args.repo, args.current)
    if not args.target or not args.url or not args.expected_version:
        raise UpdateError("install_failed", "Missing installation arguments")
    return install_update(
        args.repo,
        args.current,
        Path(args.target),
        args.url,
        args.expected_version,
    )


def main() -> int:
    args = make_parser().parse_args()
    try:
        emit(run(args))
    except UpdateError as exc:
        emit({"ok": False, "code": exc.code, "detail": exc.detail[:500]})
    except Exception as exc:
        code = "install_failed" if args.mode == "install" else "invalid_response"
        emit({"ok": False, "code": code, "detail": str(exc)[:500]})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
