import { ALL_QUESTIONS, PASSING, RAW, TYPE_LABEL, levelLabel } from "./data";
import { $ } from "./dom";
import { answerParts, correctParts, evaluate } from "./grading";
import { svg } from "./icons";
import { fmtTime } from "./session";
import { state } from "./state";
import { escHtml, partsHtml, renderAllMath, renderRich } from "./text";
import type { Bucket, Evaluation, Outcome, ReviewFilter } from "./types";

const barClass = (pct: number): string => (pct >= PASSING ? "ok" : pct >= 50 ? "warn" : "bad");
export const topicBadge = (pct: number): string => (pct >= PASSING ? "◎ 習得" : pct >= 50 ? "△ 要確認" : "✕ 重点復習");

export function renderResults(): void {
  const r = evaluate();
  const isSubset = state.activeIds.length < ALL_QUESTIONS.length;
  $("results-sub").textContent = `${RAW.title || "診断テスト"}（${state.mode === "diagnostic" ? "診断モード" : "練習モード"}` +
    (isSubset ? "・弱点再挑戦" : "") + (state.timerEnabled ? `・所要時間 ${fmtTime(state.elapsed)}` : "") + "）";
  $("score-grid").innerHTML = [
    `<div class="score-box"><div class="big">${r.pct}%</div><div class="lbl">総合理解度（${r.correct}/${r.total}問）</div></div>`,
    `<div class="score-box"><div class="big" style="color:var(--ok)">${r.correct}</div><div class="lbl">正解</div></div>`,
    `<div class="score-box"><div class="big" style="color:var(--bad)">${r.wrong}</div><div class="lbl">誤答（誤解あり）</div></div>`,
    `<div class="score-box"><div class="big" style="color:var(--unknown)">${r.unknown + r.unanswered}</div><div class="lbl">分からない・未回答</div></div>`
  ].join("");

  const verdicts: [number, string, string][] = [
    [PASSING, "verdict-master", `判定: 習得済み（目安 ${PASSING}% 以上）。残った誤解と「分からない」だけ確認すれば十分です。`],
    [60, "verdict-close", "判定: あと一歩。大枠は理解できています。下の「検出された誤解」と弱点単元をピンポイントで復習しましょう。"],
    [40, "verdict-review", "判定: 要復習。重要な概念に誤解か抜け漏れがあります。重点復習の単元から見直しましょう。"],
    [-1, "verdict-base", "判定: 基礎から再確認。元の資料の定義と基本例に戻ってから、もう一度解き直すのがおすすめです。"]
  ];
  const [, verdictCls, verdictText] = verdicts.find(([min]) => r.pct >= min) ?? verdicts[verdicts.length - 1];
  const vb = $("verdict-banner");
  vb.className = "verdict-banner " + verdictCls;
  vb.textContent = verdictText;

  const bar = (name: string, b: Bucket & { pct: number }, extra = ""): string =>
    `<div class="bar-row"><div><strong>${escHtml(name)}</strong></div>` +
    `<div class="bar-track"><div class="bar-fill ${barClass(b.pct)}" style="width:${b.pct}%"></div></div>` +
    `<div class="bar-num">${b.correct}/${b.total} (${b.pct}%)${extra}</div></div>`;
  $("topic-bars").innerHTML = r.byTopic.map((t) => bar(t.name, t, " " + topicBadge(t.pct))).join("");
  const weak = r.byTopic.filter((t) => t.pct < PASSING).sort((a, b) => a.pct - b.pct);
  $("topic-note").textContent = weak.length
    ? "優先して復習する単元: " + weak.map((t) => `${t.name}（${t.pct}%）`).join("、")
    : "すべての単元で習得目安をクリアしています。";

  $("level-bars").innerHTML = r.byLevel.map((l) => bar(l.label, l)).join("");
  const avg = (arr: { pct: number }[]): number | null =>
    (arr.length ? Math.round(arr.reduce((s, x) => s + x.pct, 0) / arr.length) : null);
  const lowAvg = avg(r.byLevel.filter((l) => l.level === "remember" || l.level === "understand"));
  const highAvg = avg(r.byLevel.filter((l) => l.level === "apply" || l.level === "analyze"));
  let note = "傾向: 正答率の低い認知レベルの問題を中心に、解説の根拠を確認してください。";
  if (lowAvg !== null && highAvg !== null && lowAvg >= 75 && highAvg < 60) note = "傾向: 用語と仕組みは分かっていますが、具体例への当てはめや比較判断でつまずいています。";
  else if (lowAvg !== null && lowAvg < 60) note = "傾向: 基本の定義や仕組みに抜け漏れがあります。用語と原理の確認から進めると効果的です。";
  else if (r.pct >= PASSING) note = "傾向: 基礎から応用までバランスよく理解できています。";
  $("level-note").textContent = note;

  $("misconception-list").innerHTML = r.misconceptions.length
    ? r.misconceptions.map((m) => `<div class="mis-card">
          <div class="mis-title">${svg("error")}${escHtml(m.label)}${m.count > 1 ? ` <span class="mis-count">${m.count}問で検出</span>` : ""}</div>
          ${m.feedback ? `<div class="mis-body">${renderRich(m.feedback)}</div>` : ""}
          ${m.occurrences.map((o) => `<div class="mis-meta">Q${o.questionIndex}（${escHtml(o.topicName)}）: ${renderRich(o.detail)}` +
            (o.reviewHint ? `<br>復習ポイント: ${renderRich(o.reviewHint)}` : "") + `</div>`).join("")}
        </div>`).join("")
    : `<p class="sub" style="margin:0;">誤答から見つかった誤解はありません。</p>`;

  $("blank-card-wrap").classList.toggle("hidden", !r.blanks.length);
  $("blank-list").innerHTML = r.blanks.map((b) => `<div class="blank-card">
        <strong>Q${b.questionIndex}（${escHtml(b.topicName)} / ${escHtml(b.levelLabel)}・${escHtml(b.statusLabel)}）</strong>
        <div style="margin-top:4px;">${renderRich(b.stem)}</div>
        ${b.reviewHint ? `<div class="hint">復習ポイント: ${renderRich(b.reviewHint)}</div>` : ""}
      </div>`).join("");

  const weakIds = r.items.filter((it) => it.outcome !== "correct").map((it) => it.q.id);
  $("retry-weak-btn").classList.toggle("hidden", !weakIds.length);
  $("retry-weak-btn").innerHTML = svg("refresh") + `間違えた・分からなかった ${weakIds.length} 問だけ再挑戦`;

  renderReviewSection(r);
  renderAllMath($("screen-results"));
}

