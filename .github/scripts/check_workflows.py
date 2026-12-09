#!/usr/bin/env python3
"""Prevent CI workflow sprawl and orphaned or unused helper scripts."""

from __future__ import annotations

import re
import sys
from pathlib import Path

CANONICAL_WORKFLOW = "check.yml"


def check_workflows(root: Path) -> list[str]:
    errors: list[str] = []
    wf_dir = root / ".github" / "workflows"
    scripts_dir = root / ".github" / "scripts"

    if not wf_dir.is_dir():
        return [
            ".github/workflows ディレクトリがありません。"
            f"チェック用の単一ワークフロー `.github/workflows/{CANONICAL_WORKFLOW}` を作成してください。"
        ]

    workflows = sorted(
        p.name for p in wf_dir.iterdir() if p.is_file() and p.suffix in {".yml", ".yaml"}
    )
    check_workflows_found = [
        name for name in workflows if name == CANONICAL_WORKFLOW or name.startswith("check-")
    ]

    if CANONICAL_WORKFLOW not in workflows:
        errors.append(
            f"単一の自動検出ワークフロー `.github/workflows/{CANONICAL_WORKFLOW}` がありません"
            f"（現在のワークフロー: {workflows}）。"
            f"`check-*.yml` を個別に増やさず `.github/workflows/{CANONICAL_WORKFLOW}` に統合してください。"
        )

    extra_check_wfs = [name for name in check_workflows_found if name != CANONICAL_WORKFLOW]
    if extra_check_wfs:
        errors.append(
            f"チェック用ワークフローが重複しています: {extra_check_wfs}。"
            f"新しいチェックは `.github/scripts/check_*.py` または `test_*.mjs` として追加してください"
            f"（`.github/workflows/{CANONICAL_WORKFLOW}` が自動で実行するため、別ワークフローは不要です）。"
        )

    canonical_path = wf_dir / CANONICAL_WORKFLOW
    if canonical_path.is_file():
        wf_text = canonical_path.read_text(encoding="utf-8")
        if ".github/scripts/check_*.py" not in wf_text or ".github/scripts/test_*.mjs" not in wf_text:
            errors.append(
                f"`.github/workflows/{CANONICAL_WORKFLOW}` が `.github/scripts/check_*.py` と "
                "`.github/scripts/test_*.mjs` の自動検出になっていません。"
                "個別スクリプト名を列挙せずグロブで自動実行するようにしてください。"
            )

    if scripts_dir.is_dir():
        check_py_sources: list[str] = []
        helpers: list[Path] = []
        for path in sorted(scripts_dir.iterdir()):
            if path.is_dir():
                if path.name == "__pycache__":
                    continue
                errors.append(
                    f".github/scripts/{path.name}/: サブディレクトリは自動検出の対象外です。"
                    "チェックは `.github/scripts/check_*.py` または `test_*.mjs` に配置してください。"
                )
                continue
            name = path.name
            if re.fullmatch(r"check_[a-z0-9_]+\.py", name):
                check_py_sources.append(path.read_text(encoding="utf-8"))
            elif re.fullmatch(r"test_[a-z0-9_]+\.mjs", name):
                continue
            elif re.fullmatch(r"_[a-z0-9_]+\.py", name):
                helpers.append(path)
            else:
                errors.append(
                    f".github/scripts/{name}: 命名規則に合わず CI で自動実行されません。"
                    "チェックは `check_*.py` または `test_*.mjs`、共通ヘルパーは `_*.py` にリネームしてください。"
                )

        combined_src = "\n".join(check_py_sources)
        for helper in helpers:
            mod = helper.stem
            if not re.search(rf"\b(?:from\s+{re.escape(mod)}\s+import|import\s+{re.escape(mod)})\b", combined_src):
                errors.append(
                    f".github/scripts/{helper.name}: どの `check_*.py` からも import されていない未使用ヘルパーです。"
                    "不要なら削除してください。"
                )

    return errors


def main() -> int:
    root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(".")
    errors = check_workflows(root)
    if errors:
        print(f"ワークフロー／スクリプト構成エラー ({root}):", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1
    print(f"OK: {root} の CI ワークフローは単一化され、.github/scripts/ に孤立・未使用スクリプトはありません。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
