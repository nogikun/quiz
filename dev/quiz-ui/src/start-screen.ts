import { ALL_QUESTIONS, LEVEL_LABEL, LEVEL_ORDER, PASSING, RAW, TYPE_LABEL } from "./data";
import { $ } from "./dom";
import { loadState } from "./state";
import { escHtml } from "./text";
import type { Level, QuestionType } from "./types";

export function renderStartScreen(): void {
  $("start-title").textContent = RAW.title || "理解度診断テスト";
  const sub = [RAW.subtitle, RAW.source ? "出典: " + RAW.source : ""].filter(Boolean);
  $("start-sub").textContent = sub.join(" ／ ") || "単元別・難易度別の到達度と、つまずいている誤解を診断します。";
  const lvl: Partial<Record<Level, number>> = {};
  const typ: Partial<Record<QuestionType, number>> = {};
  ALL_QUESTIONS.forEach((q) => {
    lvl[q.level] = (lvl[q.level] || 0) + 1;
    typ[q.type] = (typ[q.type] || 0) + 1;
  });
  const pills = [
    `<span class="pill">全 <b>${ALL_QUESTIONS.length}</b> 問</span>`,
    `<span class="pill"><b>${RAW.topics.length}</b> 単元</span>`,
    `<span class="pill">習得目安 <b>${PASSING}%</b></span>`
  ];
  LEVEL_ORDER.forEach((l) => { if (lvl[l]) pills.push(`<span class="pill">${LEVEL_LABEL[l]} <b>${lvl[l]}</b></span>`); });
  (Object.keys(TYPE_LABEL) as QuestionType[]).forEach((t) => {
    if (typ[t]) pills.push(`<span class="pill">${TYPE_LABEL[t]} <b>${typ[t]}</b></span>`);
  });
  $("start-meta").innerHTML = pills.join("");
  $("start-topics").innerHTML = RAW.topics.map((t) => {
    const obj = t.objective ? `<div class="t-meta">${escHtml(t.objective)}</div>` : "";
    return `<div class="topic-item"><div class="t-name">${escHtml(t.name)}（${t.questions.length}問）</div>${obj}</div>`;
  }).join("");
  const saved = loadState();
  $("resume-btn").classList.toggle("hidden", !(saved && saved.started && !saved.finished));
}
