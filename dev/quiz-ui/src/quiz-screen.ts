import { LETTERS, TYPE_HINT, TYPE_LABEL, levelLabel } from "./data";
import { $ } from "./dom";
import { closeDrawer, isDrawerOpen } from "./drawer";
import { correctParts, grade, hasAnswer, statusOf } from "./grading";
import { svg } from "./icons";
import { finishQuiz } from "./session";
import { activeQuestions, answerOf, currentQuestion, saveState, setAnswer, shuffleOf, state } from "./state";
import { escHtml, partsHtml, renderAllMath, renderRich } from "./text";
import type { Question, QuizFilter, Status } from "./types";

const STATUS_LABEL: Record<Status, string> = { answered: "回答済み", unknown: "分からない", unanswered: "未回答" };
const STATUS_MARK: Record<Status, string> = { answered: "✓", unknown: "?", unanswered: "" };

/* Re-rendering replaces the answer area, so focus has to be put back explicitly. */
const focusFeedback = (): void => document.querySelector<HTMLElement>("#feedback .fb-head")?.focus();
const focusOption = (pos: number): void => $("options").querySelectorAll<HTMLButtonElement>(".option")[pos]?.focus();

function matchesFilter(q: Question): boolean {
  switch (state.filter) {
    case "unanswered": return statusOf(q) === "unanswered";
    case "unknown": return statusOf(q) === "unknown";
    case "flagged": return !!state.flags[q.id];
    default: return true;
  }
}

function visibleIndices(): number[] {
  const res: number[] = [];
  activeQuestions().forEach((q, idx) => { if (matchesFilter(q)) res.push(idx); });
  return res;
}

function renderFilters(): void {
  const defs: [QuizFilter, string][] = [["all", "すべて"], ["unanswered", "未回答"], ["unknown", "分からない"], ["flagged", "★見直し"]];
  $("filters").innerHTML = defs.map(([k, label]) =>
    `<button type="button" data-f="${k}" class="${state.filter === k ? "active" : ""}">${label}</button>`).join("");
  $("filters").querySelectorAll<HTMLButtonElement>("button").forEach((btn) => {
    btn.onclick = () => {
      state.filter = (btn.dataset.f || "all") as QuizFilter;
      const vis = visibleIndices();
      if (vis.length && !vis.includes(state.current)) state.current = vis[0];
      renderQuiz();
    };
  });
}

function renderSidebar(): void {
  const host = $("sb-list");
  host.innerHTML = "";
  const groups = new Map<string, { name: string; items: { q: Question; idx: number }[] }>();
  activeQuestions().forEach((q, idx) => {
    let g = groups.get(q.topicId);
    if (!g) {
      g = { name: q.topicName, items: [] };
      groups.set(q.topicId, g);
    }
    g.items.push({ q, idx });
  });
  groups.forEach((g) => {
    const div = document.createElement("div");
    div.className = "sb-topic";
    div.innerHTML = `<h4>${escHtml(g.name)}</h4>`;
    const chips = document.createElement("div");
    chips.className = "chips";
    g.items.forEach(({ q, idx }) => {
      const b = document.createElement("button");
      b.type = "button";
      const st = statusOf(q);
      b.className = "chip " + st + (state.flags[q.id] ? " flagged" : "") +
        (idx === state.current ? " current" : "") + (matchesFilter(q) ? "" : " dim");
      b.innerHTML = (STATUS_MARK[st] ? `<span class="mk" aria-hidden="true">${STATUS_MARK[st]}</span>` : "") + String(idx + 1);
      b.setAttribute("aria-label", `問題 ${idx + 1}（${STATUS_LABEL[st]}${state.flags[q.id] ? "・見直し" : ""}）`);
      if (idx === state.current) b.setAttribute("aria-current", "true");
      b.onclick = () => {
        state.current = idx;
        renderQuiz();
        if (isDrawerOpen()) closeDrawer($("stem"));
        else $("stem").focus();
      };
      chips.appendChild(b);
    });
    div.appendChild(chips);
    host.appendChild(div);
  });
}

