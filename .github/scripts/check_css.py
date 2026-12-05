#!/usr/bin/env python3
"""Check index.html CSS for dead classes, duplicate selectors, and dark-token drift."""

from __future__ import annotations

import re
import sys
from collections import defaultdict
from pathlib import Path


def strip_comments(css: str) -> str:
    return re.sub(r"/\*.*?\*/", "", css, flags=re.S)


def extract_style_and_rest(html: str) -> tuple[str, str]:
    m = re.search(r"<style>(.*?)</style>", html, re.S)
    if not m:
        raise ValueError("index.html に <style> ブロックが見つかりません。")
    return m.group(1), html[: m.start()] + html[m.end() :]


def iter_css_rules(css: str) -> list[tuple[str | None, str, str]]:
    """Return list of (at_rule_header_or_None, selector, declarations)."""
    rules: list[tuple[str | None, str, str]] = []
    i = 0
    n = len(css)

    def parse_block(text: str, at_header: str | None) -> None:
        pos = 0
        length = len(text)
        while pos < length:
            while pos < length and text[pos].isspace():
                pos += 1
            if pos >= length:
                break
            brace = text.find("{", pos)
            if brace == -1:
                break
            header = re.sub(r"\s+", " ", text[pos:brace].strip())
            depth = 1
            j = brace + 1
            while j < length and depth > 0:
                if text[j] == "{":
                    depth += 1
                elif text[j] == "}":
                    depth -= 1
                j += 1
            body = text[brace + 1 : j - 1]
            if header.startswith("@media"):
                parse_block(body, header)
            elif header.startswith("@"):
                pass
            else:
                rules.append((at_header, header, body.strip()))
            pos = j

    parse_block(css, None)
    return rules


def collect_used_classes(non_style_html: str) -> set[str]:
    used: set[str] = set()
    for m in re.finditer(r'\bclass="([^"]+)"', non_style_html):
        used.update(m.group(1).split())
    for m in re.finditer(
        r"classList\.(?:add|remove|toggle|contains)\(\s*['\"]([^'\"]+)['\"]",
        non_style_html,
    ):
        used.add(m.group(1))
    for m in re.finditer(
        r"\bel\(\s*['\"][^'\"]+['\"]\s*,\s*['\"]([^'\"]+)['\"]",
        non_style_html,
    ):
        used.update(m.group(1).split())
    for m in re.finditer(r"\bclassName\s*=\s*['\"]([^'\"]+)['\"]", non_style_html):
        used.update(m.group(1).split())
    for m in re.finditer(r"\bsetStatus\(\s*['\"]([^'\"]+)['\"]", non_style_html):
        used.add(m.group(1))
    return used


def extract_custom_props(decls: str) -> dict[str, str]:
    props: dict[str, str] = {}
    for part in decls.split(";"):
        part = part.strip()
        if not part.startswith("--") or ":" not in part:
            continue
        k, v = part.split(":", 1)
        props[k.strip()] = re.sub(r"\s+", " ", v.strip())
    return props


def check_css(index_path: Path) -> list[str]:
    html = index_path.read_text(encoding="utf-8")
    raw_css, rest = extract_style_and_rest(html)
    css = strip_comments(raw_css)
    rules = iter_css_rules(css)
    errors: list[str] = []

    # 1. Unused CSS classes
    used_classes = collect_used_classes(rest)
    css_classes: set[str] = set()
    for _, selector, _ in rules:
        for m in re.finditer(r"\.([a-zA-Z_-][a-zA-Z0-9_-]*)", selector):
            css_classes.add(m.group(1))

    unused = sorted(css_classes - used_classes)
    if unused:
        errors.append(
            f"未使用の CSS クラスが <style> に残っています: {', '.join('.' + c for c in unused)}。"
            "HTML / JS から使われていないセレクタを削除してください。"
        )

    # 2. Duplicate top-level selectors
    top_selectors: dict[str, int] = defaultdict(int)
    for at_header, selector, _ in rules:
        if at_header is None:
            top_selectors[selector] += 1

    for selector, count in sorted(top_selectors.items()):
        if count > 1:
            errors.append(
                f"トップレベルの CSS セレクタ `{selector}` が {count} 回重複宣言されています。"
                "1 つのルールブロックに統合して上書きの死んだ指定をなくしてください。"
            )

    # 3. Mirrored dark / dark-high-contrast custom property blocks must stay identical
    dark_blocks: dict[str, dict[str, str]] = {}
    dark_hc_blocks: dict[str, dict[str, str]] = {}

    for at_header, selector, decls in rules:
        props = extract_custom_props(decls)
        if not props:
            continue
        norm_at = re.sub(r"\s*:\s*", ":", at_header) if at_header else None
        if norm_at is None and selector == ':root[data-theme="dark"]':
            dark_blocks[':root[data-theme="dark"]'] = props
        elif norm_at == "@media (prefers-color-scheme:dark)" and selector == ':root:not([data-theme="light"])':
            dark_blocks['@media (prefers-color-scheme:dark) :root:not([data-theme="light"])'] = props
        elif norm_at in {
            "@media (prefers-contrast:more)",
            "@media (forced-colors:active)",
        } and selector == ':root[data-theme="dark"]':
            dark_hc_blocks[f"{norm_at} {selector}"] = props
        elif norm_at in {
            "@media (prefers-color-scheme:dark) and (prefers-contrast:more)",
            "@media (forced-colors:active) and (prefers-color-scheme:dark)",
        } and selector == ':root:not([data-theme="light"])':
            dark_hc_blocks[f"{norm_at} {selector}"] = props

    def verify_parity(label: str, blocks: dict[str, dict[str, str]]) -> None:
        if len(blocks) < 2:
            return
        names = list(blocks.keys())
        base_name = names[0]
        base = blocks[base_name]
        for other_name in names[1:]:
            other = blocks[other_name]
            if base != other:
                diff_keys = sorted(
                    k for k in (set(base) | set(other)) if base.get(k) != other.get(k)
                )
                errors.append(
                    f"{label} のカスタムプロパティが一致していません（差分: {', '.join(diff_keys)}）。"
                    f"`{base_name}` と `{other_name}` の変数を同じ値にそろえてください。"
                )

    verify_parity("ダークモード", dark_blocks)
    verify_parity("ダーク高コントラスト", dark_hc_blocks)

    return errors


def main() -> int:
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("index.html")
    errors = check_css(target)
    if errors:
        print(f"CSS チェックエラー ({target}):", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1
    print(f"OK: {target} の CSS に未使用クラス・重複トップレベルセレクタ・ダーク変数ドリフトはありません。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
