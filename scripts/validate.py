#!/usr/bin/env python3
"""Validate site data and the generated public files."""

from __future__ import annotations

import datetime as dt
import hashlib
from html import unescape
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"

EVENT_TYPES = {"talk", "write", "career", "make"}
EVENT_REQUIRED = {"date", "type", "label", "title"}
EVENT_ALLOWED = EVENT_REQUIRED | {"detail", "media", "url", "dateLabel"}

WORK_TYPES = {"paper", "patent", "award", "book"}
WORK_REQUIRED = {"type", "title"}
WORK_ALLOWED = WORK_REQUIRED | {
    "year",
    "number",
    "venue",
    "people",
    "reviewed",
    "work",
    "note",
    "lang",
    "featured",
}

PUBLIC_FILES = {
    "index.html",
    "llms.txt",
    "llms-full.txt",
    "events.json",
    "works.json",
    "favicon.ico",
    "apple-touch-icon.png",
    "_headers",
}
PUBLIC_DIRS = {"archive", "logos", "privacy", "fonts"}
FONT_FILES = {
    "biz-udpgothic-preview.v1.051.woff2",
    "biz-udpmincho-preview.v1.06.woff2",
    "biz-udpgothic-regular.v1.051.woff2",
    "biz-udpgothic-bold.v1.051.woff2",
    "biz-udpmincho-regular.v1.06.woff2",
    "biz-udpmincho-bold.v1.06.woff2",
    "OFL-BIZ-UDGothic.txt",
    "OFL-BIZ-UDMincho.txt",
    "SOURCE.txt",
}
LOGO_FILES = {
    "x-glyph-white.png",
    "note-glyph-white.png",
    "zenn-glyph-white.png",
    "instagram-glyph-white.png",
    "facebook-glyph-white.png",
    "youtube-glyph-white.png",
    "linkedin-glyph-white.png",
}

SITE_URL = "https://denomoto.ai/"
COPYRIGHT = "© 榎本大貴 / Daiki Enomoto 2026"
PHOTO_NAME = re.compile(r"^[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$", re.IGNORECASE)
EMAIL_RE = re.compile(r"[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}", re.IGNORECASE)
PHONE_RE = re.compile(r"(?:\+81|0)\d{1,4}-\d{1,4}-\d{3,4}")


def strip_ruby(html: str) -> str:
    html = re.sub(r"<rt\b[^>]*>.*?</rt>", "", html, flags=re.I | re.S)
    html = re.sub(r"<rp\b[^>]*>.*?</rp>", "", html, flags=re.I | re.S)
    html = re.sub(r"</?(?:ruby|rb)\b[^>]*>", "", html, flags=re.I)
    pattern = re.compile(r'<span class="(?:kana-keep|keep-tail|phrase-keep|link-text)">(.*?)</span>', flags=re.I | re.S)
    previous = None
    while previous != html:
        previous = html
        html = pattern.sub(r"\1", html)
    return html


def photo_src(site: object) -> str:
    if not isinstance(site, dict):
        return ""
    photo = site.get("photo")
    if not isinstance(photo, dict):
        return ""
    src = photo.get("src")
    return src.strip() if isinstance(src, str) else ""


def is_non_empty_str(value: object) -> bool:
    return isinstance(value, str) and bool(value.strip())


def is_valid_http_url(value: object) -> bool:
    if not isinstance(value, str) or not value.strip():
        return False
    parsed = urlparse(value)
    return parsed.scheme in {"http", "https"} and bool(parsed.netloc)


def is_valid_event_date(value: object, event_type: object) -> bool:
    if not isinstance(value, str):
        return False
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        try:
            dt.date.fromisoformat(value)
            return True
        except ValueError:
            return False
    if event_type == "career" and re.fullmatch(r"\d{4}-\d{2}", value):
        year, month = value.split("-")
        return 1 <= int(month) <= 12 and 1 <= int(year) <= 9999
    return False


def load_json(path: Path, errors: list[str]) -> object | None:
    if not path.exists():
        errors.append(f"{path.relative_to(ROOT)}: ファイルが見つかりません。")
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        errors.append(
            f"{path.name}: JSON の構文エラー（{exc.lineno}行目 {exc.colno}列目: {exc.msg}）。"
        )
        return None


