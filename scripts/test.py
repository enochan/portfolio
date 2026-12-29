#!/usr/bin/env python3
"""Check generated copyright markup and llms files."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
COPYRIGHT = "© 榎本大貴 / Daiki Enomoto 2026"
SITE_URL = "https://denomoto.ai/"


def visible(html: str) -> str:
    import re
    html = re.sub(r"<rt\b[^>]*>.*?</rt>", "", html, flags=re.I | re.S)
    html = re.sub(r"<rp\b[^>]*>.*?</rp>", "", html, flags=re.I | re.S)
    html = re.sub(r"</?(?:ruby|rb)\b[^>]*>", "", html, flags=re.I)
    return html.replace("\u200b", "").replace("\u2060", "").replace("\u00a0", " ")


def main() -> int:
    built = subprocess.run(["npm", "run", "build"], cwd=ROOT, check=False)
    if built.returncode != 0:
        print("テスト失敗: ビルドできませんでした。")
        return 1

    errors: list[str] = []
    index = visible((DIST / "index.html").read_text(encoding="utf-8"))
    archive = visible((DIST / "archive" / "index.html").read_text(encoding="utf-8"))
    llms = (DIST / "llms.txt").read_text(encoding="utf-8")
    llms_full = (DIST / "llms-full.txt").read_text(encoding="utf-8")
    headers = (DIST / "_headers").read_text(encoding="utf-8")

    for name, html in (("index.html", index), ("archive/index.html", archive)):
        if COPYRIGHT not in html:
            errors.append(f"{name}: コピーライト表記がありません。")
        if "©️" in html:
            errors.append(f"{name}: 絵文字のコピーライト記号があります。")
        if "<footer" not in html:
            errors.append(f"{name}: フッターがありません。")

    if not llms.startswith("# 榎本大貴\n"):
        errors.append("llms.txt: H1 が名前ではありません。")
    if "\n> " not in llms.split("##", 1)[0]:
        errors.append("llms.txt: 要約の引用がありません。")
    for href in (SITE_URL, SITE_URL + "archive/", SITE_URL + "llms-full.txt", SITE_URL + "events.json", SITE_URL + "works.json"):
        if f"]({href})" not in llms:
            errors.append(f"llms.txt: {href} へのリンクがありません。")
    if "https://researchmap.jp/denomoto" not in llms:
        errors.append("llms.txt: researchmap がありません。")

    if "執行役員" not in llms_full or "関心のある分野" not in llms_full:
        errors.append("llms-full.txt: プロフィールか関心のある分野がありません。")
    if "福祉事業所のAI導入と活用セミナー" not in llms_full:
        errors.append("llms-full.txt: 活動の全件がありません。")
    if "特許7706589" not in llms_full:
        errors.append("llms-full.txt: 研究業績の全件がありません。")

    for name, text in (("llms.txt", llms), ("llms-full.txt", llms_full)):
        if "お問い合わせ" in text or "FormSubmit" in text:
            errors.append(f"{name}: 問い合わせフォームの内容があります。")
        if "榎本大貴" not in text:
            errors.append(f"{name}: 日本語が読める UTF-8 になっていません。")

    if "/llms-full.txt" not in headers or "text/plain; charset=utf-8" not in headers:
        errors.append("_headers: llms-full.txt の Content-Type がありません。")

    if errors:
        print("テスト失敗:")
        for error in errors:
            print("- " + error)
        return 1
    print("テストOK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
