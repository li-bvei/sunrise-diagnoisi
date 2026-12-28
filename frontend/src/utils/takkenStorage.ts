import type {
  TakkenAttemptMap,
  TakkenAttemptRecord,
  TakkenAttemptsStorage,
  TakkenDailyLogEntry,
  TakkenMistakeNotes,
  TakkenMockExamRecord,
  TakkenUploadPayload,
} from '@/types/takken'

const STORAGE_KEY = 'sunrise-diagnosis-takken-attempts'
const ATTEMPTS_VERSION = 2
const MAX_HISTORY = 20
const MASTERY_STREAK = 2

function emptyRecord(): TakkenAttemptRecord {
  return {
    attempts: 0,
    correct: 0,
    wrong: 0,
    lastResult: null,
    consecutiveCorrect: 0,
    lastAnsweredAt: null,
    mastered: false,
    nextReviewAt: null,
    history: [],
  }
}

/** Best-effort upgrade of one stored record — old or new shape — into the current TakkenAttemptRecord.
 * Old records only ever stored {attempts, correct}, so there is no way to recover the true answer
 * order. If every past attempt was correct (wrong === 0) we treat it as an existing streak and mark
 * it mastered; otherwise we conservatively treat it as "needs review" rather than guessing — this
 * never invents a false "mastered" status and never silently drops the user's practice history. */
export function migrateAttemptRecord(raw: unknown): TakkenAttemptRecord | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>

  // Already current shape.
  if (typeof value.mastered === 'boolean' && typeof value.consecutiveCorrect === 'number' && Array.isArray(value.history)) {
    const attempts = typeof value.attempts === 'number' ? value.attempts : 0
    const correct = typeof value.correct === 'number' ? value.correct : 0
    return {
      attempts,
      correct,
      wrong: typeof value.wrong === 'number' ? value.wrong : Math.max(0, attempts - correct),
      lastResult: value.lastResult === 'correct' || value.lastResult === 'wrong' ? value.lastResult : null,
      consecutiveCorrect: value.consecutiveCorrect as number,
      lastAnsweredAt: typeof value.lastAnsweredAt === 'string' ? value.lastAnsweredAt : null,
      mastered: value.mastered as boolean,
      nextReviewAt: typeof value.nextReviewAt === 'string' ? value.nextReviewAt : null,
      history: (value.history as unknown[]).filter(
        (entry): entry is { result: 'correct' | 'wrong'; at: string } =>
          !!entry && typeof entry === 'object' && ((entry as { result?: unknown }).result === 'correct' || (entry as { result?: unknown }).result === 'wrong'),
      ).slice(-MAX_HISTORY),
    }
  }

  // Legacy shape: { attempts, correct } only.
  const attempts = typeof value.attempts === 'number' ? value.attempts : 0
  const correct = typeof value.correct === 'number' ? value.correct : 0
  if (attempts <= 0) return emptyRecord()
  const wrong = Math.max(0, attempts - correct)
  const cleanStreak = wrong === 0
  return {
    attempts,
    correct,
    wrong,
    lastResult: cleanStreak ? 'correct' : null,
    consecutiveCorrect: cleanStreak ? Math.min(attempts, MASTERY_STREAK) : 0,
    lastAnsweredAt: null,
    mastered: cleanStreak,
    nextReviewAt: null,
    history: [],
  }
}

export function loadTakkenAttempts(): TakkenAttemptMap {
  return loadRecordMap(STORAGE_KEY)
}

function loadRecordMap(key: string): TakkenAttemptMap {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return {}

    const source = 'records' in (parsed as Record<string, unknown>) && 'version' in (parsed as Record<string, unknown>)
      ? (parsed as TakkenAttemptsStorage).records
      : (parsed as Record<string, unknown>)

    if (!source || typeof source !== 'object') return {}
    const migrated: TakkenAttemptMap = {}
    for (const [id, value] of Object.entries(source)) {
      const record = migrateAttemptRecord(value)
      if (record) migrated[id] = record
    }
    return migrated
  } catch {
    return {}
  }
}

export function saveTakkenAttempts(attempts: TakkenAttemptMap) {
  saveRecordMap(STORAGE_KEY, attempts)
}

