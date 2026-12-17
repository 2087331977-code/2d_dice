#!/usr/bin/env python3
"""Static and optional behavioral validation for fvtt-2d-dice (Python 3.11+)."""
from __future__ import annotations

import ast
import json
import re
import shutil
import struct
import subprocess
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import quote
import zlib

ROOT = Path(__file__).resolve().parents[1]
EXPECTED_ASSETS = (
    ["art/" + name for name in (
        "city-banner-bg.png", "arcane-parchment-bg.png",
        "crit-radiance-seal.png", "fumble-fracture-seal.png")]
    + ["svg/dice/" + prefix + "-" + shape + ".svg"
       for prefix in ("city", "parchment")
       for shape in ("d4", "d6", "d8", "d10", "d12", "d20", "d100")]
    + ["svg/frames/" + prefix + "-endcap.svg" for prefix in ("city", "parchment")]
    + ["svg/vfx/" + prefix + "-" + effect + ".svg"
       for prefix in ("city", "parchment")
       for effect in ("crit-burst", "fumble-crack") if prefix == "city"]
    + ["svg/vfx/" + prefix + "-" + effect + ".svg"
       for prefix in ("parchment",)
       for effect in ("crit-crest", "fumble-scar")]
)

def check(condition: bool, message: str) -> None:
    if not condition:
        raise AssertionError(message)

def flattened(value: object, prefix: str = "") -> dict[str, str]:
    if isinstance(value, dict):
        output: dict[str, str] = {}
        for key, item in value.items():
            output.update(flattened(item, f"{prefix}.{key}" if prefix else key))
        return output
    check(isinstance(value, str) and bool(value.strip()), f"Empty or non-string locale: {prefix}")
    return {prefix: value}

def check_png(path: Path) -> None:
    data = path.read_bytes()
    check(data.startswith(b"\x89PNG\r\n\x1a\n"), f"Invalid PNG signature: {path}")
    pos, saw_ihdr, saw_iend = 8, False, False
    while pos + 12 <= len(data):
        length = struct.unpack_from(">I", data, pos)[0]
        end = pos + 12 + length
        check(end <= len(data), f"Truncated PNG chunk: {path}")
        kind = data[pos + 4:pos + 8]
        payload = data[pos + 8:pos + 8 + length]
        crc = struct.unpack_from(">I", data, pos + 8 + length)[0]
        check(zlib.crc32(kind + payload) & 0xFFFFFFFF == crc, f"PNG CRC failed: {path}")
        if kind == b"IHDR":
            check(length == 13, f"Bad PNG IHDR: {path}")
            width, height = struct.unpack_from(">II", payload)
            check(width > 0 and height > 0, f"Empty PNG dimensions: {path}")
            saw_ihdr = True
        if kind == b"IEND":
            saw_iend = True
            break
        pos = end
    check(saw_ihdr and saw_iend, f"Incomplete PNG: {path}")

def js_balanced(source: str, path: Path) -> None:
    pairs = {")": "(", "]": "[", "}": "{"}
    stack: list[tuple[str, int]] = []
    state = "code"
    escaped = False
    in_class = False
    prior = ""
    line = 1
    i = 0
    while i < len(source):
        char = source[i]
        following = source[i + 1] if i + 1 < len(source) else ""
        if char == "\n":
            line += 1
        if state in ("single", "double", "template", "regex"):
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif state == "regex":
                if char == "[":
                    in_class = True
                elif char == "]":
                    in_class = False
                elif char == "/" and not in_class:
                    state = "code"
            elif (state == "single" and char == "'") or (state == "double" and char == '"') or (
                state == "template" and char == "\x60"):
                state = "code"
        elif state == "line_comment":
            if char == "\n":
                state = "code"
        elif state == "block_comment":
            if char == "*" and following == "/":
                state = "code"
                i += 1
        elif char == "/" and following == "/":
            state = "line_comment"
            i += 1
        elif char == "/" and following == "*":
            state = "block_comment"
            i += 1
        elif char in ("'", '"', "\x60"):
            state = {"'": "single", '"': "double", "\x60": "template"}[char]
        elif char == "/" and prior in "([{: =,!&?":
            state = "regex"
            in_class = False
        elif char in "([{":
            stack.append((char, line))
        elif char in ")]}":
            check(bool(stack) and stack[-1][0] == pairs[char],
                  f"Unbalanced JS delimiter {char}: {path}:{line}")
            stack.pop()
        if state == "code" and not char.isspace():
            prior = char
        i += 1
    check(state in ("code", "line_comment"), f"Unterminated JS string/comment: {path}")
    check(not stack, f"Unclosed JS delimiter: {path}:{stack[-1][1] if stack else line}")

