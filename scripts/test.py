#!/usr/bin/env python3
"""Check generated copyright markup and llms files."""

from __future__ import annotations

import json
import re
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
    html = re.sub(r"</?(?:ruby|rb|span)\b[^>]*>", "", html, flags=re.I)
    return html.replace("\u200b", "").replace("\u2060", "").replace("\u00a0", " ")


FILTER_LABELS = {
    "all": "すべて",
    "talk": "登壇・講座",
    "write": "執筆・インタビュー",
    "make": "製作",
    "career": "経歴",
    "paper": "論文",
    "patent": "特許",
    "award": "受賞",
    "book": "書籍",
}


def compact_text(html: str) -> str:
    text = re.sub(r"<[^>]+>", "", html)
    text = text.replace("\u200b", "").replace("\u2060", "").replace("\u00a0", "")
    return re.sub(r"\s+", "", text)


def check_filter_count_labels(archive_raw: str, *, require_make: bool = False) -> list[str]:
    errors: list[str] = []
    if "closest('label').textContent" in archive_raw:
        errors.append("archive/index.html: 絞り込みラベルを textContent のまま読んではいけません。")
    if "querySelectorAll('rt, rp')" not in archive_raw and 'querySelectorAll("rt, rp")' not in archive_raw:
        errors.append("archive/index.html: 件数表示の前にルビを除いてください。")
    if "plainText(input.closest('label'))" not in archive_raw:
        errors.append("archive/index.html: 件数表示はルビを除いたラベルを使ってください。")

    found = set(re.findall(r'name="tl-kind" value="([^"]+)"', archive_raw))
    expected_values = set(FILTER_LABELS)
    if not require_make:
        expected_values.discard("make")
    missing = expected_values - found
    extra = found - set(FILTER_LABELS)
    if missing:
        errors.append("archive/index.html: 絞り込みが足りません: " + "、".join(sorted(missing)))
    if extra:
        errors.append("archive/index.html: 想定外の絞り込みがあります: " + "、".join(sorted(extra)))
    if require_make and "make" not in found:
        errors.append("archive/index.html: 製作の項目があるのに絞り込みが出ていません。")

    for value in sorted(found):
        expected = FILTER_LABELS.get(value)
        if not expected:
            continue
        match = re.search(
            rf'<label class="choice"><input type="radio" name="tl-kind" value="{re.escape(value)}"[^>]*>(.*?)</label>',
            archive_raw,
        )
        if not match:
            errors.append(f"archive/index.html: 絞り込み {value} がありません。")
            continue
        visible_label = compact_text(visible(match.group(1)))
        raw_label = compact_text(match.group(1))
        if visible_label != expected:
            errors.append(f"archive/index.html: 絞り込み {value} の表示は {expected} にしてください。")
        if "<rt" in match.group(1) and raw_label == visible_label:
            errors.append(f"archive/index.html: 絞り込み {value} の textContent からルビの読みが消えていません。")
        if value == "talk":
            if "とうだん" not in match.group(1):
                errors.append("archive/index.html: 登壇のルビがありません。")
            if "とうだん" not in raw_label:
                errors.append("archive/index.html: ルビ付きラベルの textContent には読みが含まれます。")
            if visible_label != "登壇・講座":
                errors.append("archive/index.html: 件数表示用の登壇ラベルは 登壇・講座 にしてください。")
    return errors


def check_ruby_layout_css(html: str, page: str) -> list[str]:
    errors: list[str] = []
    required = (
        "scroll-padding-top: var(--nav-offset)",
        "position: sticky",
        "html.mode-ruby .kind-tag",
        "html.mode-ruby .reset-btn",
        "html.mode-ruby .close-btn",
        "padding-top: max(0.5em, 7px)",
        "html.mode-ruby .opt-set legend",
        "html.mode-ruby ruby.ruby-adjacent",
        "margin-inline-start: 4px;",
        "function updateNavOffset()",
        "html:not(.mode-ruby) rt",
        "html:not(.mode-ruby) rp",
        "-webkit-ruby-position: before",
        "ruby-position: over",
        "body { word-break: normal; }",
        "ruby-align: start",
        "html.mode-ruby .settings-panel ruby",
        "display: inline-grid",
        ".opt-set legend",
        "float: left",
    )
    for snippet in required:
        if snippet not in html:
            errors.append(f"{page}: ルビと固定ナビの指定がありません: {snippet}")
    if "display: ruby-text" in html or "display:ruby-text" in html:
        errors.append(f"{page}: ルビ表示に display: ruby-text を使ってはいけません。")
    if page == "index.html" and ("<ruby><rb>関係</rb>" not in html or "<rb>性</rb>" not in html):
        errors.append("index.html: 関係性のルビがありません。")
    if page == "index.html" and "\u2060／<wbr>" not in html:
        errors.append("index.html: 肩書きの「／」は行末に残し、そのあとで改行できるようにしてください。")
    if "ruby + ruby" in html:
        errors.append(f"{page}: テキストを挟んだルビ同士に ruby + ruby の余白を付けないでください。")
    return errors


