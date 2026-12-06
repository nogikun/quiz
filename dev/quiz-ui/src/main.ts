// Entry point: wires template.html to the app. Bundled into skills/diagnostic-quiz/assets/quiz.js.
import { $ } from "./dom";
import { initDrawer, isDrawerOpen } from "./drawer";
import { evaluate } from "./grading";
import { isIconName, svg } from "./icons";
import { choose, confirmFinish, markUnknown, move, toggleFlag } from "./quiz-screen";
import { buildMarkdownReport, copyMarkdownReport, downloadJsonReport } from "./report";
import { finishQuiz, resumeSession, showScreen, startNewSession, stopTimer } from "./session";
import { renderStartScreen } from "./start-screen";
import { activeQuestions, clearSaved, currentQuestion, setAnswer, shuffleOf, state } from "./state";
import { initTheme } from "./theme";
import type { AutoplayStrategy, Mode } from "./types";

document.querySelectorAll<HTMLButtonElement>(".mode-btn").forEach((btn) => {
  btn.onclick = () => {
    document.querySelectorAll(".mode-btn").forEach((b) => b.classList.remove("sel"));
    btn.classList.add("sel");
    state.mode = (btn.dataset.mode || "diagnostic") as Mode;
    $("start-btn").innerHTML = (state.mode === "diagnostic" ? "診断モード" : "練習モード") + "で開始" + svg("arrow_forward");
  };
});
$("start-btn").onclick = () => startNewSession(null);
$("resume-btn").onclick = resumeSession;
$("prev-btn").onclick = () => move(-1);
$("next-btn").onclick = () => move(1);
$("unknown-btn").onclick = markUnknown;
$("flag-btn").onclick = toggleFlag;
$("finish-top-btn").onclick = confirmFinish;
$("copy-md-btn").onclick = copyMarkdownReport;
$("export-json-btn").onclick = downloadJsonReport;
$("retry-weak-btn").onclick = () => {
  const ids = evaluate().items.filter((it) => it.outcome !== "correct").map((it) => it.q.id);
  if (ids.length) startNewSession(ids);
};
$("retry-all-btn").onclick = () => startNewSession(null);
$("back-start-btn").onclick = () => { stopTimer(); clearSaved(); renderStartScreen(); showScreen("start"); };

// Static buttons declare their icon with data-icon.
document.querySelectorAll<HTMLElement>("[data-icon]").forEach((el) => {
  if (isIconName(el.dataset.icon)) el.insertAdjacentHTML("afterbegin", svg(el.dataset.icon));
});
$("start-btn").insertAdjacentHTML("beforeend", svg("arrow_forward"));
initTheme();
initDrawer();

document.addEventListener("keydown", (e) => {
  if ($("screen-quiz").classList.contains("hidden") || isDrawerOpen()) return;
  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
  const q = currentQuestion();
  if (!q) return;
  if (e.key >= "1" && e.key <= "6" && (q.type === "single" || q.type === "multiple")) {
    const pos = Number(e.key) - 1;
    if (pos < q.options.length) choose(pos);
  } else if (e.key === "ArrowRight") { e.preventDefault(); move(1); }
  else if (e.key === "ArrowLeft") { e.preventDefault(); move(-1); }
  else if (e.key.toLowerCase() === "s") markUnknown();
  else if (e.key.toLowerCase() === "f") toggleFlag();
});

// Test hook used by scripts/smoke_test.py: answer everything with a strategy, then grade.
window.__quizDebug = {
  getState: () => state,
  evaluate: () => evaluate(),
  report: () => buildMarkdownReport(),
  autoplay(strategy: AutoplayStrategy) {
    if (!state.started) startNewSession(null);
    activeQuestions().forEach((q, i) => {
      const s = strategy === "mixed" ? (["correct", "wrong", "unknown"] as const)[i % 3] : strategy;
      const sh = shuffleOf(q);
      delete state.answers[q.id];
      delete state.unknowns[q.id];
      if (s === "unknown") { state.unknowns[q.id] = true; return; }
      const ok = s === "correct";
      if (q.type === "single") {
        const correctPos = sh.correctPos ?? 0;
        setAnswer(q, ok ? correctPos : (correctPos + 1) % q.options.length);
      } else if (q.type === "multiple") {
        setAnswer(q, sh.order.map((o, p) => (q.options[o].correct === ok ? p : -1)).filter((p) => p >= 0));
      } else if (q.type === "order") {
        setAnswer(q, ok ? q.items.map((_, k) => k) : q.items.map((_, k) => q.items.length - 1 - k));
      } else {
        setAnswer(q, ok ? q.answers[0] : (q.traps?.[0]?.answers[0] || "（でたらめな回答）"));
      }
    });
    finishQuiz();
    const r = evaluate();
    return { total: r.total, correct: r.correct, wrong: r.wrong, unknown: r.unknown, unanswered: r.unanswered, misconceptions: r.misconceptions.length };
  }
};

renderStartScreen();
showScreen("start");
