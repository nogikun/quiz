import { $ } from "./dom";
import { renderQuiz } from "./quiz-screen";
import { renderResults } from "./results-screen";
import { activeQuestions, buildShuffleFor, freshState, loadState, saveState, setState, state } from "./state";

type ScreenName = "start" | "quiz" | "results";

export function showScreen(name: ScreenName): void {
  (["start", "quiz", "results"] as const).forEach((s) => $("screen-" + s).classList.toggle("hidden", s !== name));
  window.scrollTo({ top: 0 }); // a new screen starts at its top, wherever the previous one was scrolled
}

/* =====================  TIMER  ===================== */
let timerHandle: ReturnType<typeof setInterval> | null = null;

export function fmtTime(sec: number): string {
  return String(Math.floor(sec / 60)).padStart(2, "0") + ":" + String(sec % 60).padStart(2, "0");
}

export function startTimer(): void {
  stopTimer();
  $("timer").classList.toggle("hidden", !state.timerEnabled);
  if (!state.timerEnabled) return;
  $("timer").textContent = fmtTime(state.elapsed);
  timerHandle = setInterval(() => {
    state.elapsed++;
    $("timer").textContent = fmtTime(state.elapsed);
    if (state.elapsed % 5 === 0) saveState();
  }, 1000);
}

export function stopTimer(): void {
  if (timerHandle) { clearInterval(timerHandle); timerHandle = null; }
}

/* =====================  SESSIONS  ===================== */
/** ids: retry only these questions; null for the whole quiz. */
export function startNewSession(ids: string[] | null): void {
  const next = freshState(state.mode);
  if (ids && ids.length) next.activeIds = ids.slice();
  next.started = true;
  next.timerEnabled = $<HTMLInputElement>("timer-opt").checked;
  setState(next);
  state.shuffle = buildShuffleFor(activeQuestions());
  saveState();
  showScreen("quiz");
  renderQuiz();
  startTimer();
}

export function resumeSession(): void {
  const saved = loadState();
  if (!saved) return;
  setState(saved);
  $<HTMLInputElement>("timer-opt").checked = !!state.timerEnabled;
  showScreen("quiz");
  renderQuiz();
  startTimer();
}

export function finishQuiz(): void {
  stopTimer();
  state.finished = true;
  saveState();
  $("copy-fallback").classList.add("hidden");
  showScreen("results");
  renderResults();
}