def check_template(path: Path) -> None:
    text = path.read_text(encoding="utf-8")
    check(not text.count("{{") != text.count("}}"), f"Unbalanced Handlebars braces: {path}")
    stack: list[str] = []
    for token in re.findall(r"\{\{\s*([#/][\w-]+)[^}]*\}\}", text):
        if token.startswith("#"):
            stack.append(token[1:])
        else:
            check(bool(stack) and stack.pop() == token[1:], f"Unbalanced Handlebars block: {token}")
    check(not stack, f"Unclosed Handlebars block: {stack}")

def check_assets(scripts: list[Path], css: Path) -> None:
    check(len(EXPECTED_ASSETS) == 24, "Internal asset list error")
    for name in EXPECTED_ASSETS:
        path = ROOT / "assets" / name
        check(path.is_file(), f"Missing art asset: {path}")
        if path.suffix == ".png":
            check_png(path)
        else:
            root = ET.parse(path).getroot()
            check(root.tag.endswith("svg"), f"Not an SVG: {path}")
    text = "\n".join(path.read_text(encoding="utf-8") for path in [*scripts, css])
    for match in re.finditer(r"assets/(?:art|svg)/[A-Za-z0-9_./-]+\.(?:png|svg)", text):
        path = ROOT / "assets" / match.group().split("assets/", 1)[1]
        check(path.is_file(), f"Referenced asset missing: {path}")
    constants = (ROOT / "scripts/constants.mjs").read_text(encoding="utf-8")
    for name in EXPECTED_ASSETS:
        if name.startswith("svg/dice/"):
            continue
        check(name in constants, f"Asset absent from theme descriptors: {name}")
    check("svg/dice/" in constants and "getDieSvgPath" in constants, "Dynamic die path resolver missing")

def run_node_checks(scripts: list[Path]) -> None:
    node = shutil.which("node")
    if not node:
        print("NOTE: node was not on PATH; strict JavaScript structure checks ran instead.")
        return
    for path in scripts:
        result = subprocess.run([node, "--check", str(path)], capture_output=True, text=True)
        check(result.returncode == 0, f"node --check failed for {path}:\n{result.stderr}")
    parser_uri = (ROOT / "scripts/roll-parser.mjs").resolve().as_uri()
    program = f"""
      import {{extractRollPresentation}} from {json.dumps(parser_uri)};
      const die = (values, mods) => ({{faces:20,results:values.map(([result,active])=>({{result,active}})),modifiers:mods}});
      const advantage = extractRollPresentation({{rolls:[{{total:27,options:{{advantageMode:1}},dice:[die([[6,false],[20,true]],["kh1"])]}}]}});
      const disadvantage = extractRollPresentation({{rolls:[{{total:4,options:{{advantageMode:-1}},dice:[die([[17,false],[1,true]],["kl1"])]}}]}});
      const droppedCrit = extractRollPresentation({{rolls:[{{total:8,dice:[die([[20,false],[5,true]],["kl1"])]}}]}});
      const mystery = extractRollPresentation({{speakerName:"Secret",rolls:[{{total:999,dice:[die([[20,true]],[])]}}]}},{{mystery:true}});
      if (advantage.advantageState!=="advantage" || advantage.outcomeState!=="critical" || advantage.modifierText!=="+7") throw Error("advantage");
      if (disadvantage.advantageState!=="disadvantage" || disadvantage.outcomeState!=="fumble" || disadvantage.modifierText!=="+3") throw Error("disadvantage");
      if (droppedCrit.outcomeState==="critical") throw Error("discarded critical");
      if (JSON.stringify(mystery).includes("999") || JSON.stringify(mystery).includes("20,true")) throw Error("mystery leak");
    """
    result = subprocess.run([node, "--input-type=module", "-e", program], capture_output=True, text=True)
    check(result.returncode == 0, f"Parser behavior check failed:\n{result.stderr}")
    print(f"PASS: node --check ({len(scripts)} modules) and parser behavior scenarios")

