#!/usr/bin/env python3
"""Validate site data and the generated public files."""

from __future__ import annotations

import datetime as dt
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"

EVENT_TYPES = {"talk", "write", "career"}
EVENT_REQUIRED = {"date", "type", "label", "title"}
EVENT_ALLOWED = EVENT_REQUIRED | {"detail", "media", "url", "dateLabel", "keywords"}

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
    "keywords",
    "featured",
}

PUBLIC_FILES = {
    "index.html",
    "llms.txt",
    "events.json",
    "works.json",
    "favicon.ico",
    "apple-touch-icon.png",
    "_headers",
}
PUBLIC_DIRS = {"archive"}

SITE_URL = "https://denomoto.ai/"
PHOTO_NAME = re.compile(r"^[A-Za-z0-9._-]+\.(jpg|jpeg|png|webp)$", re.IGNORECASE)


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


def validate_keywords(value: object, prefix: str, errors: list[str]) -> None:
    if value is None:
        return
    if not isinstance(value, list) or not value or not all(is_non_empty_str(item) for item in value):
        errors.append(f"{prefix}.keywords: 空でない文字列の配列にしてください。使わない場合はキーごと省略してください。")
        return
    if len(value) != len(set(value)):
        errors.append(f"{prefix}.keywords: 同じテーマが重複しています。")


