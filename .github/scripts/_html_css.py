"""Shared HTML/CSS extraction and parsing helpers for .github/scripts checks."""

from __future__ import annotations

import re


def strip_css_comments(css: str) -> str:
    return re.sub(r"/\*.*?\*/", "", css, flags=re.S)


def extract_style_and_rest(html: str) -> tuple[str, str]:
    m = re.search(r"<style>(.*?)</style>", html, re.S)
    if not m:
        raise ValueError("index.html に <style> ブロックが見つかりません。")
    return m.group(1), html[: m.start()] + html[m.end() :]


def normalize_media_header(at_header: str) -> str:
    collapsed = re.sub(r"\s+", " ", at_header.strip())
    return re.sub(r"\s*:\s*", ":", collapsed)


def iter_css_rules(css: str) -> list[tuple[str | None, str, str]]:
    """Return list of (normalized_media_header_or_None, selector, declarations)."""
    rules: list[tuple[str | None, str, str]] = []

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
                parse_block(body, normalize_media_header(header))
            elif header.startswith("@"):
                pass
            else:
                rules.append((at_header, header, body.strip()))
            pos = j

    parse_block(strip_css_comments(css), None)
    return rules