def main() -> None:
    manifest = json.loads((ROOT / "module.json").read_text(encoding="utf-8"))
    check(manifest.get("id") == "fvtt-2d-dice", "Wrong module id")
    check(manifest.get("compatibility") == {
        "minimum": "14", "verified": "14.371", "maximum": "14"}, "Wrong compatibility")
    check(manifest.get("esmodules") == ["scripts/main.mjs"], "Wrong entry module")
    check(manifest.get("styles") == ["styles/dice-2d.css"], "Wrong stylesheet")
    check(manifest.get("socket") is True, "Socket must be enabled")
    for language in manifest.get("languages", []):
        check((ROOT / language["path"]).is_file(), f"Missing locale: {language['path']}")
    check(isinstance(manifest.get("authors"), list) and bool(manifest["authors"]), "Missing authors")
    check(isinstance(manifest.get("url"), str) and manifest["url"].startswith("https://github.com/"), "Invalid repository URL")
    check(isinstance(manifest.get("manifest"), str) and manifest["manifest"].startswith("https://raw.githubusercontent.com/") and manifest["manifest"].endswith("/module.json"), "Invalid Manifest URL")
    check(isinstance(manifest.get("download"), str) and manifest["download"].startswith("https://github.com/") and manifest["download"].endswith("/releases/latest/download/module.zip"), "Invalid download URL")
    repo = manifest["url"].removeprefix("https://github.com/")
    check(manifest["manifest"] == f"https://raw.githubusercontent.com/{repo}/main/module.json", "Manifest repository mismatch")
    check(manifest["download"] == f"https://github.com/{repo}/releases/latest/download/module.zip", "Download repository mismatch")
    workflow = ROOT / ".github/workflows/release.yml"
    check(workflow.is_file(), "Missing release workflow")
    workflow_text = workflow.read_text(encoding="utf-8")
    for marker in ("contents: write", "package_release.py", "module.zip"):
        check(marker in workflow_text, f"Release workflow missing {marker}")
    packager = ROOT / "tools/package_release.py"
    check(packager.is_file(), "Missing release packager")
    ast.parse(packager.read_text(encoding="utf-8"), filename=str(packager))
    for name, marker in (("tools/deploy.ps1", "package_release.py"), ("deploy.bat", "deploy.ps1")):
        path = ROOT / name
        check(path.is_file() and bool(path.read_text(encoding="utf-8").strip()), f"Missing deployment file: {name}")
        check(marker in path.read_text(encoding="utf-8"), f"Deployment file missing {marker}: {name}")
    print("PASS: Foundry v14 manifest and release metadata")
    print("PASS: deployment files and workflow")

    locales = [flattened(json.loads((ROOT / "lang" / name).read_text(encoding="utf-8")))
               for name in ("cn.json", "en.json")]
    check(set(locales[0]) == set(locales[1]), "Locale key sets differ")
    check(all(key.startswith("DICE2D.") for key in locales[0]), "Locale keys must be under DICE2D")
    scripts = sorted((ROOT / "scripts").glob("*.mjs"))
    check(len(scripts) == 7, f"Expected seven JS modules, got {len(scripts)}")
    template = ROOT / "templates/studio.hbs"
    check(template.is_file(), "Missing Studio template")
    referenced = set()
    for path in [*scripts, template]:
        text = path.read_text(encoding="utf-8")
        referenced.update(re.findall(r"(?<![\w.])DICE2D\.[A-Za-z][A-Za-z0-9_.]+", text))
    referenced = {key for key in referenced if not key.endswith(".")}
    missing = referenced - set(locales[0])
    check(not missing, f"Missing localized keys: {sorted(missing)}")
    print(f"PASS: locale parity and {len(referenced)} referenced keys")

    css = ROOT / "styles/dice-2d.css"
    check(css.is_file(), "Missing stylesheet")
    check_assets(scripts, css)
    print("PASS: all 24 PNG/SVG assets and referenced paths")
    check_template(template)
    print("PASS: Studio Handlebars blocks")

    forbidden = (r"\bFormApplication\b", r"(?<!HTML)\brenderChatMessage\s*\(",
                 r"['\"]renderChatMessage['\"]", r"\$\s*\(")
    for path in scripts:
        text = path.read_text(encoding="utf-8")
        for spec in re.findall(r"(?:import|export)\s+(?:[^;]*?\s+from\s+)?[\"'](\.[^\"']+\.mjs)[\"']", text):
            check((path.parent / spec).is_file(), f"Missing relative module: {path} -> {spec}")
        for pattern in forbidden:
            check(not re.search(pattern, text), f"Legacy API found in {path}: {pattern}")
        js_balanced(text, path)
    print(f"PASS: imports, delimiters and legacy API scan ({len(scripts)} modules)")
    run_node_checks(scripts)
    print("PASS: fvtt-2d-dice validation complete")

if __name__ == "__main__":
    try:
        main()
    except (AssertionError, OSError, ValueError, ET.ParseError) as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        raise SystemExit(1) from exc