function saveRecordMap(key: string, records: TakkenAttemptMap) {
  try {
    const payload: TakkenAttemptsStorage = { version: ATTEMPTS_VERSION, records }
    localStorage.setItem(key, JSON.stringify(payload))
  } catch {
    // storage unavailable (private browsing, quota exceeded, etc.) — practice continues, just without persistence
  }
}

// Judgement cards keep their own history (keyed `questionId#option`), separate from whole-question
// practice, so neither one overwrites the other's mastery state.
const CARDS_KEY = 'sunrise-diagnosis-takken-cards'

export function loadTakkenCardRecords(): TakkenAttemptMap {
  return loadRecordMap(CARDS_KEY)
}

export function saveTakkenCardRecords(records: TakkenAttemptMap) {
  saveRecordMap(CARDS_KEY, records)
}

const REVIEW_STEPS_DAYS = [1, 3, 7, 15, 30] as const

/** How many days until the next review: 1d → 3d → 7d → 15d → 30d. The first answer and every miss
 * wait 1 day; each later distinct day with a right answer moves one step forward. Counted in distinct
 * days rather than raw answers so redoing a card right after missing it never skips tomorrow's review. */
function reviewIntervalDays(history: TakkenAttemptRecord['history']): number {
  const lastMiss = history.map((entry) => entry.result).lastIndexOf('wrong')
  const day = (entry: { at: string }) => new Date(entry.at).toDateString()
  const streakDays = new Set(history.slice(Math.max(lastMiss, 0)).map(day))
  return REVIEW_STEPS_DAYS[Math.min(streakDays.size, REVIEW_STEPS_DAYS.length) - 1] ?? REVIEW_STEPS_DAYS[0]
}

/** Pure function that folds one new answer into a question's attempt record. Used by the quiz page
 * and covered directly by tests, so the mastery/spaced-repetition rules stay in exactly one place. */
export function applyTakkenAnswer(previous: TakkenAttemptRecord | undefined, correct: boolean, now: Date = new Date()): TakkenAttemptRecord {
  const base = previous ?? emptyRecord()
  const consecutiveCorrect = correct ? base.consecutiveCorrect + 1 : 0
  const nowIso = now.toISOString()
  const history = [...base.history, { result: (correct ? 'correct' : 'wrong') as 'correct' | 'wrong', at: nowIso }].slice(-MAX_HISTORY)
  const next = new Date(now)
  next.setDate(next.getDate() + reviewIntervalDays(history))
  return {
    attempts: base.attempts + 1,
    correct: base.correct + (correct ? 1 : 0),
    wrong: base.wrong + (correct ? 0 : 1),
    lastResult: correct ? 'correct' : 'wrong',
    consecutiveCorrect,
    lastAnsweredAt: nowIso,
    mastered: consecutiveCorrect >= MASTERY_STREAK,
    nextReviewAt: next.toISOString(),
    history,
  }
}

export function isUnpracticed(record: TakkenAttemptRecord | undefined): boolean {
  return !record || record.attempts === 0
}
export function isMastered(record: TakkenAttemptRecord | undefined): boolean {
  return !!record?.mastered
}
export function needsReview(record: TakkenAttemptRecord | undefined): boolean {
  return !!record && record.attempts > 0 && !record.mastered
}
export function isDueToday(record: TakkenAttemptRecord | undefined, now: Date = new Date()): boolean {
  if (!record?.nextReviewAt) return false
  const endOfToday = new Date(now)
  endOfToday.setHours(23, 59, 59, 999)
  return new Date(record.nextReviewAt).getTime() <= endOfToday.getTime()
}

const EXAM_DATE_KEY = 'sunrise-diagnosis-takken-exam-date'

export function loadTakkenExamDate(): string | null {
  try {
    return localStorage.getItem(EXAM_DATE_KEY)
  } catch {
    return null
  }
}

export function saveTakkenExamDate(date: string | null) {
  try {
    if (date) localStorage.setItem(EXAM_DATE_KEY, date)
    else localStorage.removeItem(EXAM_DATE_KEY)
  } catch {
    // storage unavailable — countdown just won't persist across sessions
  }
}

const UPLOAD_KEY = 'sunrise-diagnosis-takken-upload'

