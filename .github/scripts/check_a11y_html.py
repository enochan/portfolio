#!/usr/bin/env python3
"""Check HTML, accessibility, high-contrast/forced-colors, and llms.txt link invariants."""

from __future__ import annotations

import re
import sys
from html.parser import HTMLParser
from pathlib import Path

VOID_ELEMENTS = {
    "area",
    "base",
    "br",
    "col",
    "embed",
    "hr",
    "img",
    "input",
    "link",
    "meta",
    "param",
    "source",
    "track",
    "wbr",
}
INTERACTIVE_TAGS = {"a", "button", "input", "select", "textarea"}
PILL_CLASSES = ("badge", "tag", "eyebrow")


class AuditParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.ids: list[str] = []
        self.id_meta: dict[str, tuple[str, dict[str, str | None]]] = {}
        self.hash_refs: list[str] = []
        self.attr_id_refs: list[tuple[str, str]] = []
        self.empty_anchors: list[dict[str, str | None]] = []
        self.headings: list[int] = []
        self.live_stack: list[bool] = []
        self.interactive_in_live: list[tuple[str, str | None]] = []
        self.custom_radio_roles: list[str] = []
        self.used_classes: set[str] = set()
        self.times: list[tuple[str, str]] = []
        self._in_time_dt: str | None = None
        self._time_buf: list[str] = []

    def handle_starttag(self, tag: str, attrs_list: list[tuple[str, str | None]]) -> None:
        attrs = dict(attrs_list)
        is_void = tag in VOID_ELEMENTS

        if "class" in attrs and attrs["class"]:
            self.used_classes.update(attrs["class"].split())

        if "id" in attrs and attrs["id"] is not None:
            el_id = attrs["id"]
            self.ids.append(el_id)
            self.id_meta[el_id] = (tag, attrs)

        for ref_attr in ("aria-labelledby", "aria-describedby", "for"):
            val = attrs.get(ref_attr)
            if val:
                for token in val.split():
                    self.attr_id_refs.append((ref_attr, token))

        if tag == "a":
            href = attrs.get("href")
            if href is None or not href.strip():
                self.empty_anchors.append(attrs)
            elif href.startswith("#") and len(href) > 1:
                self.hash_refs.append(href[1:])

        if re.fullmatch(r"h[1-6]", tag):
            self.headings.append(int(tag[1]))

        role = attrs.get("role")
        if role in {"radio", "radiogroup"}:
            self.custom_radio_roles.append(f"<{tag} role=\"{role}\">")

        in_live = any(self.live_stack)
        if in_live and tag in INTERACTIVE_TAGS:
            self.interactive_in_live.append((tag, attrs.get("id")))

        if tag == "time" and attrs.get("datetime") is not None:
            self._in_time_dt = attrs["datetime"]
            self._time_buf = []

        if not is_void:
            self.live_stack.append("aria-live" in attrs)

    def handle_endtag(self, tag: str) -> None:
        if tag == "time" and self._in_time_dt is not None:
            self.times.append((self._in_time_dt, "".join(self._time_buf).strip()))
            self._in_time_dt = None
            self._time_buf = []
        if tag not in VOID_ELEMENTS and self.live_stack:
            self.live_stack.pop()

    def handle_data(self, data: str) -> None:
        if self._in_time_dt is not None:
            self._time_buf.append(data)


def extract_media_block(css: str, media_query: str) -> str:
    pattern = re.compile(r"@media\s*" + re.escape(media_query) + r"\s*\{")
    blocks: list[str] = []
    for m in pattern.finditer(css):
        i = m.end()
        depth = 1
        while i < len(css) and depth > 0:
            if css[i] == "{":
                depth += 1
            elif css[i] == "}":
                depth -= 1
            i += 1
        blocks.append(css[m.end() : i - 1])
    return "\n".join(blocks)


def has_border_rule_for_class(media_css: str, cls: str) -> bool:
    for sel, body in re.findall(r"([^{}]+)\{([^{}]+)\}", media_css):
        if re.search(rf"\.{re.escape(cls)}\b", sel) and re.search(r"\bborder\s*:", body):
            return True
    return False