// Counter, progress bar and sidebar: cheap to refresh while the user types a short answer.
function renderChrome(): void {
  const qs = activeQuestions();
  // "Done" counts answers and "don't know" alike; the held ones are named so the two never look the same.
  const answered = qs.filter((q) => statusOf(q) !== "unanswered").length;
  const held = qs.filter((q) => statusOf(q) === "unknown").length;
  $("mode-pill").textContent = state.mode === "diagnostic" ? "診断モード" : "練習モード";
  $("counter").innerHTML = `<span class="wide-only">${qs.length}問中${answered}問対応済み${held ? `（保留${held}問）` : ""}</span>` +
    `<span class="narrow-only">${answered}/${qs.length} 完了</span>`;
  $("progress-fill").style.width = (qs.length ? (answered / qs.length) * 100 : 0) + "%";
  renderSidebar();
}

function practiceFeedbackHtml(q: Question): { cls: string; html: string } {
  const g = grade(q);
  const hint = q.reviewHint ? `<div class="fb-hint">復習ポイント: ${renderRich(q.reviewHint)}</div>` : "";
  const tail = `<div class="fb-correct"><strong>正解:</strong><br>${partsHtml(correctParts(q))}</div>` +
    `<div class="fb-correct"><strong>解説:</strong> ${renderRich(q.explanation)}</div>` + hint;
  if (g.outcome === "correct") {
    return { cls: "ok", html: `<div class="fb-head" tabindex="-1">${svg("check_circle")}正解です</div><div>${renderRich(q.explanation)}</div>` + hint };
  }
  if (g.outcome === "wrong") {
    const hits = g.hits.map((h) =>
      `<div class="fb-hit"><div class="fb-mis">よくある誤解: ${escHtml(h.label)}</div>` +
      `<div class="fb-detail">${renderRich(h.detail)}</div>` +
      (h.feedback ? `<div>${renderRich(h.feedback)}</div>` : "") + `</div>`).join("");
    return { cls: "bad", html: `<div class="fb-head" tabindex="-1">${svg("cancel")}不正解</div>${hits}${tail}` };
  }
  return { cls: "unknown", html: `<div class="fb-head" tabindex="-1">${svg("help")}「分からない」として記録しました</div>${tail}` };
}

