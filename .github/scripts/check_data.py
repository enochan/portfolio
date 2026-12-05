#!/usr/bin/env python3
"""Validate events.json, works.json, and cross-file counts/duplicates."""

from __future__ import annotations

import datetime as dt
import json
import re
import sys
from collections import Counter
from pathlib import Path
from urllib.parse import urlparse

EVENT_TYPES = {"talk", "write", "career"}
EVENT_REQUIRED = {"date", "type", "label", "title"}
EVENT_ALLOWED = EVENT_REQUIRED | {"detail", "media", "url"}

WORK_TYPES = {"paper", "patent", "award", "book"}
WORK_ALLOWED = {
    "type",
    "year",
    "number",
    "title",
    "venue",
    "people",
    "reviewed",
    "work",
    "note",
    "lang",
}


def is_non_empty_str(value: object) -> bool:
    return isinstance(value, str) and bool(value.strip())


def is_valid_iso_date(value: object) -> bool:
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        return False
    try:
        dt.date.fromisoformat(value)
        return True
    except ValueError:
        return False


def is_valid_http_url(value: object) -> bool:
    if not isinstance(value, str) or not value.strip():
        return False
    parsed = urlparse(value)
    return parsed.scheme in {"http", "https"} and bool(parsed.netloc)


def load_json(path: Path, errors: list[str]) -> object | None:
    if not path.exists():
        errors.append(f"{path.name}: ファイルが見つかりません。リポジトリ直下に配置してください。")
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        errors.append(
            f"{path.name}: JSON の構文エラー（{exc.lineno}行目 {exc.colno}列目: {exc.msg}）。"
            f"`python3 -m json.tool {path.name}` で構文を修正してください。"
        )
        return None


def validate_events(data: object, errors: list[str]) -> list[tuple[str, str]]:
    if not isinstance(data, list):
        errors.append("events.json: トップレベルは配列（[...]）にしてください。")
        return []

    seen: set[tuple[str, str]] = set()
    entries: list[tuple[str, str]] = []

    for idx, item in enumerate(data):
        prefix = f"events.json[{idx}]"
        if not isinstance(item, dict):
            errors.append(f"{prefix}: オブジェクト（{{...}}）で記述してください。")
            continue

        unknown = sorted(set(item.keys()) - EVENT_ALLOWED)
        if unknown:
            errors.append(
                f"{prefix}: 未定義のキー {unknown} があります。"
                f"許可されたキーは {sorted(EVENT_ALLOWED)} です。キー名の誤字を確認してください。"
            )

        for key in sorted(EVENT_REQUIRED):
            if key not in item:
                errors.append(f"{prefix}: 必須キー `{key}` がありません。追加してください。")

        if "date" in item and not is_valid_iso_date(item["date"]):
            errors.append(
                f"{prefix}.date: `{item['date']}` は有効な日付ではありません。"
                "実在する日付を YYYY-MM-DD 形式（例: 2026-12-05）で指定してください。"
            )

        if "type" in item and item["type"] not in EVENT_TYPES:
            errors.append(
                f"{prefix}.type: `{item['type']}` は無効です。"
                "`talk`・`write`・`career` のいずれかを指定してください。"
            )

        for key in ("label", "title"):
            if key in item and not is_non_empty_str(item[key]):
                errors.append(f"{prefix}.{key}: 空でない文字列で指定してください。")

        for key in ("detail", "media"):
            if key in item and not is_non_empty_str(item[key]):
                errors.append(
                    f"{prefix}.{key}: 空の値は入れず、使わない場合はキーごと省略してください。"
                )

        if "url" in item and not is_valid_http_url(item["url"]):
            errors.append(
                f"{prefix}.url: `{item['url']}` は有効な URL ではありません。"
                "`https://` または `http://` で始まる URL を指定するか、キーを省略してください。"
            )

        if is_non_empty_str(item.get("date")) and is_non_empty_str(item.get("title")):
            pair = (item["date"].strip(), item["title"].strip())
            if pair in seen:
                errors.append(
                    f"{prefix}: 同じ日付・タイトルの項目 {pair} が events.json 内で重複しています。重複を削除してください。"
                )
            seen.add(pair)
            entries.append(pair)

    return entries


def validate_works(data: object, errors: list[str]) -> Counter[str]:
    counts: Counter[str] = Counter()
    if not isinstance(data, list):
        errors.append("works.json: トップレベルは配列（[...]）にしてください。")
        return counts

    seen: set[tuple[str, str]] = set()

    for idx, item in enumerate(data):
        prefix = f"works.json[{idx}]"
        if not isinstance(item, dict):
            errors.append(f"{prefix}: オブジェクト（{{...}}）で記述してください。")
            continue

        unknown = sorted(set(item.keys()) - WORK_ALLOWED)
        if unknown:
            errors.append(
                f"{prefix}: 未定義のキー {unknown} があります。"
                f"許可されたキーは {sorted(WORK_ALLOWED)} です。キー名の誤字を確認してください。"
            )

        work_type = item.get("type")
        if work_type not in WORK_TYPES:
            errors.append(
                f"{prefix}.type: `{work_type}` は無効です。"
                "`paper`・`patent`・`award`・`book` のいずれかを指定してください。"
            )
            continue

        counts[work_type] += 1

        if not is_non_empty_str(item.get("title")):
            errors.append(f"{prefix}.title: 空でない文字列で指定してください。")

        if work_type == "patent":
            if not is_non_empty_str(item.get("number")):
                errors.append(
                    f"{prefix}.number: 特許（`patent`）には特許番号（例: `特許7706589`）を必須で指定してください。"
                )
        else:
            year = item.get("year")
            if not isinstance(year, str) or not re.fullmatch(r"\d{4}", year):
                errors.append(
                    f"{prefix}.year: `{work_type}` には 4 桁の年文字列（例: `\"2025\"`）を必須で指定してください。"
                )

        if "reviewed" in item:
            if not isinstance(item["reviewed"], bool):
                errors.append(f"{prefix}.reviewed: 真偽値（`true` / `false`）で指定してください。")
            elif work_type != "paper":
                errors.append(
                    f"{prefix}.reviewed: `reviewed` は論文（`paper`）のみ指定できます。不要なキーを削除してください。"
                )

        for key in ("venue", "people", "work", "note", "lang"):
            if key in item and not is_non_empty_str(item[key]):
                errors.append(
                    f"{prefix}.{key}: 空の値は入れず、使わない場合はキーごと省略してください。"
                )

        if is_non_empty_str(item.get("title")):
            pair = (work_type, item["title"].strip())
            if pair in seen:
                errors.append(
                    f"{prefix}: 同じ種類・タイトルの項目 {pair} が works.json 内で重複しています。重複を削除してください。"
                )
            seen.add(pair)

    return counts