KANJI_RB_RE = re.compile(r"^[\u3400-\u9fff\u3005\u3006\u30f6]+$")


def check_kanji_only_ruby(html: str, page: str) -> list[str]:
    errors: list[str] = []
    for base in re.findall(r"<rb>(.*?)</rb>", html):
        if not KANJI_RB_RE.fullmatch(base):
            errors.append(f"{page}: ルビの親文字は漢字だけにしてください: {base}")
            break
    if page == "index.html":
        if "<ruby><rb>測</rb><rt" not in html or "<ruby><rb>変</rb><rt" not in html:
            errors.append("index.html: 測る・変えるのルビは漢字だけにしてください。")
        if "<ruby><rb>考</rb><rt" not in html:
            errors.append("index.html: 考えていることのルビは漢字だけにしてください。")
        if "<rb>日本自閉症</rb>" in html or "<rb>日本行動分析学会</rb>" in html:
            errors.append("index.html: 複数の語を1つのルビにまとめないでください。")
    for base in re.findall(r"<rb>(.*?)</rb>", html):
        if len(base) > 2:
            errors.append(f"{page}: ルビの親文字は熟語の最小単位まで分けてください: {base}")
            break
    if "\u2060" in html.replace("\u2060／", ""):
        errors.append(f"{page}: 本文の改行を word joiner で止めないでください。")
    return errors