function renderAnswerArea(q: Question, locked: boolean, showFb: boolean): void {
  const host = $("options");
  host.innerHTML = "";
  const sh = shuffleOf(q);

  if (q.type === "single" || q.type === "multiple") {
    const multi = q.type === "multiple";
    const picked = new Set<number>(q.type === "multiple" ? (answerOf(q) ?? []) : [answerOf(q)].filter((a): a is number => a !== undefined));
    sh.order.forEach((origIdx, pos) => {
      const opt = q.options[origIdx];
      const btn = document.createElement("button");
      btn.type = "button";
      let cls = "option" + (multi ? " multi" : "") + (picked.has(pos) ? " sel" : "");
      let tag = "";
      if (showFb) {
        if (opt.correct && (picked.has(pos) || !multi)) { cls += " correct"; tag = "✓ 正解"; }
        else if (opt.correct) { cls += " missed"; tag = "✓ 正解（選び漏れ）"; }
        else if (picked.has(pos)) { cls += " wrong"; tag = "× 選んだ誤答"; }
      }
      btn.className = cls;
      btn.disabled = locked;
      btn.setAttribute("aria-pressed", picked.has(pos) ? "true" : "false");
      btn.innerHTML = `<span class="ind" aria-hidden="true">${multi && picked.has(pos) ? svg("check") : ""}</span>` +
        `<span class="key">${LETTERS[pos]}</span><span class="opt-body">${renderRich(opt.text)}</span>` +
        (tag ? `<span class="opt-tag">${tag}</span>` : "");
      btn.onclick = () => choose(pos);
      host.appendChild(btn);
    });
  } else if (q.type === "order") {
    const work = state.orderWork[q.id] || sh.order.slice();
    const ul = document.createElement("ol");
    ul.className = "order-list";
    work.forEach((origIdx, i) => {
      const li = document.createElement("li");
      let cls = "order-row";
      let tag = "";
      if (showFb && hasAnswer(q)) {
        cls += origIdx === i ? " correct" : " wrong";
        tag = origIdx === i ? "✓ 正しい位置" : "× 位置が違う";
      }
      li.className = cls;
      li.innerHTML = `<span class="key">${i + 1}</span><span class="opt-body">${renderRich(q.items[origIdx])}</span>` +
        (tag ? `<span class="opt-tag">${tag}</span>` : "") +
        `<button type="button" class="btn mv" data-d="-1" aria-label="上へ移動" ${locked || i === 0 ? "disabled" : ""}>${svg("arrow_upward")}</button>` +
        `<button type="button" class="btn mv" data-d="1" aria-label="下へ移動" ${locked || i === work.length - 1 ? "disabled" : ""}>${svg("arrow_downward")}</button>`;
      li.querySelectorAll<HTMLButtonElement>(".mv").forEach((b) => { b.onclick = () => moveItem(i, Number(b.dataset.d)); });
      ul.appendChild(li);
    });
    host.appendChild(ul);
  } else {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "short-input";
    input.placeholder = q.placeholder || "ここに入力";
    input.value = answerOf(q) ?? "";
    input.disabled = locked;
    input.setAttribute("aria-label", "回答");
    input.oninput = () => {
      if (input.value.trim()) { setAnswer(q, input.value); delete state.unknowns[q.id]; }
      else delete state.answers[q.id];
      renderChrome();
      updateConfirm(q);
      saveState();
    };
    input.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) confirmAnswer(); };
    host.appendChild(input);
  }

  // Multi-step answers need an explicit "done" in practice mode (to show feedback)
  // and, for ordering, also in diagnostic mode (the starting order is not an answer).
  const needsConfirm = !locked && q.type !== "single" &&
    (state.mode === "practice" || (q.type === "order" && !hasAnswer(q)));
  const row = document.createElement("div");
  row.className = "confirm-row" + (needsConfirm ? "" : " hidden");
  row.innerHTML = `<button type="button" id="confirm-btn" class="btn primary">${q.type === "order" ? "この順番で回答する" : "回答を確定"}</button>`;
  host.appendChild(row);
  $("confirm-btn").onclick = confirmAnswer;
  updateConfirm(q);
}

function updateConfirm(q: Question): void {
  const btn = document.getElementById("confirm-btn") as HTMLButtonElement | null;
  if (btn) btn.disabled = q.type !== "order" && !hasAnswer(q);
}

export function renderQuiz(): void {
  const qs = activeQuestions();
  if (!qs.length) return;
  state.current = Math.max(0, Math.min(state.current, qs.length - 1));
  renderFilters();
  renderChrome();

  const q = qs[state.current];
  const locked = !!state.locked[q.id];
  const showFb = state.mode === "practice" && locked;
  $("badges").innerHTML = [
    `<span class="badge topic">${escHtml(q.topicName)}</span>`,
    `<span class="badge lvl-${q.level}">${levelLabel(q.level)}</span>`,
    `<span class="badge">${TYPE_LABEL[q.type]}</span>`,
    `<span class="badge">Q${state.current + 1} / ${qs.length}</span>`
  ].join("");
  $("stem").innerHTML = renderRich(q.stem);
  $("type-hint").textContent = TYPE_HINT[q.type];
  renderAnswerArea(q, locked, showFb);

  const fb = $("feedback");
  if (showFb) {
    const f = practiceFeedbackHtml(q);
    fb.className = "feedback-box " + f.cls;
    fb.innerHTML = f.html;
  } else {
    fb.className = "hidden";
    fb.innerHTML = "";
  }

  const unknownBtn = $<HTMLButtonElement>("unknown-btn");
  unknownBtn.className = "btn unknown-btn" + (state.unknowns[q.id] ? " active" : "");
  unknownBtn.disabled = locked;
  $("flag-btn").className = "btn" + (state.flags[q.id] ? " flagged" : "");
  $("flag-btn").innerHTML = svg(state.flags[q.id] ? "star" : "star_outline") + (state.flags[q.id] ? "見直し中" : "見直し");
  const vis = visibleIndices();
  const posInVis = vis.indexOf(state.current);
  $<HTMLButtonElement>("prev-btn").disabled = posInVis <= 0;
  $("next-btn").innerHTML = (posInVis >= vis.length - 1 ? "採点して診断を見る" : "次へ") + svg("arrow_forward");
  renderAllMath($("screen-quiz"));
  saveState();
}

