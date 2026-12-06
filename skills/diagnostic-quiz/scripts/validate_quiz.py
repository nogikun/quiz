#!/usr/bin/env python3
"""Validate a diagnostic-quiz JSON file against quality and schema rules.

Usage:
    python validate_quiz.py path/to/quiz.json

Exit code:
    0 if no ERRORs (WARNs are allowed)
    1 if one or more ERRORs exist
    2 on CLI / I/O usage error
"""
from __future__ import annotations

import json
import random
import re
import sys
from pathlib import Path
from typing import Any

VALID_LEVELS = ("remember", "understand", "apply", "analyze")
LEVEL_JA = {
    "remember": "知識",
    "understand": "理解",
    "apply": "適用",
    "analyze": "分析",
}

ABSOLUTE_JA = re.compile(r"(常に|絶対に|すべて(?:の)?|一切|決して|のみ(?=[。、\s]|$))")
ABSOLUTE_EN = re.compile(r"\b(always|never|all|none|only|every)\b", re.IGNORECASE)
ALL_OF_ABOVE = re.compile(
    r"(上記(?:の)?すべて|すべて当てはまる|どれも当てはまらない|該当(?:するものは)?なし|\b(?:all|none)\s+of\s+the\s+above\b)",
    re.IGNORECASE,
)

TOP_ALLOWED = {"title", "subtitle", "source", "passingScore", "topics"}
TOPIC_ALLOWED = {"id", "name", "objective", "questions"}
QUESTION_ALLOWED = {"id", "level", "stem", "options", "explanation", "reviewHint"}
OPTION_ALLOWED = {"text", "correct", "misconception", "feedback"}


def _is_non_empty_str(val: Any) -> bool:
    return isinstance(val, str) and bool(val.strip())


def balanced_correct_positions(n: int, option_counts: list[int], seed: int = 20261206) -> list[int]:
    """Generate balanced target positions with no streak longer than 2."""
    rng = random.Random(seed)
    counts = [0] * max(option_counts, default=4)
    positions: list[int] = []
    for i in range(n):
        k = option_counts[i]
        candidates = list(range(k))
        if len(positions) >= 2 and positions[-1] == positions[-2]:
            forbidden = positions[-1]
            filtered = [c for c in candidates if c != forbidden]
            if filtered:
                candidates = filtered
        min_count = min(counts[c] for c in candidates)
        best = [c for c in candidates if counts[c] == min_count]
        chosen = rng.choice(best)
        positions.append(chosen)
        counts[chosen] += 1
    return positions


