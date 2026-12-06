import { ALL_QUESTIONS, RAW, byId } from "./data";
import type { AnswerFor, Mode, Question, ShuffleEntry, State } from "./types";

function hashStr(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
const STORE_KEY = "diagnostic_quiz_v2_" + hashStr(RAW.title + "|" + ALL_QUESTIONS.map((q) => q.id).join(","));

export function freshState(mode: Mode = "diagnostic"): State {
  return {
    started: false, finished: false, mode, timerEnabled: false, elapsed: 0,
    activeIds: ALL_QUESTIONS.map((q) => q.id), current: 0, filter: "all", reviewFilter: "all",
    answers: {}, unknowns: {}, flags: {}, locked: {}, orderWork: {}, shuffle: {}
  };
}

/** The one mutable session. Reassign only through setState so every module sees the same object. */
export let state: State = freshState();
export function setState(next: State): void {
  state = next;
}

export const activeQuestions = (): Question[] =>
  state.activeIds.map((id) => byId.get(id)).filter((q): q is Question => !!q);
export const currentQuestion = (): Question | undefined => activeQuestions()[state.current];

/** Typed view of state.answers: the stored shape depends on the question type. */
export function answerOf<Q extends Question>(q: Q): AnswerFor<Q> | undefined {
  return state.answers[q.id] as AnswerFor<Q> | undefined;
}
export function setAnswer<Q extends Question>(q: Q, a: AnswerFor<Q>): void {
  state.answers[q.id] = a;
}
export function shuffleOf(q: Question): ShuffleEntry {
  return state.shuffle[q.id] ?? { order: [] };
}

/* =====================  SHUFFLE  ===================== */
function shuffled(n: number): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// single: spread the correct answer evenly over A-E and never put it in the same slot 3 times in a row.
export function buildShuffleFor(questions: Question[]): Record<string, ShuffleEntry> {
  const counts = [0, 0, 0, 0, 0, 0];
  const prev: number[] = [];
  const result: Record<string, ShuffleEntry> = {};
  questions.forEach((q) => {
    if (q.type === "single") {
      const k = q.options.length;
      const correctOrig = q.options.findIndex((o) => o.correct);
      let cands = Array.from({ length: k }, (_, i) => i);
      if (prev.length >= 2 && prev[prev.length - 1] === prev[prev.length - 2]) {
        const f = cands.filter((c) => c !== prev[prev.length - 1]);
        if (f.length) cands = f;
      }
      const min = Math.min(...cands.map((c) => counts[c]));
      const best = cands.filter((c) => counts[c] === min);
      const target = best[Math.floor(Math.random() * best.length)] ?? 0;
      counts[target]++;
      prev.push(target);
      const others = shuffled(k).filter((i) => i !== correctOrig);
      const order: number[] = [];
      for (let i = 0, p = 0; i < k; i++) order.push(i === target ? correctOrig : others[p++]);
      result[q.id] = { order, correctPos: target };
    } else if (q.type === "multiple") {
      result[q.id] = { order: shuffled(q.options.length) };
    } else if (q.type === "order") {
      let o: number[];
      do { o = shuffled(q.items.length); } while (o.every((v, i) => v === i));
      result[q.id] = { order: o };
    } else {
      result[q.id] = { order: [] };
    }
  });
  return result;
}

/* =====================  STORAGE  ===================== */
export function saveState(): void {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* storage unavailable */ }
}
export function loadState(): State | null {
  try {
    const p = JSON.parse(localStorage.getItem(STORE_KEY) || "null") as Partial<State> | null;
    return p && Array.isArray(p.activeIds) && p.shuffle && p.answers && p.locked ? (p as State) : null;
  } catch {
    return null;
  }
}
export function clearSaved(): void {
  try { localStorage.removeItem(STORE_KEY); } catch { /* storage unavailable */ }
}