def validate_events(data: object, errors: list[str]) -> None:
    if not isinstance(data, list):
        errors.append("events.json: トップレベルは配列にしてください。")
        return
    seen: set[tuple[str, str]] = set()
    for idx, item in enumerate(data):
        prefix = f"events.json[{idx}]"
        if not isinstance(item, dict):
            errors.append(f"{prefix}: オブジェクトで記述してください。")
            continue
        unknown = sorted(set(item) - EVENT_ALLOWED)
        if unknown:
            errors.append(f"{prefix}: 未定義のキー {unknown} があります。")
        for key in sorted(EVENT_REQUIRED):
            if key not in item:
                errors.append(f"{prefix}: 必須キー `{key}` がありません。")
        event_type = item.get("type")
        if "type" in item and event_type not in EVENT_TYPES:
            errors.append(f"{prefix}.type: talk / write / career / make のいずれかを指定してください。")
        if "date" in item and not is_valid_event_date(item.get("date"), event_type):
            errors.append(
                f"{prefix}.date: 登壇・執筆・製作は YYYY-MM-DD、経歴は YYYY-MM または YYYY-MM-DD の実在する日付にしてください。"
            )
        for key in ("label", "title"):
            if key in item and not is_non_empty_str(item[key]):
                errors.append(f"{prefix}.{key}: 空でない文字列で指定してください。")
        for key in ("detail", "media", "dateLabel"):
            if key in item and not is_non_empty_str(item[key]):
                errors.append(f"{prefix}.{key}: 空の値は入れず、使わない場合はキーごと省略してください。")
        if "url" in item and not is_valid_http_url(item["url"]):
            errors.append(f"{prefix}.url: http または https の URL を指定してください。")
        title = item.get("title")
        date = item.get("date")
        if is_non_empty_str(title) and isinstance(date, str):
            key = (date, title.strip())
            if key in seen:
                errors.append(f"{prefix}: 同じ日付と題名の項目が重複しています。")
            seen.add(key)


def validate_works(data: object, errors: list[str]) -> None:
    if not isinstance(data, list):
        errors.append("works.json: トップレベルは配列にしてください。")
        return
    seen: set[str] = set()
    for idx, item in enumerate(data):
        prefix = f"works.json[{idx}]"
        if not isinstance(item, dict):
            errors.append(f"{prefix}: オブジェクトで記述してください。")
            continue
        unknown = sorted(set(item) - WORK_ALLOWED)
        if unknown:
            errors.append(f"{prefix}: 未定義のキー {unknown} があります。")
        for key in sorted(WORK_REQUIRED):
            if key not in item:
                errors.append(f"{prefix}: 必須キー `{key}` がありません。")
        work_type = item.get("type")
        if "type" in item and work_type not in WORK_TYPES:
            errors.append(f"{prefix}.type: paper / patent / award / book のいずれかを指定してください。")
        if "title" in item and not is_non_empty_str(item["title"]):
            errors.append(f"{prefix}.title: 空でない文字列で指定してください。")
        if work_type == "patent":
            if not is_non_empty_str(item.get("number")):
                errors.append(f"{prefix}.number: 特許には番号が必要です。")
        elif work_type in WORK_TYPES:
            year = item.get("year")
            if not (isinstance(year, str) and re.fullmatch(r"\d{4}", year)):
                errors.append(f"{prefix}.year: 4桁の年を文字列で指定してください。")
        for key in ("venue", "people", "work", "note", "number", "lang"):
            if key in item and not is_non_empty_str(item[key]):
                errors.append(f"{prefix}.{key}: 空の値は入れず、使わない場合はキーごと省略してください。")
        if "reviewed" in item and not isinstance(item["reviewed"], bool):
            errors.append(f"{prefix}.reviewed: true または false で指定してください。")
        if "featured" in item and not isinstance(item["featured"], bool):
            errors.append(f"{prefix}.featured: true または false で指定してください。")
        title = item.get("title")
        if is_non_empty_str(title):
            if title.strip() in seen:
                errors.append(f"{prefix}: 同じ題名の業績が重複しています。")
            seen.add(title.strip())