def validate_data(data: Any) -> tuple[list[str], list[str], dict[str, Any]]:
    errors: list[str] = []
    warns: list[str] = []
    stats: dict[str, Any] = {
        "topic_count": 0,
        "question_count": 0,
        "levels": {lvl: 0 for lvl in VALID_LEVELS},
        "position_dist": {},
        "max_streak": 0,
    }

    if not isinstance(data, dict):
        errors.append("ルートはJSONオブジェクトである必要があります。")
        return errors, warns, stats

    extra_top = set(data.keys()) - TOP_ALLOWED
    if extra_top:
        warns.append(f"ルートに未知のキーがあります: {sorted(extra_top)}")

    if not _is_non_empty_str(data.get("title")):
        errors.append("title は空でない文字列が必須です。")

    ps = data.get("passingScore", 80)
    if not isinstance(ps, int) or isinstance(ps, bool) or not (1 <= ps <= 100):
        errors.append(f"passingScore は 1〜100 の整数である必要があります: {ps!r}")

    topics = data.get("topics")
    if not isinstance(topics, list) or not topics:
        errors.append("topics は1件以上の配列である必要があります。")
        return errors, warns, stats

    stats["topic_count"] = len(topics)
    topic_ids: set[str] = set()
    question_ids: set[str] = set()
    option_counts: list[int] = []
    per_topic_counts: list[tuple[str, int]] = []

    for t_idx, topic in enumerate(topics, start=1):
        if not isinstance(topic, dict):
            errors.append(f"topics[{t_idx}] がオブジェクトではありません。")
            continue

        extra_t = set(topic.keys()) - TOPIC_ALLOWED
        if extra_t:
            warns.append(f"topics[{t_idx}] に未知のキーがあります: {sorted(extra_t)}")

        tid = topic.get("id")
        tname = topic.get("name")
        t_label = f"topic:{tid or t_idx}"

        if not _is_non_empty_str(tid):
            errors.append(f"[{t_label}] id が空または文字列ではありません。")
        elif tid in topic_ids:
            errors.append(f"[{t_label}] 単元 id '{tid}' が重複しています。")
        else:
            topic_ids.add(tid)

        if not _is_non_empty_str(tname):
            errors.append(f"[{t_label}] name が空または文字列ではありません。")
            tname = t_label

        questions = topic.get("questions")
        if not isinstance(questions, list) or not questions:
            errors.append(f"[{tname}] questions は1件以上の配列である必要があります。")
            continue

        per_topic_counts.append((tname, len(questions)))

        for q_idx, q in enumerate(questions, start=1):
            if not isinstance(q, dict):
                errors.append(f"[{tname} #{q_idx}] 問題がオブジェクトではありません。")
                continue

            qid = q.get("id")
            qtag = f"[{tname} / {qid or f'#{q_idx}'}]"

            extra_q = set(q.keys()) - QUESTION_ALLOWED
            if extra_q:
                warns.append(f"{qtag} 未知のキーがあります: {sorted(extra_q)}")

            if not _is_non_empty_str(qid):
                errors.append(f"{qtag} id が空または文字列ではありません。")
            elif qid in question_ids:
                errors.append(f"{qtag} 問題 id '{qid}' が重複しています。")
            else:
                question_ids.add(qid)

            level = q.get("level")
            if level not in VALID_LEVELS:
                errors.append(f"{qtag} level は {VALID_LEVELS} のいずれかである必要があります: {level!r}")
            else:
                stats["levels"][level] += 1

            if not _is_non_empty_str(q.get("stem")):
                errors.append(f"{qtag} stem（問題文）が空です。")

            if not _is_non_empty_str(q.get("explanation")):
                errors.append(f"{qtag} explanation（全体解説）が空です。")

            if not _is_non_empty_str(q.get("reviewHint")):
                warns.append(f"{qtag} reviewHint（復習ポイント）が未設定です。")

            options = q.get("options")
            if not isinstance(options, list) or not (3 <= len(options) <= 5):
                errors.append(f"{qtag} options は3〜5件の配列である必要があります。")
                continue

            if len(options) != 4:
                warns.append(f"{qtag} 選択肢数が {len(options)} 件です（原則4択を推奨）。")

            option_counts.append(len(options))
            correct_indices: list[int] = []
            seen_texts: set[str] = set()
            opt_lengths: list[tuple[int, bool]] = []

            for o_idx, opt in enumerate(options, start=1):
                if not isinstance(opt, dict):
                    errors.append(f"{qtag} option[{o_idx}] がオブジェクトではありません。")
                    continue

                extra_o = set(opt.keys()) - OPTION_ALLOWED
                if extra_o:
                    warns.append(f"{qtag} option[{o_idx}] に未知のキーがあります: {sorted(extra_o)}")

                text = opt.get("text")
                is_correct = opt.get("correct")

                if not _is_non_empty_str(text):
                    errors.append(f"{qtag} option[{o_idx}] の text が空です。")
                    continue

                norm = re.sub(r"\s+", " ", text.strip()).lower()
                if norm in seen_texts:
                    errors.append(f"{qtag} 重複する選択肢があります: {text!r}")
                seen_texts.add(norm)

                if not isinstance(is_correct, bool):
                    errors.append(f"{qtag} option[{o_idx}] の correct は真偽値である必要があります。")
                    continue

                opt_lengths.append((len(text.strip()), is_correct))

                if is_correct:
                    correct_indices.append(o_idx)
                else:
                    if not _is_non_empty_str(opt.get("misconception")):
                        errors.append(f"{qtag} 誤答 option[{o_idx}] に misconception（誤解ラベル）がありません。")
                    if not _is_non_empty_str(opt.get("feedback")):
                        errors.append(f"{qtag} 誤答 option[{o_idx}] に feedback（誤解の解説）がありません。")

                if ALL_OF_ABOVE.search(text):
                    warns.append(f"{qtag} option[{o_idx}] に「上記すべて／該当なし」系表現があります: {text!r}")
                if ABSOLUTE_JA.search(text) or ABSOLUTE_EN.search(text):
                    warns.append(f"{qtag} option[{o_idx}] に極端な語句があります（ヒントになりやすい）: {text!r}")

            if len(correct_indices) != 1:
                errors.append(f"{qtag} 正解（correct: true）はちょうど1件必要ですが、{len(correct_indices)} 件あります。")
            else:
                corr_lens = [ln for ln, c in opt_lengths if c]
                dist_lens = [ln for ln, c in opt_lengths if not c]
                if corr_lens and dist_lens:
                    avg_dist = sum(dist_lens) / len(dist_lens)
                    if corr_lens[0] > avg_dist * 1.6 and (corr_lens[0] - avg_dist) > 20:
                        warns.append(
                            f"{qtag} 正解選択肢だけ長すぎます（正解 {corr_lens[0]} 文字 vs 誤答平均 {avg_dist:.0f} 文字）。"
                        )

            stats["question_count"] += 1

    total = stats["question_count"]
    if total > 0:
        rem = stats["levels"]["remember"]
        rem_ratio = rem / total
        if rem == total:
            errors.append("全問が remember（知識）のみです。理解・適用・分析の問題を含めてください。")
        elif rem_ratio > 0.40:
            warns.append(f"remember（知識）の比率が高すぎます（{rem}/{total} = {rem_ratio*100:.0f}%、目安30%以下）。")

        higher = stats["levels"]["apply"] + stats["levels"]["analyze"]
        if total >= 4 and higher == 0:
            warns.append("apply（適用）および analyze（分析）の問題が0問です。実践的な理解を測る問題を追加してください。")

        if total >= 4:
            for tname, cnt in per_topic_counts:
                if cnt < 2:
                    warns.append(f"単元「{tname}」の問題数が {cnt} 問のみです（単元診断のため2問以上を推奨）。")

        if option_counts and not errors:
            positions = balanced_correct_positions(len(option_counts), option_counts)
            letters = "ABCDE"
            dist: dict[str, int] = {}
            for p in positions:
                key = letters[p]
                dist[key] = dist.get(key, 0) + 1
            max_run = 1
            run = 1
            for i in range(1, len(positions)):
                if positions[i] == positions[i - 1]:
                    run += 1
                    max_run = max(max_run, run)
                else:
                    run = 1
            stats["position_dist"] = dict(sorted(dist.items()))
            stats["max_streak"] = max_run
            if max_run > 2:
                errors.append(f"バランスシャッフル検証で正解位置が {max_run} 連続しました（内部エラー）。")

    return errors, warns, stats