export function choose(pos: number): void {
  const q = currentQuestion();
  if (!q || state.locked[q.id]) return;
  if (q.type === "single") {
    setAnswer(q, pos);
    if (state.mode === "practice") state.locked[q.id] = true;
  } else if (q.type === "multiple") {
    const set = new Set(answerOf(q) ?? []);
    if (set.has(pos)) set.delete(pos); else set.add(pos);
    if (set.size) setAnswer(q, Array.from(set).sort((x, y) => x - y));
    else delete state.answers[q.id];
  } else {
    return;
  }
  delete state.unknowns[q.id];
  renderQuiz();
  if (state.locked[q.id]) focusFeedback();
  else focusOption(pos);
}

function moveItem(i: number, d: number): void {
  const q = currentQuestion();
  if (!q || q.type !== "order" || state.locked[q.id]) return;
  const work = (state.orderWork[q.id] || shuffleOf(q).order).slice();
  const j = i + d;
  if (j < 0 || j >= work.length) return;
  [work[i], work[j]] = [work[j], work[i]];
  state.orderWork[q.id] = work;
  if (hasAnswer(q)) setAnswer(q, work.slice());
  renderQuiz();
  // Keep focus on the moved item: same arrow if it is still enabled, otherwise the other one.
  const row = $("options").querySelectorAll(".order-row")[j];
  (row?.querySelector<HTMLButtonElement>(`.mv[data-d="${d}"]:not(:disabled)`) ?? row?.querySelector<HTMLButtonElement>(".mv:not(:disabled)"))?.focus();
}

function confirmAnswer(): void {
  const q = currentQuestion();
  if (!q || state.locked[q.id]) return;
  if (q.type === "order") setAnswer(q, (state.orderWork[q.id] || shuffleOf(q).order).slice());
  if (!hasAnswer(q)) return;
  delete state.unknowns[q.id];
  if (state.mode === "practice") state.locked[q.id] = true;
  renderQuiz();
  if (state.locked[q.id]) focusFeedback();
  else $("next-btn").focus();
}

export function markUnknown(): void {
  const q = currentQuestion();
  if (!q || state.locked[q.id]) return;
  if (state.unknowns[q.id]) {
    delete state.unknowns[q.id];
  } else {
    delete state.answers[q.id];
    state.unknowns[q.id] = true;
    if (state.mode === "practice") state.locked[q.id] = true;
  }
  renderQuiz();
  if (state.locked[q.id]) focusFeedback(); // the unknown button is disabled now
}

export function toggleFlag(): void {
  const q = currentQuestion();
  if (!q) return;
  if (state.flags[q.id]) delete state.flags[q.id]; else state.flags[q.id] = true;
  renderQuiz();
}

export function move(delta: number): void {
  const vis = visibleIndices();
  if (!vis.length) return;
  const pos = vis.indexOf(state.current);
  if (delta > 0 && pos >= vis.length - 1) { confirmFinish(); return; }
  state.current = vis[Math.max(0, Math.min(vis.length - 1, (pos === -1 ? 0 : pos) + delta))];
  renderQuiz();
}

export function confirmFinish(): void {
  const left = activeQuestions().filter((q) => statusOf(q) === "unanswered").length;
  if (left > 0 && !window.confirm(`未回答の問題が ${left} 問あります。このまま採点して診断結果を表示しますか？`)) return;
  finishQuiz();
}