def check_make_fixture() -> list[str]:
    fixture_path = ROOT / "test" / "fixtures" / "make-event.json"
    events_path = ROOT / "events.json"
    errors: list[str] = []
    original = events_path.read_text(encoding="utf-8")
    try:
        fixture = json.loads(fixture_path.read_text(encoding="utf-8"))
        events = json.loads(original)
        events.insert(0, fixture)
        events_path.write_text(json.dumps(events, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        built = subprocess.run(["npm", "run", "build"], cwd=ROOT, check=False)
        if built.returncode != 0:
            return ["製作のテスト用データでビルドできませんでした。"]
        index = visible((DIST / "index.html").read_text(encoding="utf-8"))
        archive_raw = (DIST / "archive" / "index.html").read_text(encoding="utf-8")
        archive = visible(archive_raw)
        llms_full = (DIST / "llms-full.txt").read_text(encoding="utf-8")
        title = fixture["title"]
        detail = fixture["detail"]
        url = fixture["url"]
        card = (
            r'<li class="rec-item" data-type="make"[^>]*>'
            r'<p class="kind-tag">製作</p>'
            r'<p class="rec-meta"><time datetime="2026-12-01">2026年12月1日</time></p>'
            r'<div class="rec-body"><h[34] class="rec-title">'
            rf'<a href="{re.escape(url)}">{re.escape(title)}</a>'
            r'</h[34]>'
            rf'<p class="rec-sub">{re.escape(detail)}</p></div></li>'
        )
        if not re.search(card, archive):
            errors.append("archive/index.html: 製作のテスト項目が、タグ・日付・GitHubリンク付きタイトル・補足の形で出ていません。")
        if not re.search(card, index):
            errors.append("index.html: 製作のテスト項目が、タグ・日付・GitHubリンク付きタイトル・補足の形で出ていません。")
        if 'name="tl-kind" value="make"' not in archive or ">製作</label>" not in archive:
            errors.append("archive/index.html: 製作の項目があるのに絞り込みが出ていません。")
        errors.extend(check_filter_count_labels(archive_raw, require_make=True))
        expected_llms = f"- 製作 ｜ 2026年12月1日 ｜ [{title}]({url}) — {detail}"
        if expected_llms not in llms_full:
            errors.append("llms-full.txt: 製作のテスト項目が種類、日付、リンク付きタイトル、補足の順で出ていません。")
    finally:
        events_path.write_text(original, encoding="utf-8")
        restored = subprocess.run(["npm", "run", "build"], cwd=ROOT, check=False)
        if restored.returncode != 0:
            errors.append("製作のテストのあと、元のデータでビルドし直せませんでした。")
    return errors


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

    rec_item = (
        r'<li class="rec-item"[^>]*>'
        r'<p class="kind-tag">[^<]+</p>'
        r'<p class="rec-meta(?: rec-meta-empty)?">(?:<span class="plan">予定</span> ｜ )?(?:<time datetime="[^"]+">[^<]*</time>)?</p>'
        r'<div class="rec-body"><h[34] class="rec-title"(?: lang="en")?>(?:<a href="[^"]+">)?[^<]+(?:</a>)?</h[34]>'
        r'(?:<p class="rec-sub">.*?</p>)?</div></li>'
    )
    for name, html in (("index.html", index), ("archive/index.html", archive)):
        items = re.findall(r'<li class="rec-item"[\s\S]*?</li>', html)
        if not items:
            errors.append(f"{name}: 活動の項目がありません。")
        for item in items:
            if not re.fullmatch(rec_item, item):
                errors.append(f"{name}: 活動の1行目は種類、日付、タイトルの順にしてください。")
                break
            if "（Zenn）" in item or "（note）" in item:
                errors.append(f"{name}: 媒体名を日付の横に置かないでください。")
                break
        if 'href="https://zenn.dev/enochan/articles/exocortex-grokbot-update-2026-09"' in html:
            if not re.search(
                r'<h[34] class="rec-title"><a href="https://zenn.dev/enochan/articles/exocortex-grokbot-update-2026-09">',
                html,
            ):
                errors.append(f"{name}: URL はタイトルのリンクにしてください。")
        if name == "index.html":
            if 'href="#main"' not in html or '<main id="main"' not in html:
                errors.append("index.html: スキップリンクの飛び先は main にしてください。")
            header_at = html.find("<header")
            hero_at = html.find('class="band-cobalt hero-band"')
            main_at = html.find('<main id="main"')
            if not (0 <= header_at < hero_at < main_at):
                errors.append("index.html: 導入部はヘッダーのあと、本文の前に置いてください。")
            if '<section class="band-cobalt hero-band" aria-labelledby="hero-title">' not in html:
                errors.append("index.html: 導入部は名前のあるランドマークにしてください。")
            if 'id="hero-title"' not in html:
                errors.append("index.html: 導入部の見出しに hero-title がありません。")
            if '<div class="band-cobalt hero-band">' in html:
                errors.append("index.html: 導入部をランドマークの外に置かないでください。")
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
    if "研修 ｜ 2026年11月27日 ｜ 福祉事業所のAI導入と活用セミナー — 神奈川県後援" not in llms_full:
        errors.append("llms-full.txt: 活動は種類、日付、タイトル、補足の順にしてください。")
    if "[AIエージェントと共有する「外脳」の2026年9月アップデート——ManusからGrokBotへ](https://zenn.dev/enochan/articles/exocortex-grokbot-update-2026-09) — Zenn" not in llms_full:
        errors.append("llms-full.txt: 執筆はタイトルをリンクにし、媒体は補足にしてください。")
    if "論文 ｜ 2025 ｜ Comprehensive search for assessment indicators that influence the level of handwriting difficulties among children in educational settings. — Scientific Reports ｜ 共著 ｜ 査読あり" not in llms_full:
        errors.append("llms-full.txt: 論文は掲載先、著者、査読の順にしてください。")
    if "特許 ｜ 発達特性検査システム、発達特性検査方法、サーバ装置、及びプログラム — 特許7706589 ｜ 野田遥、榎本大貴、山下修平" not in llms_full:
        errors.append("llms-full.txt: 特許は番号を日付の位置に置かず、補足にしてください。")

    for name, text in (("llms.txt", llms), ("llms-full.txt", llms_full)):
        if "お問い合わせ" in text or "FormSubmit" in text:
            errors.append(f"{name}: 問い合わせフォームの内容があります。")
        if "榎本大貴" not in text:
            errors.append(f"{name}: 日本語が読める UTF-8 になっていません。")

    if "/llms-full.txt" not in headers or "text/plain; charset=utf-8" not in headers:
        errors.append("_headers: llms-full.txt の Content-Type がありません。")

    if 'name="tl-kind" value="make"' in archive:
        errors.append("archive/index.html: 製作の項目がないのに絞り込みが出ています。")
    if "テスト用の製作物（例）" in index or "テスト用の製作物（例）" in archive or "テスト用の製作物（例）" in llms_full:
        errors.append("サイトデータにテスト用の製作項目が入っています。")

    index_raw = (DIST / "index.html").read_text(encoding="utf-8")
    errors.extend(check_ruby_layout_css(index_raw, "index.html"))
    archive_raw = (DIST / "archive" / "index.html").read_text(encoding="utf-8")
    errors.extend(check_ruby_layout_css(archive_raw, "archive/index.html"))
    privacy_raw = (DIST / "privacy" / "index.html").read_text(encoding="utf-8")
    errors.extend(check_ruby_layout_css(privacy_raw, "privacy/index.html"))
    errors.extend(check_kanji_only_ruby(index_raw, "index.html"))
    errors.extend(check_kanji_only_ruby(archive_raw, "archive/index.html"))
    errors.extend(check_kanji_only_ruby(privacy_raw, "privacy/index.html"))
    errors.extend(check_filter_count_labels(archive_raw))

    fixture_errors = check_make_fixture()
    errors.extend(fixture_errors)

    if errors:
        print("テスト失敗:")
        for error in errors:
            print("- " + error)
        return 1
    print("テストOK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