def validate_site(data: object, works: object, errors: list[str]) -> None:
    if not isinstance(data, dict):
        errors.append("data/site.json: オブジェクトにしてください。")
        return
    if data.get("siteUrl") != SITE_URL:
        errors.append(f"data/site.json: siteUrl は {SITE_URL} にしてください。")
    if data.get("title") != "榎本大貴":
        errors.append("data/site.json: title は 榎本大貴 にしてください。")
    photo = data.get("photo")
    if photo is None:
        pass
    elif not isinstance(photo, dict):
        errors.append("data/site.json: photo は src と alt を持つオブジェクトにしてください。")
    else:
        unknown = sorted(set(photo) - {"src", "alt"})
        if unknown:
            errors.append(f"data/site.json: photo に未定義のキー {unknown} があります。")
        src = photo.get("src", "")
        alt = photo.get("alt", "")
        if src in ("", None) and alt in ("", None):
            pass
        elif not isinstance(src, str) or not src.strip():
            errors.append("data/site.json: 顔写真を出すときは photo.src にファイル名を書いてください。")
        elif not PHOTO_NAME.fullmatch(src.strip()):
            errors.append("data/site.json: photo.src は public/ 内の jpg / jpeg / png / webp のファイル名にしてください。")
        elif not is_non_empty_str(alt):
            errors.append("data/site.json: 顔写真を出すときは photo.alt に代替テキストを書いてください。")
        elif not (ROOT / "public" / src.strip()).is_file():
            errors.append(f"data/site.json: 顔写真のファイルがありません: public/{src.strip()}")
    for key in (
        "title",
        "description",
        "name",
        "visionLead",
        "visionRest",
        "definition",
        "career",
        "currentRoleTitle",
        "worksIntro",
        "worksGuide",
        "societies",
        "practiceOutside",
        "presentationsUrl",
        "researchmapUrl",
    ):
        if not is_non_empty_str(data.get(key)):
            errors.append(f"data/site.json: `{key}` が空です。")
    for key in ("presentationsUrl", "researchmapUrl"):
        if key in data and not is_valid_http_url(data.get(key)):
            errors.append(f"data/site.json: `{key}` は http または https の URL にしてください。")
    for key in ("roleLines", "currentRoleItems", "education", "practice"):
        value = data.get(key)
        if not isinstance(value, list) or not value or not all(is_non_empty_str(item) for item in value):
            errors.append(f"data/site.json: `{key}` は空でない文字列の配列にしてください。")
    statement = data.get("statement", [])
    if not isinstance(statement, list) or not all(is_non_empty_str(item) for item in statement):
        errors.append("data/site.json: `statement` は空でない文字列の配列にしてください。")
    layers = data.get("layers")
    if not isinstance(layers, list) or len(layers) != 3:
        errors.append("data/site.json: layers は3件にしてください。")
    else:
        for idx, layer in enumerate(layers):
            if not isinstance(layer, dict) or not is_non_empty_str(layer.get("title")) or not is_non_empty_str(layer.get("body")):
                errors.append(f"data/site.json: layers[{idx}] に title と body が必要です。")
    links = data.get("links")
    if not isinstance(links, list) or not links:
        errors.append("data/site.json: links が空です。")
    else:
        for idx, link in enumerate(links):
            if not isinstance(link, dict) or not is_non_empty_str(link.get("label")) or not is_valid_http_url(link.get("url")):
                errors.append(f"data/site.json: links[{idx}] に label と URL が必要です。")
    themes = data.get("themes")
    expected_themes = ["アクセシビリティ", "AI", "障害福祉", "読書・勉強", "公衆衛生", "品質マネジメント", "手話", "支援"]
    if themes != expected_themes:
        errors.append("data/site.json: themes は アクセシビリティ、AI、障害福祉、読書・勉強、公衆衛生、品質マネジメント、手話、支援 の順にしてください。")
    hero_links = data.get("heroLinks")
    link_labels = {
        link.get("label")
        for link in (links if isinstance(links, list) else [])
        if isinstance(link, dict) and is_non_empty_str(link.get("label"))
    }
    if not isinstance(hero_links, list) or not hero_links:
        errors.append("data/site.json: heroLinks が空です。")
    else:
        for idx, link in enumerate(hero_links):
            if not is_non_empty_str(link):
                errors.append(f"data/site.json: heroLinks[{idx}] は links の label にしてください。")
            elif link not in link_labels:
                errors.append(f"data/site.json: heroLinks[{idx}] の {link} が links にありません。")
            elif isinstance(link, dict):
                errors.append(f"data/site.json: heroLinks[{idx}] に URL を重ねて書かないでください。")
    if isinstance(links, list):
        for idx, link in enumerate(links):
            if isinstance(link, dict) and isinstance(link.get("url"), str) and "m.facebook.com" in link["url"]:
                errors.append(f"data/site.json: links[{idx}] の Facebook は www.facebook.com にしてください。")
    for key, fields in (
        ("projects", ("title", "body", "linkLabel", "url")),
        ("products", ("name", "role", "description")),
        ("recommendedBooks", ("title",)),
        ("apps", ("name", "url")),
    ):
        value = data.get(key)
        if not isinstance(value, list):
            errors.append(f"data/site.json: `{key}` は配列にしてください。空なら欄を出しません。")
            continue
        for idx, item in enumerate(value):
            if not isinstance(item, dict):
                errors.append(f"data/site.json: {key}[{idx}] はオブジェクトにしてください。")
                continue
            for field in fields:
                if field == "url":
                    if not is_valid_http_url(item.get(field)):
                        errors.append(f"data/site.json: {key}[{idx}].url は http または https の URL にしてください。")
                elif not is_non_empty_str(item.get(field)):
                    errors.append(f"data/site.json: {key}[{idx}].{field} が空です。")
    llms = data.get("llms")
    if not isinstance(llms, dict):
        errors.append("data/site.json: llms がありません。")
    else:
        for key, value in llms.items():
            if not is_non_empty_str(value):
                errors.append(f"data/site.json: llms.{key} が空です。")
    if isinstance(works, list):
        patents = sum(1 for item in works if isinstance(item, dict) and item.get("type") == "patent")
        intro = data.get("worksIntro", "")
        patent_line = ""
        if isinstance(llms, dict):
            patent_line = str(llms.get("patents", ""))
        for label, text in (("worksIntro", intro), ("llms.patents", patent_line)):
            match = re.search(r"(\d+)件", str(text))
            if match and int(match.group(1)) != patents:
                errors.append(
                    f"data/site.json: {label} の件数 {match.group(1)} と works.json の特許 {patents} 件が一致しません。"
                )