def validate_file(path: Path) -> tuple[list[str], list[str], dict[str, Any]]:
    raw = path.read_text(encoding="utf-8")
    data = json.loads(raw)
    return validate_data(data)


def main(argv: list[str]) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if len(argv) != 2:
        print("Usage: python validate_quiz.py path/to/quiz.json", file=sys.stderr)
        return 2

    path = Path(argv[1])
    if not path.is_file():
        print(f"ERROR: ファイルが見つかりません: {path}", file=sys.stderr)
        return 2

    try:
        errors, warns, stats = validate_file(path)
    except json.JSONDecodeError as exc:
        print(f"ERROR: JSON構文エラー: {exc}", file=sys.stderr)
        return 1

    print(f"Validated: {path}")
    print(f"  単元数: {stats['topic_count']}  問題数: {stats['question_count']}")
    lvl_summary = " / ".join(f"{LEVEL_JA[k]}:{stats['levels'][k]}" for k in VALID_LEVELS)
    print(f"  認知レベル: {lvl_summary}")
    if stats["position_dist"]:
        print(f"  シャッフル分布例: {stats['position_dist']} (最大連続: {stats['max_streak']})")
    for w in warns:
        print(f"  WARN  {w}")
    for e in errors:
        print(f"  ERROR {e}")
    print(f"  => {len(errors)} error(s), {len(warns)} warning(s)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
