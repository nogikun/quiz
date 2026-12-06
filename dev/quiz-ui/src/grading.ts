import { LETTERS, LEVEL_LABEL, LEVEL_ORDER, UNCLASSIFIED, levelLabel } from "./data";
import { activeQuestions, answerOf, shuffleOf, state } from "./state";
import { norm } from "./text";
import type {
  Blank, Bucket, Evaluation, Grade, Hit, Level, LevelStat, Misconception, Question, Status, TopicStat
} from "./types";

export function hasAnswer(q: Question): boolean {
  const a = state.answers[q.id];
  if (a === undefined || a === null) return false;
  if (Array.isArray(a)) return a.length > 0;
  if (typeof a === "string") return a.trim() !== "";
  return true;
}

export function statusOf(q: Question): Status {
  if (hasAnswer(q)) return "answered";
  return state.unknowns[q.id] ? "unknown" : "unanswered";
}

export function grade(q: Question): Grade {
  if (!hasAnswer(q)) return { outcome: state.unknowns[q.id] ? "unknown" : "unanswered", hits: [] };
  const sh = shuffleOf(q);
  const hits: Hit[] = [];
  switch (q.type) {
    case "single": {
      const opt = q.options[sh.order[answerOf(q) ?? 0]];
      if (opt.correct) return { outcome: "correct", hits };
      hits.push({ label: opt.misconception || UNCLASSIFIED, feedback: opt.feedback || "", detail: "選んだ選択肢: " + opt.text });
      return { outcome: "wrong", hits };
    }
    case "multiple": {
      const chosen = new Set((answerOf(q) ?? []).map((p) => sh.order[p]));
      q.options.forEach((opt, i) => {
        const picked = chosen.has(i);
        if (picked !== !!opt.correct) {
          hits.push({
            label: opt.misconception || UNCLASSIFIED, feedback: opt.feedback || "",
            detail: (picked ? "誤って選んだ: " : "選び漏れ: ") + opt.text
          });
        }
      });
      return { outcome: hits.length ? "wrong" : "correct", hits };
    }
    case "order": {
      const a = answerOf(q) ?? [];
      if (a.every((v, i) => v === i)) return { outcome: "correct", hits };
      const pos: Record<number, number> = {};
      a.forEach((orig, i) => { pos[orig] = i; });
      q.traps.forEach((t) => {
        if (pos[t.first] < pos[t.then]) {
          hits.push({
            label: t.misconception, feedback: t.feedback || "",
            detail: `「${q.items[t.first]}」を「${q.items[t.then]}」より先に置いた`
          });
        }
      });
      if (!hits.length) {
        hits.push({ label: "順序の誤り（未分類）", feedback: "", detail: "あなたの順序: " + a.map((i) => q.items[i]).join(" → ") });
      }
      return { outcome: "wrong", hits };
    }
    case "short": {
      const a = answerOf(q) ?? "";
      const n = norm(a);
      if (q.answers.some((x) => norm(x) === n)) return { outcome: "correct", hits };
      const trap = (q.traps || []).find((t) => t.answers.some((x) => norm(x) === n));
      if (trap) hits.push({ label: trap.misconception, feedback: trap.feedback || "", detail: "あなたの回答: " + a });
      else hits.push({ label: "未分類の誤答（記述）", feedback: "", detail: "あなたの回答: " + a });
      return { outcome: "wrong", hits };
    }
  }
}

/** The learner's answer as "A. text" lines, in the order shown on screen. */
export function answerParts(q: Question): string[] {
  if (!hasAnswer(q)) return [];
  const sh = shuffleOf(q);
  switch (q.type) {
    case "single": {
      const a = answerOf(q) ?? 0;
      return [`${LETTERS[a]}. ${q.options[sh.order[a]].text}`];
    }
    case "multiple":
      return (answerOf(q) ?? []).slice().sort((x, y) => x - y).map((p) => `${LETTERS[p]}. ${q.options[sh.order[p]].text}`);
    case "order":
      return (answerOf(q) ?? []).map((orig, i) => `${i + 1}. ${q.items[orig]}`);
    case "short":
      return [String(answerOf(q) ?? "")];
  }
}