def check_html_and_links(index_path: Path, llms_path: Path | None) -> list[str]:
    html = index_path.read_text(encoding="utf-8")
    parser = AuditParser()
    parser.feed(html)
    errors: list[str] = []

    # 1. Duplicate IDs
    seen_ids: set[str] = set()
    for el_id in parser.ids:
        if el_id in seen_ids:
            errors.append(f"重複した id=\"{el_id}\" があります。一意な id に修正してください。")
        seen_ids.add(el_id)

    # 2. Broken ID references (href="#...", aria-labelledby, aria-describedby, for)
    for target in parser.hash_refs:
        if target not in parser.id_meta:
            errors.append(
                f"ページ内リンク href=\"#{target}\" の遷移先 id=\"{target}\" が存在しません。"
                "対象要素に id を付けるかリンク先を修正してください。"
            )
        else:
            tag, attrs = parser.id_meta[target]
            if (target == "main" or re.fullmatch(r"h[1-6]", tag)) and attrs.get("tabindex") != "-1":
                errors.append(
                    f"ページ内リンクの遷移先 <{tag} id=\"{target}\"> に tabindex=\"-1\" がありません。"
                    "キーボード操作時にフォーカスが移るよう tabindex=\"-1\" を追加してください。"
                )

    for attr_name, target in parser.attr_id_refs:
        if target not in parser.id_meta:
            errors.append(
                f"{attr_name}=\"{target}\" が存在しない id を参照しています。"
                "参照先の id を追加するか属性値を修正してください。"
            )

    # 3. Anchors without href
    for attrs in parser.empty_anchors:
        errors.append(
            f"href のない <a> 要素（class={attrs.get('class')!r}, id={attrs.get('id')!r}）があります。"
            "有効な href を設定するか、遷移先がない場合は <button> 等に変更してください。"
        )

    # 4. Heading hierarchy
    if parser.headings.count(1) != 1:
        errors.append(
            f"<h1> は 1 つだけにしてください（現在 {parser.headings.count(1)} 個）。"
        )
    for prev, curr in zip(parser.headings, parser.headings[1:]):
        if curr > prev + 1:
            errors.append(
                f"見出しレベルが h{prev} → h{curr} に飛んでいます。"
                "階層を飛ばさない見出しレベルに修正してください。"
            )

    # 5. Interactive controls inside aria-live
    for tag, el_id in parser.interactive_in_live:
        id_note = f" (id=\"{el_id}\")" if el_id else ""
        errors.append(
            f"aria-live 領域内に操作要素 <{tag}>{id_note} が含まれています。"
            "スクリーンリーダーの読み上げ干渉を避けるため、aria-live の外へ移動してください。"
        )

    # 6. Custom role="radio" / role="radiogroup" instead of native radio inputs
    if parser.custom_radio_roles:
        errors.append(
            f"カスタム ARIA ラジオ（{', '.join(sorted(set(parser.custom_radio_roles)))}）が使われています。"
            "ネイティブの <input type=\"radio\"> と <fieldset><legend> を使ってください。"
        )

    # 7. Pill/badge classes used in HTML must have border rules in prefers-contrast:more & forced-colors:active
    style_m = re.search(r"<style>(.*?)</style>", html, re.S)
    if style_m:
        css = re.sub(r"/\*.*?\*/", "", style_m.group(1), flags=re.S)
        hc_css = extract_media_block(css, "(prefers-contrast:more)")
        fc_css = extract_media_block(css, "(forced-colors:active)")
        for cls in PILL_CLASSES:
            if cls not in parser.used_classes:
                continue
            if not has_border_rule_for_class(hc_css, cls):
                errors.append(
                    f"HTML で使用中の `.{cls}` に `@media (prefers-contrast:more)` の枠線（border）指定がありません。"
                    f"`@media (prefers-contrast:more)` の `.badge,.eyebrow` 等に `.{cls}` を追加してください。"
                )
            if not has_border_rule_for_class(fc_css, cls):
                errors.append(
                    f"HTML で使用中の `.{cls}` に `@media (forced-colors:active)` の枠線（border）指定がありません。"
                    f"`@media (forced-colors:active)` の CanvasText 枠線ルールに `.{cls}` を追加してください。"
                )

    # 8. <time datetime="..."> visible text must use Japanese YYYY年M月(D日) format
    for dt_attr, visible in parser.times:
        m_full = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})", dt_attr)
        m_ym = re.fullmatch(r"(\d{4})-(\d{2})", dt_attr)
        if m_full:
            expected = f"{int(m_full.group(1))}年{int(m_full.group(2))}月{int(m_full.group(3))}日"
            if visible != expected:
                errors.append(
                    f"<time datetime=\"{dt_attr}\"> の表示テキストが `{visible}` です。"
                    f"年月日の日本語表記 `{expected}` に統一してください。"
                )
        elif m_ym:
            expected_base = f"{int(m_ym.group(1))}年{int(m_ym.group(2))}月"
            if visible not in {expected_base, expected_base + "〜"}:
                errors.append(
                    f"<time datetime=\"{dt_attr}\"> の表示テキストが `{visible}` です。"
                    f"`{expected_base}`（または `{expected_base}〜`）に統一してください。"
                )
        else:
            errors.append(
                f"<time datetime=\"{dt_attr}\"> の datetime 属性が無効です。YYYY-MM-DD または YYYY-MM 形式にしてください。"
            )

    # 9. External links in sidebar <ul class="links"> stay in sync with llms.txt
    if llms_path is not None and llms_path.exists():
        llms = llms_path.read_text(encoding="utf-8")
        aside_m = re.search(r'<ul class="links"[^>]*>(.*?)</ul>', html, re.S)
        if aside_m:
            aside_urls = set(re.findall(r'href="(https://[^"]+)"', aside_m.group(1)))
            llms_urls = set(re.findall(r"https://[^\s)\]>]+", llms))
            missing_in_llms = sorted(aside_urls - llms_urls)
            if missing_in_llms:
                errors.append(
                    f"index.html のリンク一覧にある URL が llms.txt に見当たりません: {missing_in_llms}。"
                    "llms.txt の `## リンク` にも同じ URL を追加してください。"
                )
            links_sec = re.search(r"## リンク\s*(.*)", llms, re.S)
            if links_sec:
                llms_section_urls = set(re.findall(r"https://[^\s)\]>]+", links_sec.group(1)))
                all_html_urls = set(re.findall(r"https://[^\s\"'<>)]+", html))
                extra_in_llms = sorted(llms_section_urls - all_html_urls)
                if extra_in_llms:
                    errors.append(
                        f"llms.txt の `## リンク` にある URL が index.html に存在しません: {extra_in_llms}。"
                        "index.html と llms.txt のリンクを同期させてください。"
                    )

    return errors


def main() -> int:
    index_path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("index.html")
    llms_path = Path(sys.argv[2]) if len(sys.argv) > 2 else index_path.parent / "llms.txt"
    errors = check_html_and_links(index_path, llms_path)
    if errors:
        print(f"HTML / アクセシビリティチェックエラー ({index_path}):", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1
    print(f"OK: {index_path} の HTML・アクセシビリティ・高コントラスト/強制カラー・llms.txt リンク整合性を確認しました。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
