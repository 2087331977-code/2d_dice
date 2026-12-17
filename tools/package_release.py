#!/usr/bin/env python3
"""Build and verify a clean Foundry release, optionally installing it locally."""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RUNTIME = ("module.json", "README.md", "lang", "scripts", "styles", "templates", "assets")
SKIP_NAMES = {"__pycache__", ".DS_Store", "Thumbs.db"}
FORBIDDEN = (".git", ".github", ".codex-tasks", "tests", "tools", "dist", "2d_dice")
VERSION_RE = re.compile(r"^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$")
REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")
SCRIPTS = ("animator.mjs", "constants.mjs", "main.mjs", "preview-app.mjs",
           "roll-parser.mjs", "settings.mjs", "sound-fx.mjs")
ASSETS = (
    *(f"art/{name}" for name in ("city-banner-bg.png", "arcane-parchment-bg.png",
                                 "crit-radiance-seal.png", "fumble-fracture-seal.png")),
    *(f"svg/dice/{theme}-{die}.svg" for theme in ("city", "parchment")
      for die in ("d4", "d6", "d8", "d10", "d12", "d20", "d100")),
    *(f"svg/frames/{theme}-endcap.svg" for theme in ("city", "parchment")),
    "svg/vfx/city-crit-burst.svg", "svg/vfx/city-fumble-crack.svg",
    "svg/vfx/parchment-crit-crest.svg", "svg/vfx/parchment-fumble-scar.svg",
)


def runtime_files() -> list[tuple[Path, str]]:
    files: list[tuple[Path, str]] = []
    for entry in RUNTIME:
        source = ROOT / entry
        if source.is_file():
            files.append((source, entry))
        elif source.is_dir():
            for item in sorted(source.rglob("*")):
                if (item.is_file() and not item.is_symlink() and not any(part in SKIP_NAMES or part in FORBIDDEN for part in item.relative_to(source).parts)
                        and item.suffix != ".pyc"):
                    files.append((item, item.relative_to(ROOT).as_posix()))
        else:
            raise FileNotFoundError(f"Required runtime entry missing: {source}")
    return files


def update_manifest(args: argparse.Namespace) -> None:
    path = ROOT / "module.json"
    manifest = json.loads(path.read_text(encoding="utf-8"))
    if args.bump:
        match = re.fullmatch(r"(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.-]+)?", manifest["version"])
        if not match:
            raise ValueError(f"Cannot bump invalid version: {manifest['version']}")
        major, minor, patch = map(int, match.groups())
        if args.bump == "major":
            major, minor, patch = major + 1, 0, 0
        elif args.bump == "minor":
            minor, patch = minor + 1, 0
        else:
            patch += 1
        manifest["version"] = f"{major}.{minor}.{patch}"
    if args.set_version:
        if not VERSION_RE.fullmatch(args.set_version):
            raise ValueError("Version must match X.Y.Z with an optional -/+ suffix")
        manifest["version"] = args.set_version
    if args.repo:
        if not REPO_RE.fullmatch(args.repo):
            raise ValueError("Repository must match owner/repo")
        manifest["url"] = f"https://github.com/{args.repo}"
        manifest["manifest"] = f"https://raw.githubusercontent.com/{args.repo}/main/module.json"
        manifest["download"] = f"https://github.com/{args.repo}/releases/latest/download/module.zip"
    if args.bump or args.set_version or args.repo:
        path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def verify_archive(output: Path) -> None:
    required = {"module.json", "README.md", "styles/dice-2d.css",
                "templates/studio.hbs", "lang/cn.json", "lang/en.json"}
    required.update(f"scripts/{name}" for name in SCRIPTS)
    required.update(f"assets/{name}" for name in ASSETS)
    if len(ASSETS) != 24:
        raise AssertionError("Internal asset list must contain 24 files")
    with zipfile.ZipFile(output) as archive:
        bad = archive.testzip()
        if bad:
            raise ValueError(f"Corrupt archive entry: {bad}")
        names = set()
        for info in archive.infolist():
            name = info.filename
            if "\\" in name or name.startswith("/") or ".." in Path(name).parts:
                raise ValueError(f"Unsafe archive path: {name}")
            if any(part in FORBIDDEN for part in name.split("/")):
                raise ValueError(f"Forbidden archive entry: {name}")
            if name and not name.endswith("/"):
                names.add(name)
        missing = required - names
        if missing:
            raise ValueError(f"Archive missing runtime files: {sorted(missing)}")
        manifest = json.loads(archive.read("module.json").decode("utf-8"))
        if manifest.get("id") != "fvtt-2d-dice":
            raise ValueError("Archive root module.json has wrong module id")
    print(f"PASS: verified {output} ({len(names)} files)")