export function loadTakkenUpload(): TakkenUploadPayload | null {
  try {
    const raw = localStorage.getItem(UPLOAD_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as TakkenUploadPayload).records)) return null
    return parsed as TakkenUploadPayload
  } catch {
    return null
  }
}

export function saveTakkenUpload(payload: TakkenUploadPayload) {
  try {
    localStorage.setItem(UPLOAD_KEY, JSON.stringify(payload))
  } catch {
    // storage unavailable — uploaded analysis just won't persist across sessions
  }
}

export function clearTakkenUpload() {
  try {
    localStorage.removeItem(UPLOAD_KEY)
  } catch {
    // ignore
  }
}

const FAVORITES_KEY = 'sunrise-diagnosis-takken-favorites'

export function loadTakkenFavorites(): Set<string> {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY)
    if (!raw) return new Set()
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? new Set(parsed.filter((id): id is string => typeof id === 'string')) : new Set()
  } catch {
    return new Set()
  }
}

export function saveTakkenFavorites(favorites: Set<string>) {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify([...favorites]))
  } catch {
    // storage unavailable — favorites just won't persist across sessions
  }
}

const MISTAKE_NOTES_KEY = 'sunrise-diagnosis-takken-mistake-notes'

/** The user's own answer and reason for a mistake. Browser-only: the question bank API is publicly readable. */
export function loadTakkenMistakeNotes(): TakkenMistakeNotes {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(MISTAKE_NOTES_KEY) ?? '{}')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const notes: TakkenMistakeNotes = {}
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue
      const { wrongChoice, reason } = value as Record<string, unknown>
      notes[id] = {
        ...(typeof wrongChoice === 'number' ? { wrongChoice } : {}),
        ...(typeof reason === 'string' ? { reason } : {}),
      }
    }
    return notes
  } catch {
    return {}
  }
}

export function saveTakkenMistakeNotes(notes: TakkenMistakeNotes) {
  try {
    localStorage.setItem(MISTAKE_NOTES_KEY, JSON.stringify(notes))
  } catch {
    // storage unavailable — the note stays on screen for this visit only
  }
}

export const TAKKEN_REASON_PRESETS = [
  '漏看例外/但书',
  '记混数字/期限',
  '主体/对象搞错',
  '法条未记牢',
  '日语理解偏差',
  '蒙对/不确定',
] as const

const DAILY_LOG_KEY = 'sunrise-diagnosis-takken-daily-log'
const MAX_DAILY_LOG_ENTRIES = 600

export function loadTakkenDailyLog(): TakkenDailyLogEntry[] {
  try {
    const raw = localStorage.getItem(DAILY_LOG_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is TakkenDailyLogEntry =>
      !!item && typeof item === 'object' && typeof (item as TakkenDailyLogEntry).questionId === 'string',
    )
  } catch {
    return []
  }
}

export function appendTakkenDailyLog(entry: TakkenDailyLogEntry): TakkenDailyLogEntry[] {
  const current = loadTakkenDailyLog()
  const next = [...current, entry].slice(-MAX_DAILY_LOG_ENTRIES)
  try {
    localStorage.setItem(DAILY_LOG_KEY, JSON.stringify(next))
  } catch {
    // storage unavailable
  }
  return next
}

export function getTodayDateStamp(now: Date = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function isSameLocalDay(iso: string, now: Date = new Date()): boolean {
  const date = new Date(iso)
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  )
}

const MOCK_HISTORY_KEY = 'sunrise-diagnosis-takken-mock-history'
const MAX_MOCK_HISTORY = 20

export function loadTakkenMockHistory(): TakkenMockExamRecord[] {
  try {
    const raw = localStorage.getItem(MOCK_HISTORY_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as TakkenMockExamRecord[]) : []
  } catch {
    return []
  }
}

export function saveTakkenMockRecord(record: TakkenMockExamRecord): TakkenMockExamRecord[] {
  const current = loadTakkenMockHistory()
  const next = [record, ...current].slice(0, MAX_MOCK_HISTORY)
  try {
    localStorage.setItem(MOCK_HISTORY_KEY, JSON.stringify(next))
  } catch {
    // storage unavailable
  }
  return next
}
