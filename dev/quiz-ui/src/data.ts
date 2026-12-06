import { $ } from "./dom";
import type { Level, Question, QuestionType, QuizData } from "./types";

// build_quiz.py writes the validated quiz.json into <script id="quiz-data">.
export const RAW: QuizData = JSON.parse($("quiz-data").textContent || "null") as QuizData;

export const LETTERS = ["A", "B", "C", "D", "E", "F"];
export const LEVEL_ORDER: Level[] = ["remember", "understand", "apply", "analyze"];
export const LEVEL_LABEL: Record<Level, string> = { remember: "知識", understand: "理解", apply: "適用", analyze: "分析" };
export const TYPE_LABEL: Record<QuestionType, string> = { single: "1つ選ぶ", multiple: "すべて選ぶ", order: "並べ替え", short: "記述" };
export const TYPE_HINT: Record<QuestionType, string> = {
  single: "最も適切なものを1つ選んでください。",
  multiple: "当てはまるものをすべて選んでください（1つとは限りません）。",
  order: "↑ ↓ で正しい順番に並べ替えてから、回答を確定してください。",
  short: "答えを入力してください。"
};
export const PASSING = Number(RAW.passingScore) || 80;
export const UNCLASSIFIED = "誤答（誤解ラベル未設定）";

export const ALL_QUESTIONS: Question[] = RAW.topics.flatMap((topic) =>
  topic.questions.map((q) => ({ ...q, type: q.type || "single", topicId: topic.id, topicName: topic.name }) as Question)
);
export const byId = new Map(ALL_QUESTIONS.map((q) => [q.id, q]));

/** Label of a level; falls back to the raw value for data that skipped validation. */
export const levelLabel = (level: Level): string => LEVEL_LABEL[level] || level;