def find_modules_dir(explicit: str | None) -> Path | None:
    candidates: list[Path] = []
    if explicit:
        candidates.append(Path(explicit).expanduser())
    env_dir = os.environ.get("FOUNDRY_MODULES_DIR")
    if env_dir:
        candidates.append(Path(env_dir).expanduser())
    for key in ("LOCALAPPDATA", "APPDATA"):
        value = os.environ.get(key)
        if value:
            candidates.append(Path(value) / "FoundryVTT/Data/modules")
    home = Path.home()
    candidates.extend((home / "AppData/Local/FoundryVTT/Data/modules",
                       home / "Library/Application Support/FoundryVTT/Data/modules",
                       home / ".local/share/FoundryVTT/Data/modules"))
    for candidate in candidates:
        if candidate.is_dir():
            return candidate.resolve()
    return None


def install_local(modules_dir: Path, files: list[tuple[Path, str]]) -> None:
    target = modules_dir / "fvtt-2d-dice"
    if (not modules_dir.is_dir() or target.is_symlink() or target.name != "fvtt-2d-dice"
            or target.resolve() == modules_dir.resolve()):
        raise ValueError(f"Unsafe local module destination: {target}")
    with tempfile.TemporaryDirectory(prefix=".fvtt-2d-dice-stage-", dir=modules_dir) as staging:
        staged = Path(staging)
        for source, relative in files:
            destination = staged / relative
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, destination)
        target.mkdir(parents=True, exist_ok=True)
        for entry in RUNTIME:
            old = target / entry
            if old.is_symlink():
                raise ValueError(f"Refusing to replace symlink: {old}")
            if old.is_dir():
                shutil.rmtree(old)
            elif old.exists():
                old.unlink()
            shutil.move(str(staged / entry), str(old))
    print(f"PASS: installed runtime files to {target}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", default="dist/module.zip")
    version = parser.add_mutually_exclusive_group()
    version.add_argument("--bump", choices=("patch", "minor", "major"))
    version.add_argument("--set-version")
    parser.add_argument("--repo")
    parser.add_argument("--skip-validate", action="store_true")
    parser.add_argument("--verify", action="store_true")
    parser.add_argument("--install-local", action="store_true")
    parser.add_argument("--local-modules-dir")
    parser.add_argument("--require-local", action="store_true")
    args = parser.parse_args()

    if args.set_version and not VERSION_RE.fullmatch(args.set_version):
        parser.error("--set-version must match X.Y.Z with an optional -/+ suffix")
    if args.repo and not REPO_RE.fullmatch(args.repo):
        parser.error("--repo must match owner/repo")
    update_manifest(args)
    if not args.skip_validate:
        subprocess.run([sys.executable, str(ROOT / "tests/validate_module.py")], check=True)
    files = runtime_files()
    output = Path(args.output).expanduser()
    if not output.is_absolute():
        output = ROOT / output
    if output.suffix.lower() != ".zip":
        parser.error("--output must be a .zip path")
    output.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for source, name in files:
            archive.write(source, name)
    if (ROOT / "module.json").resolve() != (output.parent / "module.json").resolve():
        shutil.copy2(ROOT / "module.json", output.parent / "module.json")
    print(f"PASS: built {output} and {output.parent / 'module.json'}")
    if args.verify:
        verify_archive(output)
    if args.install_local:
        modules_dir = find_modules_dir(args.local_modules_dir)
        if modules_dir is None:
            message = "No existing Foundry Data/modules directory found; local installation skipped."
            if args.require_local:
                raise FileNotFoundError(message)
            print(f"INFO: {message}")
        else:
            install_local(modules_dir, files)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, AssertionError, subprocess.CalledProcessError, zipfile.BadZipFile) as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        raise SystemExit(1) from exc