def item_text(item: dict) -> str:
    parts = []
    for key in ("title", "detail", "media", "body", "work", "note", "venue", "people"):
        value = item.get(key)
        if isinstance(value, str):
            parts.append(value)
    return " ".join(parts)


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
            errors.append(f"{prefix}.type: talk / write / career のいずれかを指定してください。")
        if "date" in item and not is_valid_event_date(item.get("date"), event_type):
            errors.append(
                f"{prefix}.date: 登壇と執筆は YYYY-MM-DD、経歴は YYYY-MM または YYYY-MM-DD の実在する日付にしてください。"
            )
        for key in ("label", "title"):
            if key in item and not is_non_empty_str(item[key]):
                errors.append(f"{prefix}.{key}: 空でない文字列で指定してください。")
        for key in ("detail", "media", "dateLabel"):
            if key in item and not is_non_empty_str(item[key]):
                errors.append(f"{prefix}.{key}: 空の値は入れず、使わない場合はキーごと省略してください。")
        if "url" in item and not is_valid_http_url(item["url"]):
            errors.append(f"{prefix}.url: http または https の URL を指定してください。")
        validate_keywords(item.get("keywords"), prefix, errors)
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
        validate_keywords(item.get("keywords"), prefix, errors)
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
        "eyebrow",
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
    layers = data.get("layers")
    if not isinstance(layers, list) or len(layers) != 3:
        errors.append("data/site.json: layers は3件にしてください。")
    else:
        for idx, layer in enumerate(layers):
            if not isinstance(layer, dict) or not is_non_empty_str(layer.get("title")) or not is_non_empty_str(layer.get("body")):
                errors.append(f"data/site.json: layers[{idx}] に title と body が必要です。")
            elif isinstance(layer, dict):
                validate_keywords(layer.get("keywords"), f"data/site.json: layers[{idx}]", errors)
    links = data.get("links")
    if not isinstance(links, list) or not links:
        errors.append("data/site.json: links が空です。")
    else:
        for idx, link in enumerate(links):
            if not isinstance(link, dict) or not is_non_empty_str(link.get("label")) or not is_valid_http_url(link.get("url")):
                errors.append(f"data/site.json: links[{idx}] に label と URL が必要です。")
    themes = data.get("themes")
    if not isinstance(themes, list) or not (4 <= len(themes) <= 6) or not all(is_non_empty_str(item) for item in themes):
        errors.append("data/site.json: themes は4〜6語の空でない文字列にしてください。")
        themes = []
    elif len(themes) != len(set(themes)):
        errors.append("data/site.json: themes に同じ語が重複しています。")
    if "公衆衛生" in themes:
        errors.append("data/site.json: 公衆衛生は本文に根拠がないので themes に入れないでください。")
    hero_links = data.get("heroLinks")
    if not isinstance(hero_links, list) or not hero_links:
        errors.append("data/site.json: heroLinks が空です。")
    else:
        for idx, link in enumerate(hero_links):
            if not isinstance(link, dict) or not is_non_empty_str(link.get("label")) or not is_valid_http_url(link.get("url")):
                errors.append(f"data/site.json: heroLinks[{idx}] に label と URL が必要です。")
    for key, fields in (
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
            validate_keywords(item.get("keywords"), f"data/site.json: {key}[{idx}]", errors)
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


def validate_theme_grounding(site: object, events: object, works: object, errors: list[str]) -> None:
    if not isinstance(site, dict):
        return
    themes = site.get("themes") if isinstance(site.get("themes"), list) else []
    theme_set = {theme for theme in themes if isinstance(theme, str)}

    def check(item: object, prefix: str) -> None:
        if not isinstance(item, dict):
            return
        keywords = item.get("keywords")
        if not isinstance(keywords, list):
            return
        text = item_text(item)
        for keyword in keywords:
            if keyword not in theme_set:
                errors.append(f"{prefix}.keywords: `{keyword}` は themes にありません。")
            elif keyword not in text:
                errors.append(f"{prefix}.keywords: `{keyword}` は本文にありません。")

    if isinstance(site.get("layers"), list):
        for idx, layer in enumerate(site["layers"]):
            check(layer, f"data/site.json: layers[{idx}]")
    if isinstance(events, list):
        for idx, item in enumerate(events):
            check(item, f"events.json[{idx}]")
    if isinstance(works, list):
        for idx, item in enumerate(works):
            check(item, f"works.json[{idx}]")
    for key in ("products", "recommendedBooks", "apps"):
        value = site.get(key)
        if isinstance(value, list):
            for idx, item in enumerate(value):
                check(item, f"data/site.json: {key}[{idx}]")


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
    archive_path = DIST / "archive" / "index.html"
    if not archive_path.exists():
        errors.append("dist/archive/index.html: 全件ページがありません。")
    html_path = DIST / "index.html"
    llms_path = DIST / "llms.txt"
    if not html_path.exists() or not llms_path.exists():
        return
    html = html_path.read_text(encoding="utf-8")
    llms = llms_path.read_text(encoding="utf-8")
    if "{{" in html:
        errors.append("dist/index.html: 未置換のテンプレート記号が残っています。")
    if SITE_URL not in html or "https://enochan.github.io/portfolio/" in html:
        errors.append("dist/index.html: canonical などの URL が https://denomoto.ai/ になっていません。")
    if SITE_URL not in llms or "enochan.github.io" in llms:
        errors.append("dist/llms.txt: URL が https://denomoto.ai/ になっていません。")
    if "README" in html or "wrangler" in html:
        errors.append("dist/index.html: 公開用ではない文言が含まれています。")
    archive = archive_path.read_text(encoding="utf-8") if archive_path.exists() else ""
    if "{{" in archive:
        errors.append("dist/archive/index.html: 未置換のテンプレート記号が残っています。")
    if isinstance(events, list):
        for item in events:
            if isinstance(item, dict) and is_non_empty_str(item.get("title")) and item["title"] not in archive:
                errors.append(f"dist/archive/index.html: タイムラインの題名がありません: {item['title']}")
    if isinstance(works, list):
        for item in works:
            if isinstance(item, dict) and is_non_empty_str(item.get("title")) and item["title"] not in archive:
                errors.append(f"dist/archive/index.html: 業績の題名がありません: {item['title']}")
        books = [item for item in works if isinstance(item, dict) and item.get("type") == "book" and is_non_empty_str(item.get("title"))]
        for item in books:
            if item["title"] not in html:
                errors.append(f"dist/index.html: 執筆に関わった本がありません: {item['title']}")
    if isinstance(site, dict) and is_non_empty_str(site.get("name")) and site["name"] not in html:
        errors.append("dist/index.html: 名前がありません。")
    if "返信は本人が行います。" not in html:
        errors.append("dist/index.html: 返信は本人が行います、の案内がありません。")
    if isinstance(site, dict):
        products = site.get("products") if isinstance(site.get("products"), list) else []
        apps = site.get("apps") if isinstance(site.get("apps"), list) else []
        books = site.get("recommendedBooks") if isinstance(site.get("recommendedBooks"), list) else []
        if not products and ('id="products"' in html or ">プロダクト<" in html):
            errors.append("dist/index.html: プロダクトが空なのに欄かナビが出ています。")
        if not apps and 'id="apps"' in html:
            errors.append("dist/index.html: ミニアプリが空なのに欄が出ています。")
        if not books and "紹介したい本" in html:
            errors.append("dist/index.html: 紹介したい本が空なのに欄が出ています。")
        if "現在の役割" in html:
            errors.append("dist/index.html: 重複した現在の役割が残っています。")
        if isinstance(site.get("roleLines"), list) and any("執行役員" in str(line) for line in site["roleLines"]) and "執行役員" not in html:
            errors.append("dist/index.html: 肩書きの執行役員がありません。")
    src = photo_src(site)
    if src:
        if f'src="{src}"' not in html or 'class="photo"' not in html:
            errors.append("dist/index.html: 設定した顔写真が出ていません。")
        alt = site.get("photo", {}).get("alt", "") if isinstance(site, dict) else ""
        if is_non_empty_str(alt) and f'alt="{alt}"' not in html:
            errors.append("dist/index.html: 顔写真の代替テキストがありません。")
    elif 'class="photo"' in html or "<img" in html:
        errors.append("dist/index.html: 写真が未設定なのに画像が出ています。")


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
        validate_theme_grounding(site, events, works, errors)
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
