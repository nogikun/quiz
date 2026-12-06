#!/usr/bin/env python3
"""Build a self-contained single-file diagnostic HTML quiz from quiz.json.

Usage:
    python build_quiz.py path/to/quiz.json path/to/output.html [--skip-validate]
"""
from __future__ import annotations

import argparse
import html
import json
import sys
from pathlib import Path

from validate_quiz import validate_data

PLACEHOLDER_DATA = "__QUIZ_DATA_JSON__"
PLACEHOLDER_TITLE = "__QUIZ_PAGE_TITLE__"


def safe_json_for_script(data: object) -> str:
    """Serialize JSON so it can be safely embedded inside a <script> tag."""
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    return (
        raw.replace("</", "<\\/")
        .replace("<!--", "<\\!--")
        .replace("\u2028", "\\u2028")
        .replace("\u2029", "\\u2029")
    )


def build_html(quiz_path: Path, out_path: Path, skip_validate: bool = False) -> int:
    if not quiz_path.is_file():
        print(f"ERROR: 入力JSONが見つかりません: {quiz_path}", file=sys.stderr)
        return 2

    try:
        data = json.loads(quiz_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        print(f"ERROR: JSON構文エラー: {exc}", file=sys.stderr)
        return 1

    if not skip_validate:
        errors, warns, _ = validate_data(data)
        for w in warns:
            print(f"WARN  {w}")
        if errors:
            for e in errors:
                print(f"ERROR {e}", file=sys.stderr)
            print(f"検証エラーが {len(errors)} 件あるためビルドを中止しました。", file=sys.stderr)
            return 1

    template_path = Path(__file__).resolve().parent / "template.html"
    if not template_path.is_file():
        print(f"ERROR: テンプレートが見つかりません: {template_path}", file=sys.stderr)
        return 2

    tpl = template_path.read_text(encoding="utf-8")
    if PLACEHOLDER_DATA not in tpl or PLACEHOLDER_TITLE not in tpl:
        print("ERROR: template.html に必要なプレースホルダーがありません。", file=sys.stderr)
        return 2

    page_title = html.escape(str(data.get("title") or "理解度診断テスト"), quote=True)
    embedded_json = safe_json_for_script(data)

    rendered = tpl.replace(PLACEHOLDER_TITLE, page_title).replace(PLACEHOLDER_DATA, embedded_json)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(rendered, encoding="utf-8")

    total_q = sum(len(t.get("questions", [])) for t in data.get("topics", []))
    print(f"Built: {out_path} ({len(data.get('topics', []))} 単元, {total_q} 問, {len(rendered.encode('utf-8')):,} bytes)")
    return 0


def main(argv: list[str]) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description="Build single-file diagnostic HTML quiz.")
    parser.add_argument("quiz_json", type=Path, help="Input quiz.json path")
    parser.add_argument("output_html", type=Path, help="Output .html path")
    parser.add_argument("--skip-validate", action="store_true", help="Skip validation before build")
    args = parser.parse_args(argv[1:])
    return build_html(args.quiz_json, args.output_html, skip_validate=args.skip_validate)


if __name__ == "__main__":
    sys.exit(main(sys.argv))