def check_cross_file_consistency(
    root: Path,
    event_entries: list[tuple[str, str]],
    work_counts: Counter[str],
    errors: list[str],
) -> None:
    index_path = root / "index.html"
    if not index_path.exists():
        errors.append("index.html: ファイルが見つかりません。")
        return

    html = index_path.read_text(encoding="utf-8")
    tl_match = re.search(r'<section id="timeline".*?</section>', html, re.S)
    if not tl_match:
        errors.append("index.html: `<section id=\"timeline\">` が見つかりません。")
        return
    tl_html = tl_match.group(0)

    static_items = re.findall(r'<li\s+data-type="(?:talk|write|career)">(.*?)</li>', tl_html, re.S)

    # 1. Check static timeline count matches fallback #count-text
    count_match = re.search(r'id="count-text">すべて：(\d+)件を表示しています<', tl_html)
    if count_match:
        declared = int(count_match.group(1))
        if declared != len(static_items):
            errors.append(
                f"index.html: `#count-text` の初期件数（{declared}件）がタイムラインの静的項目数（{len(static_items)}件）と不一致です。"
                f"`すべて：{len(static_items)}件を表示しています` に更新してください。"
            )

    # 2. Check no duplicate (date, title) between index.html and events.json
    static_pairs: set[tuple[str, str]] = set()
    for item_html in static_items:
        time_m = re.search(r'<time\s+datetime="([^"]+)"', item_html)
        title_m = re.search(r"<h4[^>]*>(.*?)</h4>", item_html, re.S)
        if time_m and title_m:
            title_text = re.sub(r"<[^>]+>", "", title_m.group(1)).strip()
            static_pairs.add((time_m.group(1).strip(), title_text))

    for date_str, title_str in event_entries:
        if (date_str, title_str) in static_pairs:
            errors.append(
                f"events.json / index.html: ({date_str}, {title_str}) が両方に重複登録されています。"
                "README のルールどおり、片方だけに残してください。"
            )

    # 3. Check works.json counts match index.html and llms.txt descriptions
    if work_counts:
        html_patent_m = re.search(r"題名を確認できた(\d+)件", html)
        if html_patent_m and int(html_patent_m.group(1)) != work_counts["patent"]:
            errors.append(
                f"index.html: 特許件数の表記（{html_patent_m.group(1)}件）が works.json の特許数（{work_counts['patent']}件）と不一致です。"
                "index.html の件数表記を works.json に合わせて更新してください。"
            )

        llms_path = root / "llms.txt"
        if llms_path.exists():
            llms = llms_path.read_text(encoding="utf-8")
            llms_patent_m = re.search(r"題名を確認できた(\d+)件", llms)
            if llms_patent_m and int(llms_patent_m.group(1)) != work_counts["patent"]:
                errors.append(
                    f"llms.txt: 特許件数の表記（{llms_patent_m.group(1)}件）が works.json（{work_counts['patent']}件）と不一致です。"
                    "llms.txt の件数を更新してください。"
                )

            llms_counts_m = re.search(r"論文は(\d+)件、受賞は(\d+)件、書籍は(\d+)件", llms)
            if llms_counts_m:
                expected = (work_counts["paper"], work_counts["award"], work_counts["book"])
                actual = tuple(int(g) for g in llms_counts_m.groups())
                if actual != expected:
                    errors.append(
                        f"llms.txt: 研究業績件数の表記（論文{actual[0]}・受賞{actual[1]}・書籍{actual[2]}）が "
                        f"works.json（論文{expected[0]}・受賞{expected[1]}・書籍{expected[2]}）と不一致です。"
                        "llms.txt の件数表記を works.json に合わせて更新してください。"
                    )


def main() -> int:
    root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(".")
    errors: list[str] = []

    events_data = load_json(root / "events.json", errors)
    event_entries = validate_events(events_data, errors) if events_data is not None else []

    works_path = root / "works.json"
    work_counts: Counter[str] = Counter()
    if works_path.exists():
        works_data = load_json(works_path, errors)
        if works_data is not None:
            work_counts = validate_works(works_data, errors)

    check_cross_file_consistency(root, event_entries, work_counts, errors)

    if errors:
        print("データ検証エラーが見つかりました:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print(
        f"OK: events.json ({len(event_entries)}件), "
        f"works.json ({sum(work_counts.values())}件), "
        "index.html / llms.txt との整合性を確認しました。"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