const STATUS: Record<Outcome, string> = { correct: "✓ 正解", wrong: "✗ 誤答", unknown: "？ 分からない", unanswered: "— 未回答" };

function renderReviewSection(r: Evaluation): void {
  const missed = r.items.filter((x) => x.outcome !== "correct");
  const defs: [ReviewFilter, string][] = [["all", `すべて (${r.items.length})`], ["missed", `誤答・分からないのみ (${missed.length})`],
    ["flagged", `★見直しのみ (${r.items.filter((x) => x.flagged).length})`]];
  $("review-filters").innerHTML = defs.map(([k, label]) =>
    `<button type="button" data-rf="${k}" class="${state.reviewFilter === k ? "active" : ""}">${label}</button>`).join("");
  $("review-filters").querySelectorAll<HTMLButtonElement>("button").forEach((b) => {
    b.onclick = () => {
      state.reviewFilter = (b.dataset.rf || "all") as ReviewFilter;
      renderReviewSection(evaluate());
      renderAllMath($("review-list"));
    };
  });
  const shown = r.items.filter((it) => (state.reviewFilter === "missed" ? it.outcome !== "correct"
    : state.reviewFilter === "flagged" ? it.flagged : true));
  if (!shown.length) { $("review-list").innerHTML = `<p class="sub" style="margin:0;">該当する問題はありません。</p>`; return; }
  $("review-list").innerHTML = shown.map((it) => {
    const cls = it.outcome === "correct" ? "ok" : it.outcome === "wrong" ? "bad" : "unknown";
    const yours = answerParts(it.q);
    const hits = it.hits.map((h) => `<div class="review-ans mis"><strong>検出された誤解:</strong> ${escHtml(h.label)}` +
      (h.feedback ? ` — ${renderRich(h.feedback)}` : "") + `</div>`).join("");
    return `<div class="review-item ${cls}">
        <div class="badges" style="margin-bottom:6px;">
          <span class="badge topic">${escHtml(it.q.topicName)}</span>
          <span class="badge lvl-${it.q.level}">${levelLabel(it.q.level)}</span>
          <span class="badge">${TYPE_LABEL[it.q.type]}</span>
          <span class="badge">${STATUS[it.outcome]}</span>
          ${it.flagged ? `<span class="badge flag">★ 見直し</span>` : ""}
        </div>
        <div class="review-q">Q${it.index}. ${renderRich(it.q.stem)}</div>
        <div class="review-ans"><strong>あなたの回答:</strong><br>${yours.length ? partsHtml(yours) : STATUS[it.outcome]}</div>
        <div class="review-ans"><strong>正解:</strong><br>${partsHtml(correctParts(it.q))}</div>
        ${hits}
        <div class="review-exp"><strong>解説:</strong> ${renderRich(it.q.explanation)}</div>
        ${it.q.reviewHint ? `<div class="review-exp"><strong>復習ポイント:</strong> ${renderRich(it.q.reviewHint)}</div>` : ""}
      </div>`;
  }).join("");
}
