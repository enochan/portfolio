#!/usr/bin/env python3
"""Subset official BIZ UD fonts to WOFF2 for self-hosting."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "fonts" / "src"
OUT = ROOT / "public" / "fonts"

FONTS = [
    ("BIZUDPGothic-Regular.ttf", "biz-udpgothic-regular.v1.051.woff2"),
    ("BIZUDPGothic-Bold.ttf", "biz-udpgothic-bold.v1.051.woff2"),
    ("BIZUDPMincho-Regular.ttf", "biz-udpmincho-regular.v1.06.woff2"),
    ("BIZUDPMincho-Bold.ttf", "biz-udpmincho-bold.v1.06.woff2"),
]

# 表示設定の見本は、本文用の太字からラベルとルビだけを取り出す。
PREVIEWS = {
    "biz-udpgothic-bold.v1.051.woff2": "BIZ UDPゴシック",
    "biz-udpmincho-bold.v1.06.woff2": "BIZ UDP明朝みんちょう",
}


def subset_previews(pyftsubset: str) -> None:
    for filename, text in PREVIEWS.items():
        dest = OUT / filename.replace("-bold.", "-preview.")
        subprocess.run([
            pyftsubset, str(OUT / filename), f"--output-file={dest}",
            "--flavor=woff2", f"--text={text}", "--layout-features=*",
        ], check=True)
        print(f"{dest.name}: {dest.stat().st_size} bytes")


def charset() -> str:
    chars = set()
    for path in [
        ROOT / "data" / "site.json",
        ROOT / "data" / "easy-ja.json",
        ROOT / "data" / "ruby-dict.json",
        ROOT / "events.json",
        ROOT / "works.json",
        ROOT / "src" / "index.template.html",
        ROOT / "src" / "archive.template.html",
        ROOT / "src" / "privacy.template.html",
        ROOT / "src" / "display-settings.js",
        ROOT / "README.md",
    ]:
        chars.update(path.read_text(encoding="utf-8"))
    chars.update(chr(c) for c in range(0x20, 0x7F))
    chars.update(chr(c) for c in range(0x3040, 0x3100))
    chars.update("、。・「」『』（）〜ー－—…※©×／｜")
    chars.discard("\n")
    chars.discard("\r")
    chars.discard("\t")
    return "".join(sorted(chars))


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    local = Path.home() / ".local" / "bin" / "pyftsubset"
    pyftsubset = str(local) if local.exists() else "pyftsubset"
    if sys.argv[1:] == ["--previews-only"]:
        subset_previews(pyftsubset)
        return 0
    text = charset()
    text_file = ROOT / "fonts" / "subset-chars.txt"
    text_file.parent.mkdir(parents=True, exist_ok=True)
    text_file.write_text(text, encoding="utf-8")
    for src_name, out_name in FONTS:
        src = SRC / src_name
        dest = OUT / out_name
        if not src.is_file():
            print(f"missing {src}", file=sys.stderr)
            return 1
        cmd = [
            pyftsubset,
            str(src),
            f"--output-file={dest}",
            "--flavor=woff2",
            f"--text-file={text_file}",
            "--layout-features=*",
            "--glyph-names",
            "--symbol-cmap",
            "--legacy-cmap",
            "--notdef-glyph",
            "--notdef-outline",
            "--recommended-glyphs",
            "--name-IDs=*",
            "--name-legacy",
            "--name-languages=*",
        ]
        subprocess.run(cmd, check=True)
        print(f"{out_name}: {dest.stat().st_size} bytes")
    subset_previews(pyftsubset)
    return 0


if __name__ == "__main__":
    sys.exit(main())
