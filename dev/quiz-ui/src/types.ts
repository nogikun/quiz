// Types for quiz.json (keep in sync with skills/diagnostic-quiz/references/quiz-schema.json)
// and for the runtime state of the page.

export type Level = "remember" | "understand" | "apply" | "analyze";
export type QuestionType = "single" | "multiple" | "order" | "short";

export interface QuizOption {
  text: string;
  correct: boolean;
  misconception?: string;
  feedback?: string;
}

/** order: putting items[first] before items[then] reveals the misconception. */
export interface OrderTrap {
  first: number;
  then: number;
  misconception: string;
  feedback?: string;
}

/** short: a common wrong answer and the misconception behind it. */
export interface ShortTrap {
  answers: string[];
  misconception: string;
  feedback?: string;
}

interface QuestionBase {
  id: string;
  level: Level;
  stem: string;
  explanation: string;
  reviewHint: string;
}

export interface RawSingleQuestion extends QuestionBase {
  type?: "single";
  options: QuizOption[];
}
export interface RawMultipleQuestion extends QuestionBase {
  type: "multiple";
  options: QuizOption[];
}
export interface RawOrderQuestion extends QuestionBase {
  type: "order";
  items: string[];
  traps: OrderTrap[];
}
export interface RawShortQuestion extends QuestionBase {
  type: "short";
  answers: string[];
  placeholder?: string;
  traps?: ShortTrap[];
}
export type RawQuestion = RawSingleQuestion | RawMultipleQuestion | RawOrderQuestion | RawShortQuestion;

export interface Topic {
  id: string;
  name: string;
  objective?: string;
  questions: RawQuestion[];
}

export interface QuizData {
  title: string;
  subtitle?: string;
  source?: string;
  passingScore?: number;
  topics: Topic[];
}

/** A question as used on the page: type filled in, topic attached. */
interface Placement {
  topicId: string;
  topicName: string;
}
export type SingleQuestion = RawSingleQuestion & Placement & { type: "single" };
export type MultipleQuestion = RawMultipleQuestion & Placement;
export type OrderQuestion = RawOrderQuestion & Placement;
export type ShortQuestion = RawShortQuestion & Placement;
export type Question = SingleQuestion | MultipleQuestion | OrderQuestion | ShortQuestion;

/** single: shown position / multiple: shown positions / order: original indices in shown order / short: text */
export type AnswerFor<Q extends Question> = Q extends SingleQuestion ? number : Q extends ShortQuestion ? string : number[];
export type Answer = number | number[] | string;

export type Mode = "diagnostic" | "practice";
export type QuizFilter = "all" | "unanswered" | "unknown" | "flagged";
export type ReviewFilter = "all" | "missed" | "flagged";

export interface ShuffleEntry {
  /** Original option/item index for each shown position. */
  order: number[];
  /** single only: shown position of the correct option. */
  correctPos?: number;
}

export interface State {
  started: boolean;
  finished: boolean;
  mode: Mode;
  timerEnabled: boolean;
  elapsed: number;
  activeIds: string[];
  current: number;
  filter: QuizFilter;
  reviewFilter: ReviewFilter;
  answers: Record<string, Answer>;
  unknowns: Record<string, true>;
  flags: Record<string, true>;
  /** practice mode: the answer is final once locked */
  locked: Record<string, true>;
  /** order: original indices currently on screen */
  orderWork: Record<string, number[]>;
  shuffle: Record<string, ShuffleEntry>;
}

export type Outcome = "correct" | "wrong" | "unknown" | "unanswered";
export type Status = "answered" | "unknown" | "unanswered";

/** One misconception that an answer revealed; one wrong answer can reveal several. */
export interface Hit {
  label: string;
  feedback: string;
  detail: string;
}

export interface Grade {
  outcome: Outcome;
  hits: Hit[];
}

export interface Bucket {
  correct: number;
  wrong: number;
  blank: number;
  total: number;
}
export interface TopicStat extends Bucket {
  id: string;
  name: string;
  pct: number;
}
export interface LevelStat extends Bucket {
  level: Level;
  label: string;
  pct: number;
}
export interface Occurrence {
  questionIndex: number;
  questionId: string;
  topicName: string;
  detail: string;
  reviewHint: string;
}
export interface Misconception {
  label: string;
  feedback: string;
  count: number;
  occurrences: Occurrence[];
}
export interface Blank {
  questionIndex: number;
  questionId: string;
  topicName: string;
  levelLabel: string;
  statusLabel: string;
  stem: string;
  reviewHint: string;
}
export interface ReviewItem {
  index: number;
  q: Question;
  outcome: Outcome;
  hits: Hit[];
  flagged: boolean;
}
export interface Evaluation extends Record<Outcome, number> {
  total: number;
  pct: number;
  byTopic: TopicStat[];
  byLevel: LevelStat[];
  misconceptions: Misconception[];
  blanks: Blank[];
  items: ReviewItem[];
}

export type AutoplayStrategy = "correct" | "wrong" | "unknown" | "mixed";

declare global {
  interface Window {
    katex?: {
      render(tex: string, el: HTMLElement, options: { displayMode: boolean; throwOnError: boolean }): void;
    };
    /** Test hook used by scripts/smoke_test.py. */
    __quizDebug: {
      getState(): State;
      evaluate(): Evaluation;
      report(): string;
      autoplay(strategy: AutoplayStrategy): Omit<Evaluation, "pct" | "byTopic" | "byLevel" | "misconceptions" | "blanks" | "items"> & { misconceptions: number };
    };
  }
}
