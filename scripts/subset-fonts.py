#!/usr/bin/env python3
"""Check the shipped subsets, extending them from verified OFL releases when needed."""
import hashlib
import io
import os
import re
import subprocess
import sys
import zipfile
from html.parser import HTMLParser
from pathlib import Path

try:
    import brotli
    from fontTools import subset
    from fontTools.ttLib import TTFont
except ImportError:
    os.execvp("uv", ["uv", "run", "--no-project", "--with", "fonttools==4.69.1",
                     "--with", "brotli==1.2.1", "python", __file__])

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "fonts" / "src"
BASE = ROOT / "public" / "fonts"
OUT = ROOT / "dist" / "fonts"
SOURCE = (BASE / "SOURCE.txt").read_text()
DIGESTS = dict(zip(re.findall(r"BIZUDP\w+-\w+\.ttf", SOURCE), re.findall(r"\b[a-f0-9]{64}\b", SOURCE)))


class Characters(HTMLParser):
    def __init__(self):
        super().__init__()
        self.body = set(range(32, 127))
        self.previews = {"gothic": set(), "mincho": set()}
        self.label = None
        self.ignore = False

    def handle_starttag(self, tag, attrs):
        if tag in ("style", "script", "head"):
            self.ignore = True
        if tag == "input" and dict(attrs).get("name") == "font":
            self.label = dict(attrs)["value"]

    def handle_endtag(self, tag):
        if tag in ("style", "script", "head"):
            self.ignore = False
        if tag == "label":
            self.label = None

    def handle_data(self, data):
        if self.ignore:
            return
        codes = {ord(c) for c in data if c >= " " and c not in "\u200b\u2060\xa0"}
        self.body.update(codes)
        if self.label in self.previews:
            self.previews[self.label].update(codes)


def original(family, version, weight):
    name = f"BIZUDP{family.title()}-{weight.title()}.ttf"
    target = SRC / name
    if target.exists():
        data = target.read_bytes()
    else:
        repo = "morisawa-biz-ud-" + family
        url = f"https://github.com/googlefonts/{repo}/releases/download/{version}/{repo}-fonts.zip"
        archive = subprocess.check_output(["curl", "-fsSL", "--retry", "2", url])
        with zipfile.ZipFile(io.BytesIO(archive)) as files:
            data = files.read(f"{repo}-fonts/fonts/ttf/{name}")
    if hashlib.sha256(data).hexdigest() != DIGESTS[name]:
        raise ValueError(f"{name}: SHA-256 mismatch")
    if not target.exists():
        SRC.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    return TTFont(io.BytesIO(data), recalcTimestamp=False)


def subset_bytes(base, required):
    family, style, version = re.fullmatch(r"biz-udp(gothic|mincho)-(\w+)\.(v[\d.]+)\.woff2", base.name).groups()
    previous = set(TTFont(base).getBestCmap())
    if required <= previous:
        return base.read_bytes()
    print(base.name, "不足文字", "".join(map(chr, sorted(required - previous))))
    font = original(family, version, "bold" if style == "preview" else style)
    unsupported = required - set(font.getBestCmap())
    if unsupported:
        raise ValueError(f"{family}: 元フォントにない文字 " + "".join(map(chr, sorted(unsupported))))
    options = subset.Options()
    options.layout_features = ["*"]
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=required if style == "preview" else previous | required)
    subsetter.subset(font)
    font.flavor = "woff2"
    buffer = io.BytesIO()
    font.save(buffer)
    buffer.seek(0)
    if not required <= set(TTFont(buffer).getBestCmap()):
        raise ValueError(f"{base.name}: 生成後の文字不足")
    return buffer.getvalue()


def main():
    OUT.mkdir(exist_ok=True)
    pages = {p: p.read_text() for p in (ROOT / "dist").rglob("*.html")}
    chars = Characters()
    for html in pages.values():
        chars.feed(html)
    # 実行時に表示されるエラー文と件数表示も対象にする。
    for file in (ROOT / "src").glob("*.js"):
        chars.body.update(map(ord, re.findall(r"[ぁ-ヿ一-鿿]", file.read_text())))
    names = {}
    for base in BASE.glob("*.woff2"):
        required = chars.body
        if "-preview." in base.name:
            required = chars.previews["gothic" if "gothic" in base.name else "mincho"]
            if not required:
                raise ValueError("フォント見本がありません")
        data = subset_bytes(base, required)
        digest = hashlib.sha256(data).hexdigest()[:12]
        names[base.name] = f"{base.stem}.{digest}.woff2"
        (OUT / names[base.name]).write_bytes(data)
    for p in BASE.glob("*.txt"):
        (OUT / p.name).write_bytes(p.read_bytes())
    for page, html in pages.items():
        for old, new in names.items():
            html = html.replace("/fonts/" + old, "/fonts/" + new)
        page.write_text(html)


if __name__ == "__main__":
    main()
