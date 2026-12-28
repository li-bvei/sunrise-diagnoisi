export interface TakkenQuestionOption {
  id: string
  text: string
  explainZh?: string
}

/** Normalized shape used everywhere in the app. Always has stable per-option ids,
 * regardless of whether the source JSON used the legacy `options: string[] / correct: number`
 * shape or the new `options: {id,text}[] / correctOptionId` shape. See utils/takkenQuestionModel.ts. */
export interface TakkenQuestion {
  id: string
  category?: string
  topicId?: string
  /** Marks questions added in a review batch; the picker hides this label after first practice. */
  isNew?: boolean
  /** How many times this exact question has been reported as a real-world mistake — bumped by
   * scripts/upsert-takken-questions.mjs whenever the same id is submitted again. A question you
   * genuinely keep getting wrong across different mock exams should stand out, not blend into the
   * rest of the bank as "just one more entry". Always >= 1 after normalization. */
  timesReported: number
  tag: string
  title: string
  stem: string
  options: TakkenQuestionOption[]
  correctOptionId: string
  explain: string
  takeaway: string
}

/** `case` = 権利関係案例题 (variants), `table` = numbers/procedures (comparison table), `core` = rarely tested. */
export type TakkenReviewCardType = 'case' | 'table' | 'core'

export interface TakkenReviewNote {
  kind: '更正' | '需核对'
  text: string
}

export interface TakkenReviewTable {
  title: string
  /** The first column is the cue shown on the front; every other column is covered until the card is flipped. */
  headers: string[]
  rows: string[][]
  law: string
}

/** Recall card for one question (data/takken-review-cards.json). Kept apart from the question bank so
 * the original question, explanation and records are never rewritten. */
export interface TakkenReviewCard {
  type: TakkenReviewCardType
  topic: string
  importance: '高' | '中' | '低'
  question: string
  variants?: { q: string; a: string }[]
  recall?: string
  /** Key into the file's `tables`; several questions on one 考点 share a table. */
  table?: string
  answer: string
  confusions?: string[]
  notes?: TakkenReviewNote[]
}

/** What only the user can fill in, saved per question in this browser. */
export interface TakkenMistakeNote {
  /** Option number (1-4) picked the last time this question was answered wrongly. */
  wrongChoice?: number
  reason?: string
}

export type TakkenMistakeNotes = Record<string, TakkenMistakeNote>

export type TakkenAnswerResult = 'correct' | 'wrong'

/** Outcome of one judgement card in a training session; `guess` is a right answer the user didn't know. */
export type TakkenCardResult = 'ok' | 'wrong' | 'guess'

export interface TakkenAttemptHistoryEntry {
  result: TakkenAnswerResult
  at: string
}

export interface TakkenAttemptRecord {
  attempts: number
  correct: number
  wrong: number
  lastResult: TakkenAnswerResult | null
  consecutiveCorrect: number
  lastAnsweredAt: string | null
  /** true once consecutiveCorrect reaches the mastery threshold; reset to false on the next wrong answer. */
  mastered: boolean
  /** spaced-repetition due date, recomputed after every answer (see utils/takkenStorage.ts). */
  nextReviewAt: string | null
  /** most recent answers only (capped), so storage does not grow without bound. */
  history: TakkenAttemptHistoryEntry[]
}

export type TakkenAttemptMap = Record<string, TakkenAttemptRecord>

export interface TakkenAttemptsStorage {
  version: number
  records: TakkenAttemptMap
}

export type TakkenPracticeMode = 'all' | 'wrong' | 'random' | 'unpracticed' | 'favorites' | 'dueToday'

export interface TakkenBilingualText {
  zh: string
  ja?: string
}

export interface TakkenTopicTextBlock {
  type: 'text'
  content: TakkenBilingualText
}

export interface TakkenTopicListBlock {
  type: 'list'
  style: 'ordered' | 'unordered'
  items: TakkenBilingualText[]
}

export interface TakkenTopicTableBlock {
  type: 'table'
  headers: TakkenBilingualText[]
  rows: TakkenBilingualText[][]
}

export interface TakkenTopicMnemonicBlock {
  type: 'mnemonic'
  content: TakkenBilingualText
}

export interface TakkenTopicTrapBlock {
  type: 'trap'
  content: TakkenBilingualText
}

export type TakkenTopicBlock =
  | TakkenTopicTextBlock
  | TakkenTopicListBlock
  | TakkenTopicTableBlock
  | TakkenTopicMnemonicBlock
  | TakkenTopicTrapBlock

export interface TakkenTopicSection {
  heading: string
  blocks: TakkenTopicBlock[]
}

export interface TakkenTopic {
  id: string
  isNew?: boolean
  /** Marks a condensed, multi-item cram-review topic (number-trap tables, repeated-mistake lists,
   * linked-topic networks) as opposed to the default "one exam question, one lesson" topic. Most
   * topics already contain a `trap` block, so that alone isn't a useful "考前冲刺" filter — this
   * flag is what actually powers the dedicated 考前冲刺 view. */
  examSprint?: boolean
  tag: string
  title: TakkenBilingualText
  source: string
  sections: TakkenTopicSection[]
}

export interface TakkenUploadRecord {
  date: string
  label: string
  url: string | null
  correct: boolean
  categoryRaw: string
  subItemRaw: string
}

export interface TakkenUploadPayload {
  fileName: string
  uploadedAt: string
  records: TakkenUploadRecord[]
}

export interface TakkenDailyLogEntry {
  /** Card id (`q#1`) or question id (`r08-1`). */
  itemId: string
  questionId: string
  coreTopicId: string
  kind: 'card' | 'question' | 'mock'
  result: 'correct' | 'wrong' | 'guess'
  reasonTag?: string
  at: string
}

export interface TakkenMockExamRecord {
  id: string
  label: string
  takenAt: string
  durationSec: number
  total: number
  score: number
  byCategory: Record<string, { correct: number; total: number }>
  wrongQuestionIds: string[]
  flaggedQuestionIds: string[]
}
