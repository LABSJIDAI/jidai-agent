#!/usr/bin/env python3
"""Looks for the names of what this came from, in the source or in a built app: python3 brand/identity.py [FOLDER]

They may stand where a licence wants them, where the origin is told, and where somebody else's package is asked for by its name.
"""
import json, re, struct, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
AT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT
# "openWorkspaceFile" and the like are other words.
NAME = re.compile(rb"OpenWork(?![a-z])|openwork(?!space|bench)|OPENWORK|different-?ai\b|openworklabs"
                  rb"|benjaminshafii|reachjalil|yomgui|jidai-labs|npx -y jidai|\bowc-|(?<![\w-])ee/(?:apps|packages|LICENSE)", re.S)
# Not "noopEncoder", and not what looks like a word in the middle of a program.
ENGINE = re.compile(rb"(?<![A-Za-z])(?:opencode|open-code|OPENCODE)|Open ?[cC]ode(?!r)|(?i:\banomaly(?:co)?\b|\banoma\.ly)")
# What others go by: the packages its makers publish and what is in them, the headers these send, the pieces that keep their notice.
THEIRS = re.compile(rb"@opencode(?:-ai|__codemode)?\b|createOpencodeClient|\bOpencodeClient\b|x-opencode-|anomalyco/opencode|// theirs"
                    rb"|https://opencode\.ai/config\.json|\"JIDAI_\", ?\"OPENCODE_\"", re.I)
TOLD = re.compile(r"(^|/)(LICENSE|LICENCES\.txt|LICENSES/|README\.md|SECURITY\.md|docs/|NOTICE$|packages/codemode/[A-Z]+\.md|brand/identity\.py"
                  r"|apps/desktop/scripts/licences\.mjs|pnpm-lock\.yaml|patches/)")
# The engine has a guard of its own (app/identity.py in jidai-code), and packages bring their own texts.
ELSEWHERE = re.compile(r"(^|/)(sidecars/jidai-engine|node_modules/)")


def inside(file):
    """The files that Electron packs into one."""
    with open(file, "rb") as f:
        _, size, _, length = struct.unpack("<4I", f.read(16))
        index, start = json.loads(f.read(length)), 8 + size
        def walk(node, path):
            for name, entry in node.get("files", {}).items():
                here = f"{path}/{name}"
                if "files" in entry: yield from walk(entry, here)
                elif "offset" in entry: yield here, start + int(entry["offset"]), entry["size"]
        for name, at, n in list(walk(index, "")):
            f.seek(at); yield name, f.read(n)


def files():
    if AT == ROOT:
        said = subprocess.run(["git", "ls-files", "-co", "--exclude-standard"], cwd=ROOT, capture_output=True, text=True, check=True).stdout
        every = [ROOT / name for name in sorted(said.split("\n")) if name]
    else: every = sorted(AT.rglob("*"))
    for file in every:
        name = str(file.relative_to(AT))
        if not file.is_file() or file.is_symlink(): continue
        yield name, name.encode()
        if file.suffix == ".asar": yield from ((f"{name}{inner}", data) for inner, data in inside(file))
        else: yield name, file.read_bytes()


found = 0
for name, data in files():
    if TOLD.search(name): continue
    hit = NAME.search(data)
    # The notice itself goes along with the app, as its licence asks.
    if hit and (b"Copyright (c) 2026 Different AI" in data or b"Licensed under MIT" in data): hit = None
    if not hit and not ELSEWHERE.search(name):
        for line in data.split(b"\n"):
            if b"// theirs" in line: continue
            hit = ENGINE.search(THEIRS.sub(lambda m: b" " * len(m[0]), line))
            if hit: data = line; break
    if not hit: continue
    said = data[max(0, hit.start() - 60):hit.end() + 60].decode("utf8", "replace").replace("\n", " ")
    print(f"{name}: …{said}…"); found += 1
print("Nothing of the old names." if not found else f"{found} places")
sys.exit(bool(found))
