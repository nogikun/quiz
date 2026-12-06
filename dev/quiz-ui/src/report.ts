import { LEVEL_LABEL, RAW, TYPE_LABEL } from "./data";
import { $ } from "./dom";
import { answerParts, correctParts, evaluate } from "./grading";
import { topicBadge } from "./results-screen";
import { state } from "./state";

// The Markdown report is meant to be pasted into a chat with an AI tutor, so it carries
// the learner's actual answers, not only the scores.
export function buildMarkdownReport(): string {
  const r = evaluate();
  const L: string[] = [];
  L.push(`# 理解度診断レポート: ${RAW.title || "診断テスト"}`);
  if (RAW.source) L.push(`- 出典: ${RAW.source}`);
  L.push(`- 実施日時: ${new Date().toLocaleString("ja-JP")}`);
  L.push(`- モード: ${state.mode === "diagnostic" ? "診断モード" : "練習モード"}`);
  L.push(`- 総合: **${r.correct}/${r.total}問（${r.pct}%）**（正解 ${r.correct} / 誤答 ${r.wrong} / 分からない・未回答 ${r.unknown + r.unanswered}）`);
  L.push("", "## 単元別の理解度");
  r.byTopic.forEach((t) => L.push(`- ${t.name}: ${t.correct}/${t.total} (${t.pct}%) ${topicBadge(t.pct)}`));
  L.push("", "## 認知レベル別の到達度");
  r.byLevel.forEach((l) => L.push(`- ${l.label}: ${l.correct}/${l.total} (${l.pct}%)`));
  L.push("", "## 検出された誤解（多い順）");
  if (!r.misconceptions.length) L.push("- なし");
  r.misconceptions.forEach((m) => {
    L.push(`- **${m.label}**（${m.count}問）${m.feedback ? ": " + m.feedback : ""}`);
    m.occurrences.forEach((o) => L.push(`  - Q${o.questionIndex}（${o.topicName}）${o.detail}${o.reviewHint ? ` ／ 復習: ${o.reviewHint}` : ""}`));
  });
  if (r.blanks.length) {
    L.push("", "## 分からなかった・未回答の問題");
    r.blanks.forEach((b) => L.push(`- Q${b.questionIndex}（${b.topicName} / ${b.levelLabel}・${b.statusLabel}）${b.reviewHint ? ": " + b.reviewHint : ""}`));
  }
  const wrong = r.items.filter((it) => it.outcome === "wrong");
  if (wrong.length) {
    L.push("", "## 誤答した問題の詳細");
    wrong.forEach((it) => {
      L.push("", `### Q${it.index}（${it.q.topicName} / ${LEVEL_LABEL[it.q.level]} / ${TYPE_LABEL[it.q.type]}）`, it.q.stem, "");
      L.push("- あなたの回答: " + answerParts(it.q).join(" ／ "));
      L.push("- 正解: " + correctParts(it.q).join(" ／ "));
    });
  }
  return L.join("\n");
}

export function showToast(msg: string): void {
  const t = $("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  setTimeout(() => t.classList.add("hidden"), 2400);
}

export function copyMarkdownReport(): void {
  const md = buildMarkdownReport();
  const box = $<HTMLTextAreaElement>("copy-fallback");
  const fallback = (msg: string): void => {
    box.value = md;
    box.classList.remove("hidden");
    box.select();
    showToast(msg);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(md).then(() => {
      box.classList.add("hidden");
      showToast("診断レポート（Markdown）をコピーしました");
    }).catch(() => fallback("自動でコピーできなかったため、下の欄に表示しました"));
  } else {
    fallback("下の欄からコピーしてください");
  }
}

export function downloadJsonReport(): void {
  const r = evaluate();
  const payload = {
    title: RAW.title, source: RAW.source || null, completedAt: new Date().toISOString(),
    mode: state.mode, elapsedSeconds: state.elapsed,
    summary: { total: r.total, correct: r.correct, wrong: r.wrong, unknown: r.unknown, unanswered: r.unanswered, percent: r.pct },
    byTopic: r.byTopic, byLevel: r.byLevel, misconceptions: r.misconceptions, blanks: r.blanks,
    answers: r.items.map((it) => ({
      questionId: it.q.id, type: it.q.type, topic: it.q.topicName, level: it.q.level, outcome: it.outcome,
      yourAnswer: answerParts(it.q), correctAnswer: correctParts(it.q), misconceptions: it.hits.map((h) => h.label)
    }))
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = (RAW.title || "diagnostic").replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 48) + "_result.json";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  showToast("結果JSONを保存しました");
}
