#!/usr/bin/env python3
"""Check, install, and roll back OpenTrack GitHub Releases.

Main accepts stable X.Y.Z releases only. Beta accepts lettered X.Y.Za/b
prereleases and stable releases. Packages are validated before installation;
failed writes are restored from the same temporary backup for both directions.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import ssl
import sys
import tempfile
import time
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

USER_AGENT = "AI-Point-Tracker-Updater/1.1"
MAX_DOWNLOAD_BYTES = 50 * 1024 * 1024
EXTENSION_ID = "com.opentrack.panel"
ALLOWED_ROOTS = {"CSXS", "css", "js", "jsx", "backend", "licenses"}
ALLOWED_FILES = {"index.html", "LICENSE", "THIRD_PARTY_NOTICES.md"}
VERSION_PATTERN = re.compile(r"^v?(\d+)\.(\d+)\.(\d+)([a-z]?)$")
REPO_PATTERN = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
STABLE_ORDER = 1000


class UpdateError(RuntimeError):
    def __init__(self, code: str, detail: str = ""):
        super().__init__(detail or code)
        self.code = code
        self.detail = detail


def emit(payload: dict) -> None:
    print(json.dumps(payload, ensure_ascii=False), flush=True)


def parse_version(value: str) -> tuple[int, int, int, int]:
    """Return an ordering key; a stable release sorts after same-number betas."""
    match = VERSION_PATTERN.match(str(value or ""))
    if not match:
        raise UpdateError("invalid_response", f"Invalid version: {value}")
    major, minor, patch, suffix = match.groups()
    beta_order = ord(suffix) - ord("a") + 1 if suffix else STABLE_ORDER
    return int(major), int(minor), int(patch), beta_order


def normalize_version(value: str) -> str:
    match = VERSION_PATTERN.match(str(value or ""))
    if not match:
        raise UpdateError("invalid_response", f"Invalid version: {value}")
    major, minor, patch, suffix = match.groups()
    return f"{int(major)}.{int(minor)}.{int(patch)}{suffix}"


def normalize_channel(value: str) -> str:
    channel = str(value or "main").lower()
    if channel not in {"main", "beta"}:
        raise UpdateError("invalid_response", f"Invalid update channel: {value}")
    return channel


_SSL_CONTEXT: ssl.SSLContext | None = None


def build_ssl_context() -> ssl.SSLContext:
    """SSL context independent of SSL_CERT_FILE env vars set by host apps (e.g. Adobe CEP)."""
    global _SSL_CONTEXT
    if _SSL_CONTEXT is not None:
        return _SSL_CONTEXT
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.check_hostname = True
    context.verify_mode = ssl.CERT_REQUIRED
    loaded = False

    for module_name in ("certifi", "pip._vendor.certifi"):
        try:
            module = __import__(module_name, fromlist=["where"])
            cafile = module.where()
            if cafile and os.path.isfile(cafile):
                context.load_verify_locations(cafile=cafile)
                loaded = True
                break
        except Exception:
            continue

    if hasattr(ssl, "enum_certificates"):
        pem_blocks = []
        try:
            for entry in ssl.enum_certificates("ROOT"):
                der = entry[0] if isinstance(entry, tuple) else entry
                encoding = entry[1] if isinstance(entry, tuple) and len(entry) > 1 else "x509_asn"
                if encoding == "x509_asn" and isinstance(der, (bytes, bytearray)):
                    pem_blocks.append(ssl.DER_cert_to_PEM_cert(bytes(der)))
            if pem_blocks:
                context.load_verify_locations(cadata="".join(pem_blocks))
                loaded = True
        except Exception:
            pass

    if not loaded:
        saved = {key: os.environ.pop(key, None) for key in ("SSL_CERT_FILE", "SSL_CERT_DIR")}
        try:
            context.load_default_certs()
        finally:
            for key, value in saved.items():
                if value is not None:
                    os.environ[key] = value
    _SSL_CONTEXT = context
    return context


def request_bytes(url: str, timeout: int = 20, attempts: int = 3) -> bytes:
    request = urllib.request.Request(url, headers={
        "Accept": "application/vnd.github+json, application/zip",
        "User-Agent": USER_AGENT,
        "X-GitHub-Api-Version": "2022-11-28",
    })
    last_error: UpdateError | None = None
    ssl_context = build_ssl_context()
    for attempt in range(max(1, attempts)):
        try:
            with urllib.request.urlopen(request, timeout=timeout, context=ssl_context) as response:
                length = response.headers.get("Content-Length")
                if length and int(length) > MAX_DOWNLOAD_BYTES:
                    raise UpdateError("invalid_package", "Update archive is too large")
                data = response.read(MAX_DOWNLOAD_BYTES + 1)
            break
        except urllib.error.HTTPError as exc:
            if exc.code in (403, 429):
                raise UpdateError("rate_limited", f"GitHub HTTP {exc.code}") from exc
            last_error = UpdateError("network", f"GitHub HTTP {exc.code}")
            if exc.code not in (502, 503, 504) or attempt == max(1, attempts) - 1:
                raise last_error from exc
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            reason = getattr(exc, "reason", None)
            detail = str(exc)
            if isinstance(exc, ssl.SSLError) or isinstance(reason, ssl.SSLError):
                env_cert = os.environ.get("SSL_CERT_FILE") or os.environ.get("SSL_CERT_DIR") or "unset"
                detail = f"SSL (SSL_CERT_FILE={env_cert}; py={sys.executable}): {detail}"
            last_error = UpdateError("network", detail)
            if attempt == max(1, attempts) - 1:
                raise last_error from exc
        time.sleep(1.5 * (attempt + 1))
    else:
        if last_error:
            raise last_error
        raise UpdateError("network", "GitHub request failed")
    if len(data) > MAX_DOWNLOAD_BYTES:
        raise UpdateError("invalid_package", "Update archive is too large")
    return data


def release_candidates(releases: list, repo: str, channel: str) -> list[dict]:
    """Filter actual Releases, requiring prerelease flags to match the suffix."""
    channel = normalize_channel(channel)
    candidates = []
    for release in releases:
        if not isinstance(release, dict) or release.get("draft") is True:
            continue
        tag_name = str(release.get("tag_name", ""))
        try:
            version = normalize_version(tag_name)
            ordering = parse_version(version)
        except UpdateError:
            continue
        is_beta = ordering[3] != STABLE_ORDER
        if bool(release.get("prerelease")) != is_beta:
            continue
        if channel == "main" and is_beta:
            continue
        archive_url = str(release.get("zipball_url", ""))
        validate_archive_url(archive_url, repo)
        candidates.append({
            "version": version,
            "ordering": ordering,
            "tag": tag_name,
            "prerelease": is_beta,
            "zipball_url": archive_url,
            "release_url": f"https://github.com/{repo}/releases/tag/{tag_name}",
        })
    return sorted(candidates, key=lambda item: item["ordering"], reverse=True)


def public_release(release: dict) -> dict:
    return {key: value for key, value in release.items() if key != "ordering"}


def check_update(repo: str, current_version: str, channel: str = "main") -> dict:
    if not REPO_PATTERN.match(repo):
        raise UpdateError("invalid_response", "Invalid GitHub repository")
    channel = normalize_channel(channel)
    current = parse_version(current_version)
    url = f"https://api.github.com/repos/{repo}/releases?per_page=100"
    try:
        releases = json.loads(request_bytes(url).decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise UpdateError("invalid_response", "Invalid GitHub Releases response") from exc
    if not isinstance(releases, list):
        raise UpdateError("invalid_response", "GitHub Releases response is not a list")

    candidates = release_candidates(releases, repo, channel)
    if not candidates:
        raise UpdateError("no_releases", f"No {channel} releases found")

    latest = candidates[0]
    rollbacks = [public_release(item) for item in candidates if item["ordering"] < current]
    return {
        "ok": True,
        "channel": channel,
        "current_version": normalize_version(current_version),
        "latest_version": latest["version"],
        "version": latest["version"],
        "tag": latest["tag"],
        "prerelease": latest["prerelease"],
        "update_available": latest["ordering"] > current,
        "zipball_url": latest["zipball_url"],
        "release_url": latest["release_url"],
        "rollbacks": rollbacks,
    }


MIGRATION_LEGACY_REPO = "llriglana420/AI_Point_Tracker_AE"


def _trusted_repo_names(repo: str) -> list[str]:
    names = [repo]
    if repo == "llriglana420/Open_tracker_AE" and MIGRATION_LEGACY_REPO not in names:
        names.append(MIGRATION_LEGACY_REPO)
    return names


def validate_archive_url(url: str, repo: str) -> None:
    parsed = urllib.parse.urlparse(url)
    valid_api = False
    valid_codeload = False
    for candidate_repo in _trusted_repo_names(repo):
        if (
            parsed.scheme == "https"
            and parsed.hostname == "api.github.com"
            and parsed.path.startswith(f"/repos/{candidate_repo}/zipball/")
        ):
            valid_api = True
        if (
            parsed.scheme == "https"
            and parsed.hostname == "codeload.github.com"
            and parsed.path.startswith(f"/{candidate_repo}/")
        ):
            valid_codeload = True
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
        if relative_path.parts[0] not in ALLOWED_ROOTS and relative not in ALLOWED_FILES:
            continue
        mode = (info.external_attr >> 16) & 0o170000
        if mode == 0o120000:
            raise UpdateError("invalid_package", "Symbolic links are not allowed")
        members.append((info, relative))

    required = {"index.html", "CSXS/manifest.xml", "backend/updater.py"}
    present = {relative for _, relative in members}
    if not required.issubset(present):
        raise UpdateError("invalid_package", "Required extension files are missing")
    # Only require scripts that this particular release's HTML loads. This
    # keeps rollback to pre-React and pre-multi-track releases compatible.
    index_html = archive.read(prefix + "index.html").decode("utf-8", errors="replace")
    for script in ("js/ui.js", "js/multi-track.js"):
        if script in index_html and script not in present:
            raise UpdateError("invalid_package", "Required extension files are missing")
    version = read_manifest_version(archive.read(prefix + "CSXS/manifest.xml"))[1]
    return prefix, members, version


def install_update(
    repo: str,
    current_version: str,
    target: Path,
    archive_url: str,
    expected: str,
    channel: str = "main",
    mode: str = "install",
) -> dict:
    if not REPO_PATTERN.match(repo):
        raise UpdateError("invalid_response", "Invalid GitHub repository")
    channel = normalize_channel(channel)
    if mode not in {"install", "rollback"}:
        raise UpdateError("invalid_response", "Invalid installation mode")
    current = parse_version(current_version)
    expected_order = parse_version(expected)
    expected_text = normalize_version(expected)
    if mode == "install" and expected_order <= current:
        raise UpdateError("invalid_package", "The update is not newer than the installed version")
    if mode == "rollback" and expected_order >= current:
        raise UpdateError("invalid_package", "A rollback target must be older than the installed version")
    if channel == "main" and expected_order[3] != STABLE_ORDER:
        raise UpdateError("invalid_package", "Main accepts stable numbered releases only")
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
                package_order = parse_version(package_version)
                if normalize_version(package_version) != expected_text:
                    raise UpdateError("invalid_package", "Manifest version does not exactly match the release")
                if channel == "main" and package_order[3] != STABLE_ORDER:
                    raise UpdateError("invalid_package", "A beta package cannot be installed into Main")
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
        "rollback": mode == "rollback",
        "channel": channel,
        "version": expected_text,
        "updated_files": len(source_files),
    }


def rollback_update(
    repo: str,
    current_version: str,
    target: Path,
    archive_url: str,
    expected: str,
    channel: str = "main",
) -> dict:
    return install_update(repo, current_version, target, archive_url, expected, channel, "rollback")


def make_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("check", "install", "rollback"))
    parser.add_argument("--repo", required=True)
    parser.add_argument("--current", required=True)
    parser.add_argument("--channel", choices=("main", "beta"), default="main")
    parser.add_argument("--target")
    parser.add_argument("--url")
    parser.add_argument("--expected-version")
    return parser


def run(args: argparse.Namespace) -> dict:
    if args.mode == "check":
        return check_update(args.repo, args.current, args.channel)
    if not args.target or not args.url or not args.expected_version:
        raise UpdateError("install_failed", "Missing installation arguments")
    return install_update(
        args.repo,
        args.current,
        Path(args.target),
        args.url,
        args.expected_version,
        args.channel,
        args.mode,
    )


def main() -> int:
    args = make_parser().parse_args()
    try:
        emit(run(args))
    except UpdateError as exc:
        emit({"ok": False, "code": exc.code, "detail": exc.detail[:500]})
    except Exception as exc:
        code = "install_failed" if args.mode in {"install", "rollback"} else "invalid_response"
        emit({"ok": False, "code": code, "detail": str(exc)[:500]})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