export function correctParts(q: Question): string[] {
  const sh = shuffleOf(q);
  switch (q.type) {
    case "single": {
      const p = sh.correctPos ?? 0;
      return [`${LETTERS[p]}. ${q.options[sh.order[p]].text}`];
    }
    case "multiple":
      return sh.order.flatMap((orig, p) => (q.options[orig].correct ? [`${LETTERS[p]}. ${q.options[orig].text}`] : []));
    case "order":
      return q.items.map((t, i) => `${i + 1}. ${t}`);
    case "short":
      return [q.answers.join(" ／ ")];
  }
}

const withPct = <B extends Bucket>(b: B): B & { pct: number } =>
  ({ ...b, pct: b.total ? Math.round((b.correct / b.total) * 100) : 0 });

export function evaluate(): Evaluation {
  const res: Evaluation = {
    total: 0, correct: 0, wrong: 0, unknown: 0, unanswered: 0, pct: 0,
    byTopic: [], byLevel: [], misconceptions: [], blanks: [], items: []
  };
  const emptyBucket = (): Bucket => ({ correct: 0, wrong: 0, blank: 0, total: 0 });
  const topicMap = new Map<string, Omit<TopicStat, "pct">>();
  const levelMap = new Map<Level, Omit<LevelStat, "pct">>(
    LEVEL_ORDER.map((l) => [l, { level: l, label: LEVEL_LABEL[l], ...emptyBucket() }]));
  const misMap = new Map<string, Misconception>();
  const blanks: Blank[] = [];

  activeQuestions().forEach((q, idx) => {
    let topic = topicMap.get(q.topicId);
    if (!topic) {
      topic = { id: q.topicId, name: q.topicName, ...emptyBucket() };
      topicMap.set(q.topicId, topic);
    }
    const level = levelMap.get(q.level);
    const buckets: Bucket[] = level ? [topic, level] : [topic];
    const g = grade(q);
    res.total++;
    res[g.outcome]++;
    buckets.forEach((b) => {
      b.total++;
      if (g.outcome === "correct") b.correct++;
      else if (g.outcome === "wrong") b.wrong++;
      else b.blank++;
    });
    res.items.push({ index: idx + 1, q, outcome: g.outcome, hits: g.hits, flagged: !!state.flags[q.id] });
    g.hits.forEach((h) => {
      let m = misMap.get(h.label);
      if (!m) {
        m = { label: h.label, feedback: h.feedback, count: 0, occurrences: [] };
        misMap.set(h.label, m);
      }
      m.count++;
      if (!m.feedback && h.feedback) m.feedback = h.feedback;
      m.occurrences.push({ questionIndex: idx + 1, questionId: q.id, topicName: q.topicName, detail: h.detail, reviewHint: q.reviewHint || "" });
    });
    if (g.outcome === "unknown" || g.outcome === "unanswered") {
      blanks.push({
        questionIndex: idx + 1, questionId: q.id, topicName: q.topicName,
        levelLabel: levelLabel(q.level), statusLabel: g.outcome === "unknown" ? "分からない" : "未回答",
        stem: q.stem, reviewHint: q.reviewHint || ""
      });
    }
  });
  res.byTopic = Array.from(topicMap.values()).map(withPct);
  res.byLevel = Array.from(levelMap.values()).filter((l) => l.total > 0).map(withPct);
  // A misconception that shows up in several questions is a stronger signal, so list it first.
  res.misconceptions = Array.from(misMap.values()).sort((x, y) => y.count - x.count);
  res.blanks = blanks;
  res.pct = res.total ? Math.round((res.correct / res.total) * 100) : 0;
  return res;
}