def validate_dist(site: object, events: object, works: object, errors: list[str]) -> None:
    if not DIST.is_dir():
        errors.append("dist/: 先に npm run build を実行してください。")
        return
    names = {path.name for path in DIST.iterdir() if path.is_file()}
    dirs = {path.name for path in DIST.iterdir() if path.is_dir()}
    allowed = set(PUBLIC_FILES)
    src = photo_src(site)
    if src:
        allowed.add(src)
        webp = re.sub(r"\.(jpg|jpeg|png)$", ".webp", src, flags=re.IGNORECASE)
        if webp != src and (DIST / webp).is_file():
            allowed.add(webp)
    extra = sorted(names - allowed)
    missing = sorted(allowed - names)
    extra_dirs = sorted(dirs - PUBLIC_DIRS)
    missing_dirs = sorted(PUBLIC_DIRS - dirs)
    if extra:
        errors.append(f"dist/: 公開しないファイルがあります: {extra}")
    if missing:
        errors.append(f"dist/: 必要なファイルがありません: {missing}")
    if extra_dirs:
        errors.append(f"dist/: 公開しないディレクトリがあります: {extra_dirs}")
    if missing_dirs:
        errors.append(f"dist/: 必要なディレクトリがありません: {missing_dirs}")
    logo_dir = DIST / "logos"
    if logo_dir.is_dir():
        logo_names = {path.name for path in logo_dir.iterdir() if path.is_file()}
        logo_extra = sorted(logo_names - LOGO_FILES)
        logo_missing = sorted(LOGO_FILES - logo_names)
        if logo_extra:
            errors.append(f"dist/logos/: 公開しないファイルがあります: {logo_extra}")
        if logo_missing:
            errors.append(f"dist/logos/: 必要なファイルがありません: {logo_missing}")
        if any(path.is_dir() for path in logo_dir.iterdir()):
            errors.append("dist/logos/: 公開しないディレクトリがあります。")
    font_dir = DIST / "fonts"
    if font_dir.is_dir():
        font_names = set()
        for path in font_dir.iterdir():
            if not path.is_file():
                continue
            if path.suffix == ".woff2":
                digest = hashlib.sha256(path.read_bytes()).hexdigest()[:12]
                name = path.name.removesuffix(f".{digest}.woff2") + ".woff2"
                if name in font_names:
                    errors.append(f"dist/fonts/: 重複 {name}")
                for page in DIST.rglob("*.html"):
                    if "/fonts/" + path.name not in page.read_text(encoding="utf-8"):
                        errors.append(f"{page}: フォント参照がありません: {path.name}")
                font_names.add(name)
            else:
                font_names.add(path.name)
        font_extra = sorted(font_names - FONT_FILES)
        font_missing = sorted(FONT_FILES - font_names)
        if font_extra:
            errors.append(f"dist/fonts/: 公開しないファイルがあります: {font_extra}")
        if font_missing:
            errors.append(f"dist/fonts/: 必要なファイルがありません: {font_missing}")
        if any(path.is_dir() for path in font_dir.iterdir()):
            errors.append("dist/fonts/: 公開しないディレクトリがあります。")
    archive_path = DIST / "archive" / "index.html"
    if not archive_path.exists():
        errors.append("dist/archive/index.html: 全件ページがありません。")
    html_path = DIST / "index.html"
    llms_path = DIST / "llms.txt"
    llms_full_path = DIST / "llms-full.txt"
    if not html_path.exists() or not llms_path.exists() or not llms_full_path.exists():
        if not llms_full_path.exists():
            errors.append("dist/llms-full.txt: ファイルがありません。")
        return
    html = strip_ruby(html_path.read_text(encoding="utf-8")).replace("\u200b", "").replace("\u2060", "").replace("\u00a0", " ")
    html_text = unescape(re.sub(r"<[^>]+>", "", html))
    llms = llms_path.read_text(encoding="utf-8")
    llms_full = llms_full_path.read_text(encoding="utf-8")
    if "{{" in html:
        errors.append("dist/index.html: 未置換のテンプレート記号が残っています。")
    if "<title>榎本大貴</title>" not in html:
        errors.append("dist/index.html: タイトルは 榎本大貴 にしてください。")
    if 'property="og:title" content="榎本大貴"' not in html:
        errors.append("dist/index.html: og:title は 榎本大貴 にしてください。")
    if 'aria-label="サイト内リンク"' not in html:
        errors.append("dist/index.html: ヘッダーのリンクは サイト内リンク のナビに入れてください。")
    if ">denomoto.ai</a>" in html:
        errors.append("dist/index.html: ヘッダー左上は 榎本大貴 にしてください。")
    if "最近の活動を見る" in html or "略歴を見る" in html or "hero-actions" in html:
        errors.append("dist/index.html: 最初の画面の活動と略歴のボタンが残っています。")
    if 'href="#activity">活動</a>' not in html or 'href="#career">略歴</a>' not in html:
        errors.append("dist/index.html: ヘッダーの活動と略歴がありません。")
    if SITE_URL not in html or "https://enochan.github.io/portfolio/" in html:
        errors.append("dist/index.html: canonical などの URL が https://denomoto.ai/ になっていません。")
    if SITE_URL not in llms or "enochan.github.io" in llms:
        errors.append("dist/llms.txt: URL が https://denomoto.ai/ になっていません。")
    if not llms.startswith("# 榎本大貴\n"):
        errors.append("dist/llms.txt: 先頭は名前の H1 にしてください。")
    if "\n> " not in llms:
        errors.append("dist/llms.txt: 要約の引用がありません。")
    if f"]({SITE_URL})" not in llms or f"]({SITE_URL}archive/)" not in llms:
        errors.append("dist/llms.txt: トップと全件ページへのリンクがありません。")
    if "https://researchmap.jp/denomoto" not in llms:
        errors.append("dist/llms.txt: researchmap へのリンクがありません。")
    if f"]({SITE_URL}llms-full.txt)" not in llms:
        errors.append("dist/llms.txt: llms-full.txt へのリンクがありません。")
    if not llms_full.startswith("# 榎本大貴\n"):
        errors.append("dist/llms-full.txt: 先頭は名前の H1 にしてください。")
    if SITE_URL not in llms_full or "enochan.github.io" in llms_full:
        errors.append("dist/llms-full.txt: URL が https://denomoto.ai/ になっていません。")
    for label, text in (("llms.txt", llms), ("llms-full.txt", llms_full)):
        if EMAIL_RE.search(text) or PHONE_RE.search(text):
            errors.append(f"dist/{label}: メールアドレスや電話番号を入れないでください。")
        if "お問い合わせ" in text or "FormSubmit" in text or "formsubmit.co" in text:
            errors.append(f"dist/{label}: 問い合わせフォームの内容を入れないでください。")
        if "©️" in text:
            errors.append(f"dist/{label}: 絵文字のコピーライト記号は使わないでください。")
    headers_path = DIST / "_headers"
    if headers_path.exists():
        headers = headers_path.read_text(encoding="utf-8")
        for name in ("/llms.txt", "/llms-full.txt"):
            if name not in headers or "charset=utf-8" not in headers:
                errors.append("dist/_headers: llms.txt と llms-full.txt を UTF-8 で返してください。")
                break
    if COPYRIGHT not in html_text:
        errors.append("dist/index.html: フッターのコピーライト表記がありません。")
    if "©️" in html:
        errors.append("dist/index.html: 絵文字のコピーライト記号は使わないでください。")
    if 'rel="describedby"' not in html or "llms.txt" not in html:
        errors.append("dist/index.html: llms.txt への参照がありません。")
    if "README" in html or "wrangler" in html:
        errors.append("dist/index.html: 公開用ではない文言が含まれています。")
    archive = strip_ruby(archive_path.read_text(encoding="utf-8")).replace("\u200b", "").replace("\u2060", "").replace("\u00a0", " ") if archive_path.exists() else ""
    archive_text = unescape(re.sub(r"<[^>]+>", "", archive))
    if "{{" in archive:
        errors.append("dist/archive/index.html: 未置換のテンプレート記号が残っています。")
    if "<title>活動と研究の全件｜榎本大貴</title>" not in archive:
        errors.append("dist/archive/index.html: タイトルは 活動と研究の全件｜榎本大貴 にしてください。")
    if 'aria-label="サイト内リンク"' not in archive:
        errors.append("dist/archive/index.html: ヘッダーのリンクは サイト内リンク のナビに入れてください。")
    if ">denomoto.ai</a>" in archive:
        errors.append("dist/archive/index.html: ヘッダー左上は 榎本大貴 にしてください。")
    if 'id="settings-toggle"' not in archive or 'aria-controls="settings-panel"' not in archive:
        errors.append("dist/archive/index.html: 表示設定がありません。")
    privacy_path = DIST / "privacy" / "index.html"
    if not privacy_path.exists():
        errors.append("dist/privacy/index.html: プライバシーポリシーのページがありません。")
        privacy = ""
    else:
        privacy = strip_ruby(privacy_path.read_text(encoding="utf-8")).replace("\u200b", "").replace("\u2060", "").replace("\u00a0", " ")
    if privacy:
        if "{{" in privacy:
            errors.append("dist/privacy/index.html: 未置換のテンプレート記号が残っています。")
        if "<title>プライバシーポリシー｜榎本大貴</title>" not in privacy:
            errors.append("dist/privacy/index.html: タイトルは プライバシーポリシー｜榎本大貴 にしてください。")
        if 'class="skip-link"' not in privacy or 'href="#main"' not in privacy:
            errors.append("dist/privacy/index.html: スキップリンクがありません。")
        if "<h1>プライバシーポリシー</h1>" not in privacy:
            errors.append("dist/privacy/index.html: 見出しは プライバシーポリシー にしてください。")
        if 'id="settings-toggle"' not in privacy or 'aria-controls="settings-panel"' not in privacy:
            errors.append("dist/privacy/index.html: 表示設定がありません。")
        if ":focus-visible { outline: 3px solid var(--ink)" not in privacy:
            errors.append("dist/privacy/index.html: フォーカス表示が共通CSSになっていません。")
        if ".skip-link:focus-visible" not in privacy:
            errors.append("dist/privacy/index.html: スキップリンクのフォーカス表示が共通CSSになっていません。")
        for needle in (
            "運営者は榎本大貴です。",
            "お名前",
            "ご所属（任意）",
            "メールアドレス",
            "内容",
            "IPアドレスのハッシュ値",
            "用件の種類は集めません。",
            "お問い合わせへの対応",
            "迷惑な送信の防止",
            "返信は榎本本人と AI で行います。",
            "お問い合わせの内容を、AI の学習に使うことはありません。",
            "返信のために使う AI サービスにも、学習に使わせることはありません。",
            "返信を作るために、お問い合わせの内容を AI に読ませることがあります。",
            "Cloudflare の D1",
            "https://www.cloudflare.com/privacypolicy/",
            "https://www.cloudflare.com/turnstile-privacy-policy/",
            "ボットかどうかを判定するために",
            "送信には JavaScript が必要です。",
            "すべての送信で、Cloudflare Turnstile の確認を行います。",
            "Turnstile の応答と IPアドレスを Cloudflare に送ります。",
            "法令による場合を除き、本人の同意なく第三者には渡しません。",
            "必要な期間",
            "アクセス解析を使っていません",
            "このサイトの問い合わせフォーム",
            "2026年12月30日",
        ):
            if needle not in privacy:
                errors.append(f"dist/privacy/index.html: {needle} がありません。")
        if "mailto:" in privacy or "tel:" in privacy:
            errors.append("dist/privacy/index.html: 住所、電話、メールアドレスは書かないでください。")
    if 'href="privacy/"' not in html or "プライバシーポリシー" not in html:
        errors.append("dist/index.html: プライバシーポリシーへのリンクがありません。")
    if "送信前に" not in html or 'id="privacy-before-submit"' not in html:
        errors.append("dist/index.html: 送信ボタンの近くにプライバシーポリシーの案内がありません。")
    if 'href="../privacy/"' not in archive:
        errors.append("dist/archive/index.html: フッターにプライバシーポリシーへのリンクがありません。")
    if "https://denomoto.ai/privacy/" not in llms:
        errors.append("dist/llms.txt: プライバシーポリシーの URL がありません。")
    if COPYRIGHT not in archive_text:
        errors.append("dist/archive/index.html: フッターのコピーライト表記がありません。")
    if "©️" in archive:
        errors.append("dist/archive/index.html: 絵文字のコピーライト記号は使わないでください。")
    if "<footer" not in archive:
        errors.append("dist/archive/index.html: フッターがありません。")
    if 'rel="describedby"' not in archive or "llms.txt" not in archive:
        errors.append("dist/archive/index.html: llms.txt への参照がありません。")
    if 'id="works"' not in archive or ">研究業績</h2>" in archive:
        errors.append("dist/archive/index.html: 活動と研究は一つの欄にしてください。")
    if "kind-tag" not in archive:
        errors.append("dist/archive/index.html: 種類のタグがありません。")
    present_types = set()
    if isinstance(events, list):
        present_types.update(item.get("type") for item in events if isinstance(item, dict) and is_non_empty_str(item.get("type")))
    if isinstance(works, list):
        present_types.update(item.get("type") for item in works if isinstance(item, dict) and is_non_empty_str(item.get("type")))
    for kind, label in (
        ("talk", "登壇・講座"),
        ("write", "執筆・インタビュー"),
        ("make", "製作"),
        ("career", "経歴"),
        ("paper", "論文"),
        ("patent", "特許"),
        ("award", "受賞"),
        ("book", "書籍"),
    ):
        needle = f'name="tl-kind" value="{kind}"'
        if kind in present_types:
            if needle not in archive:
                errors.append(f"dist/archive/index.html: {label} の絞り込みがありません。")
        elif needle in archive:
            errors.append(f"dist/archive/index.html: {label} の項目がないのに絞り込みが出ています。")
    if ":focus-visible { outline: 3px solid var(--ink)" not in html or ":focus-visible { outline: 3px solid var(--ink)" not in archive:
        errors.append("dist/: トップと全件ページのフォーカス表示が共通CSSになっていません。")
    if ".skip-link:focus-visible" not in html or ".skip-link:focus-visible" not in archive:
        errors.append("dist/: スキップリンクのフォーカス表示が共通CSSになっていません。")
    if isinstance(events, list):
        for item in events:
            if isinstance(item, dict) and is_non_empty_str(item.get("title")) and item["title"] not in archive_text:
                errors.append(f"dist/archive/index.html: タイムラインの題名がありません: {item['title']}")
            if isinstance(item, dict) and is_non_empty_str(item.get("title")) and item["title"] not in llms_full:
                errors.append(f"dist/llms-full.txt: 活動の題名がありません: {item['title']}")
    if isinstance(works, list):
        for item in works:
            if isinstance(item, dict) and is_non_empty_str(item.get("title")) and item["title"] not in archive_text:
                errors.append(f"dist/archive/index.html: 業績の題名がありません: {item['title']}")
            if isinstance(item, dict) and is_non_empty_str(item.get("title")) and item["title"] not in llms_full:
                errors.append(f"dist/llms-full.txt: 業績の題名がありません: {item['title']}")
        books = [item for item in works if isinstance(item, dict) and item.get("type") == "book" and is_non_empty_str(item.get("title"))]
        for item in books:
            if item["title"] not in html_text:
                errors.append(f"dist/index.html: 執筆に関わった本がありません: {item['title']}")
    if isinstance(site, dict) and is_non_empty_str(site.get("name")) and site["name"] not in html:
        errors.append("dist/index.html: 名前がありません。")
    if "返信は榎本本人と AI で行います。" not in html:
        errors.append("dist/index.html: 返信は榎本本人と AI で行います、の案内がありません。")
    if "formsubmit.co" in html.lower() or "FormSubmit" in html:
        errors.append("dist/index.html: 外部の送信サービスが残っています。")
    if 'action="/api/contact"' not in html or 'method="POST"' not in html:
        errors.append("dist/index.html: 問い合わせは /api/contact へ POST してください。")
    if "入力内容は、お問い合わせへの対応にだけ使います。" not in html:
        errors.append("dist/index.html: 個人情報の扱いの説明がありません。")
    if "必須の項目は入力が必要です。" not in html:
        errors.append("dist/index.html: 必須項目の案内がありません。")
    if 'class="tag opt">任意<' not in html:
        errors.append("dist/index.html: 任意の印は文字で示してください。")
    for needle in (
        'for="f-name"',
        'for="f-org"',
        'for="f-email"',
        'for="f-message"',
        'autocomplete="name"',
        'autocomplete="organization"',
        'autocomplete="email"',
        'name="website"',
        'id="contact-turnstile"',
        "<noscript>",
        "送信には JavaScript が必要です。",
        'role="status"',
    ):
        if needle not in html:
            errors.append(f"dist/index.html: 問い合わせフォームに {needle} がありません。")
    if html.count('class="tag req">必須<') < 3:
        errors.append("dist/index.html: 必須の印は文字で示してください。")
    if "用件の種類" in html or 'name="category"' in html:
        errors.append("dist/index.html: 用件の種類はフォームから外してください。")
    if "FormSubmit" in llms or "formsubmit.co" in llms.lower():
        errors.append("dist/llms.txt: 外部の送信サービスが残っています。")
    if isinstance(site, dict):
        products = site.get("products") if isinstance(site.get("products"), list) else []
        apps = site.get("apps") if isinstance(site.get("apps"), list) else []
        books = site.get("recommendedBooks") if isinstance(site.get("recommendedBooks"), list) else []
        for item in site.get("projects") or []:
            if item["title"] not in html_text or item["title"] not in llms_full:
                errors.append(f"dist/: 取り組みがトップか llms-full.txt にありません: {item['title']}")
        if not products and ('id="products"' in html or ">プロダクト<" in html):
            errors.append("dist/index.html: プロダクトが空なのに欄かナビが出ています。")
        if not apps and 'id="apps"' in html:
            errors.append("dist/index.html: ミニアプリが空なのに欄が出ています。")
        if not books and "紹介したい本" in html:
            errors.append("dist/index.html: 紹介したい本が空なのに欄が出ています。")
        if "現在の役割" in html:
            errors.append("dist/index.html: 重複した現在の役割が残っています。")
        if "テーマから探す" in html or "theme-pick" in html or "view-toggle" in html or "グラフで見る" in html:
            errors.append("dist/index.html: テーマ検索の表示が残っています。")
        if "非支援業務を減らす" in html or "支援の質を高める" in html or "社会側の障害を減らす" in html:
            errors.append("dist/index.html: 3つの層がトップに残っています。")
        if 'id="settings-toggle"' not in html or 'aria-controls="settings-panel"' not in html:
            errors.append("dist/index.html: 表示設定がありません。")
        if "関心のある分野" not in html:
            errors.append("dist/index.html: 関心のある分野がありません。")
        if 'id="h-activity">活動</h2>' not in html:
            errors.append("dist/index.html: 活動欄の見出しがありません。")
        if 'id="research"' not in html or ">研究業績</h2>" in html or ">最近の活動</h2>" in html:
            errors.append("dist/index.html: 活動と研究は一つの欄にしてください。")
        if "kind-tag" not in html:
            errors.append("dist/index.html: 種類のタグがありません。")
        if isinstance(site.get("themes"), list):
            for theme in site["themes"]:
                if is_non_empty_str(theme) and f'<li><span aria-hidden="true">#</span>{theme}</li>' not in html:
                    errors.append(f"dist/index.html: 関心のある分野に {theme} がありません。")
        if isinstance(site.get("roleLines"), list) and any("執行役員" in str(line) for line in site["roleLines"]) and "執行役員" not in html:
            errors.append("dist/index.html: 肩書きの執行役員がありません。")
    src = photo_src(site)
    if src:
        if f'src="{src}"' not in html or 'class="photo"' not in html:
            errors.append("dist/index.html: 設定した顔写真が出ていません。")
        webp = re.sub(r"\.(jpg|jpeg|png)$", ".webp", src, flags=re.IGNORECASE)
        if webp != src and (DIST / webp).is_file():
            if f'<picture><source srcset="{webp}" type="image/webp">' not in html:
                errors.append("dist/index.html: 顔写真は webp を優先した picture にしてください。")
            if 'width="112"' not in html or 'height="112"' not in html:
                errors.append("dist/index.html: 顔写真に width と height がありません。")
        alt = site.get("photo", {}).get("alt", "") if isinstance(site, dict) else ""
        if is_non_empty_str(alt) and f'alt="{alt}"' not in html:
            errors.append("dist/index.html: 顔写真の代替テキストがありません。")
    else:
        if 'class="photo"' in html:
            errors.append("dist/index.html: 写真が未設定なのに画像が出ています。")
        logo_alts = {
            "logos/x-glyph-white.png": "X",
            "logos/note-glyph-white.png": "note",
            "logos/zenn-glyph-white.png": "Zenn",
            "logos/instagram-glyph-white.png": "Instagram",
            "logos/facebook-glyph-white.png": "Facebook",
            "logos/youtube-glyph-white.png": "YouTube（みんなのアクセス）",
            "logos/linkedin-glyph-white.png": "LinkedIn",
        }
        for img in re.findall(r"<img\b[^>]*>", html):
            src_match = re.search(r'src="([^"]+)"', img)
            src = src_match.group(1) if src_match else ""
            expected_alt = logo_alts.get(src)
            if (
                'class="link-logo' not in img
                or expected_alt is None
                or f'alt="{expected_alt}"' not in img
                or 'aria-hidden="true"' in img
                or 'alt=""' in img
            ):
                errors.append("dist/index.html: 写真以外の画像は、サービス名を alt にしたリンクロゴだけにしてください。")
                break
        for label, src in (
            ("X", "logos/x-glyph-white.png"),
            ("note", "logos/note-glyph-white.png"),
            ("Zenn", "logos/zenn-glyph-white.png"),
            ("Instagram", "logos/instagram-glyph-white.png"),
            ("Facebook", "logos/facebook-glyph-white.png"),
            ("YouTube（みんなのアクセス）", "logos/youtube-glyph-white.png"),
            ("LinkedIn", "logos/linkedin-glyph-white.png"),
        ):
            logo_link = re.search(
                rf'<a class="link-logo-only" href="[^"]+"><img class="link-logo[^"]*" src="{re.escape(src)}" alt="{re.escape(label)}"[^>]*><span class="link-name" aria-hidden="true">{re.escape(label)}</span><span class="visually-hidden no-ruby">（外部サイト）</span></a>',
                html,
            )
            if not logo_link:
                errors.append(f"dist/index.html: {label} はロゴだけのリンクにしてください。")
            if f">{label}</a>" in html:
                errors.append(f"dist/index.html: {label} の文字リンク名が残っています。")
        for label in ("researchmap", "Speaker Deck", "LITALICO研究所"):
            if not re.search(rf'>{re.escape(label)}(?:</a>|<svg class="external-icon")', html):
                errors.append(f"dist/index.html: {label} は文字リンクにしてください。")
            if f'alt="{label}"' in html:
                errors.append(f"dist/index.html: {label} にロゴを付けないでください。")


def main() -> int:
    errors: list[str] = []
    site = load_json(ROOT / "data" / "site.json", errors)
    events = load_json(ROOT / "events.json", errors)
    works = load_json(ROOT / "works.json", errors)
    if events is not None:
        validate_events(events, errors)
    if works is not None:
        validate_works(works, errors)
    if site is not None:
        validate_site(site, works, errors)
    validate_dist(site, events, works, errors)
    if errors:
        print("検証エラー:")
        for error in errors:
            print("- " + error)
        return 1
    print("検証OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
