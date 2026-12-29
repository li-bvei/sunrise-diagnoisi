import type {
  BokiJournalGrade,
  BokiJournalLine,
  BokiJournalQuestion,
  ExamBankData,
  ExamComparisonTable,
  ExamCoreTopic,
  ExamMockRecord,
  ExamQuestion,
  ExamTopicStat,
  ManagedExamId,
} from '@/types/exam'
import type { TakkenAttemptMap, TakkenMistakeNotes } from '@/types/takken'
import {
  applyTakkenAnswer,
  isDueToday,
  isMastered,
  needsReview,
} from '@/utils/takkenStorage'

export { applyTakkenAnswer, isDueToday, isMastered, needsReview }

const bankCache = new Map<ManagedExamId, ExamBankData>()

export async function loadExamBank(examId: ManagedExamId): Promise<ExamBankData> {
  const cached = bankCache.get(examId)
  if (cached) return cached
  const mod = examId === 'fe'
    ? await import('@/data/exams/fe-bank.json')
    : await import('@/data/exams/boki-bank.json')
  const data = (mod.default ?? mod) as ExamBankData
  bankCache.set(examId, data)
  return data
}

export function getExamBankSync(examId: ManagedExamId): ExamBankData | undefined {
  return bankCache.get(examId)
}

export function setExamBankForTesting(examId: ManagedExamId, data: ExamBankData): void {
  bankCache.set(examId, data)
}

const attemptsKey = (examId: ManagedExamId) => `sunrise-exam-attempts-${examId}`
const notesKey = (examId: ManagedExamId) => `sunrise-exam-notes-${examId}`
const mockKey = (examId: ManagedExamId) => `sunrise-exam-mock-${examId}`

export function loadExamAttempts(examId: ManagedExamId): TakkenAttemptMap {
  if (typeof localStorage === 'undefined') return {}
  try {
    const raw = localStorage.getItem(attemptsKey(examId))
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as TakkenAttemptMap) : {}
  } catch {
    return {}
  }
}

export function saveExamAttempts(examId: ManagedExamId, map: TakkenAttemptMap): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(attemptsKey(examId), JSON.stringify(map))
  } catch {
    // ignore quota errors
  }
}

export function loadExamNotes(examId: ManagedExamId): TakkenMistakeNotes {
  if (typeof localStorage === 'undefined') return {}
  try {
    const raw = localStorage.getItem(notesKey(examId))
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as TakkenMistakeNotes) : {}
  } catch {
    return {}
  }
}

export function saveExamNotes(examId: ManagedExamId, map: TakkenMistakeNotes): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(notesKey(examId), JSON.stringify(map))
  } catch {
    // ignore quota errors
  }
}

export function loadExamMockHistory(examId: ManagedExamId): ExamMockRecord[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(mockKey(examId))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as ExamMockRecord[]) : []
  } catch {
    return []
  }
}

export function saveExamMockRecord(examId: ManagedExamId, record: ExamMockRecord): ExamMockRecord[] {
  const next = [record, ...loadExamMockHistory(examId)].slice(0, 20)
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(mockKey(examId), JSON.stringify(next))
    } catch {
      // ignore quota errors
    }
  }
  return next
}

export function computeExamTopicStats(bank: ExamBankData, attempts: TakkenAttemptMap, now = new Date()): ExamTopicStat[] {
  const sectionMap = new Map(bank.sections.map((s) => [s.id, s]))
  const qByTopic = new Map<string, ExamQuestion[]>()
  const jByTopic = new Map<string, BokiJournalQuestion[]>()
  for (const q of bank.questions) {
    const list = qByTopic.get(q.coreTopicId) ?? []
    list.push(q)
    qByTopic.set(q.coreTopicId, list)
  }
  for (const j of bank.journalQuestions ?? []) {
    const list = jByTopic.get(j.coreTopicId) ?? []
    list.push(j)
    jByTopic.set(j.coreTopicId, list)
  }

  return bank.coreTopics.map((topic) => {
    const qs = qByTopic.get(topic.id) ?? []
    const js = jByTopic.get(topic.id) ?? []
    const unitIds = [...qs.map((q) => q.id), ...js.map((j) => j.id)]
    let practicedUnits = 0
    let masteredUnits = 0
    let needsReviewUnits = 0
    let dueTodayUnits = 0
    for (const id of unitIds) {
      const rec = attempts[id]
      if (!rec || rec.attempts === 0) continue
      practicedUnits += 1
      if (isMastered(rec)) masteredUnits += 1
      if (needsReview(rec)) needsReviewUnits += 1
      if (isDueToday(rec, now)) dueTodayUnits += 1
    }
    const totalUnits = unitIds.length
    const masteryRatio = totalUnits > 0 ? masteredUnits / totalUnits : 0
    const urgencyScore =
      dueTodayUnits * 6
      + needsReviewUnits * 4
      + Math.round((1 - masteryRatio) * topic.examWeight * 2)
    return {
      topic,
      section: sectionMap.get(topic.sectionId),
      questionCount: qs.length,
      journalCount: js.length,
      totalUnits,
      practicedUnits,
      masteredUnits,
      needsReviewUnits,
      dueTodayUnits,
      masteryRatio,
      urgencyScore,
    }
  })
}

export interface ExamSessionPlan {
  questions: ExamQuestion[]
  review: number
  weak: number
  fresh: number
}

export function buildExamSession(
  bank: ExamBankData,
  attempts: TakkenAttemptMap,
  options: {
    sectionId?: string | null
    coreTopicId?: string | null
    mode?: 'smart' | 'reinforce'
    size?: number
    now?: Date
  } = {},
): ExamSessionPlan {
  const now = options.now ?? new Date()
  const size = Math.max(1, options.size ?? 15)
  const pool = bank.questions.filter((q) => {
    if (options.coreTopicId && q.coreTopicId !== options.coreTopicId) return false
    if (options.sectionId && q.sectionId !== options.sectionId) return false
    return true
  })

  const due: ExamQuestion[] = []
  const weak: ExamQuestion[] = []
  const fresh: ExamQuestion[] = []
  const mastered: ExamQuestion[] = []

  const topicWeakCount = new Map<string, number>()
  for (const q of pool) {
    if (needsReview(attempts[q.id])) {
      topicWeakCount.set(q.coreTopicId, (topicWeakCount.get(q.coreTopicId) ?? 0) + 1)
    }
  }

  for (const q of pool) {
    const rec = attempts[q.id]
    if (isDueToday(rec, now)) due.push(q)
    else if (needsReview(rec)) weak.push(q)
    else if (!rec || rec.attempts === 0) fresh.push(q)
    else mastered.push(q)
  }

  // Prioritize fresh questions from weak core topics when reinforcing
  fresh.sort((a, b) => (topicWeakCount.get(b.coreTopicId) ?? 0) - (topicWeakCount.get(a.coreTopicId) ?? 0))

  const selected: ExamQuestion[] = []
  const used = new Set<string>()
  const pushFrom = (source: ExamQuestion[], limit: number) => {
    let added = 0
    for (const q of source) {
      if (selected.length >= size || added >= limit) break
      if (used.has(q.id)) continue
      used.add(q.id)
      selected.push(q)
      added += 1
    }
    return added
  }

  let reviewCount = 0
  let weakCount = 0
  let freshCount = 0

  if (options.mode === 'reinforce') {
    reviewCount += pushFrom(due, size)
    weakCount += pushFrom(weak, size)
    freshCount += pushFrom(fresh, size)
    pushFrom(mastered, size)
  } else {
    const dueCap = Math.min(due.length, Math.ceil(size * 0.45))
    const weakCap = Math.min(weak.length, Math.ceil(size * 0.35))
    reviewCount += pushFrom(due, dueCap)
    weakCount += pushFrom(weak, weakCap)
    freshCount += pushFrom(fresh, size - selected.length)
    reviewCount += pushFrom(due, size - selected.length)
    weakCount += pushFrom(weak, size - selected.length)
    pushFrom(mastered, size - selected.length)
  }

  return { questions: selected, review: reviewCount, weak: weakCount, fresh: freshCount }
}

export function findExamTransferQuestions(
  current: ExamQuestion,
  bank: ExamBankData,
  attempts: TakkenAttemptMap,
  excludeIds: Set<string> = new Set(),
  limit = 2,
): ExamQuestion[] {
  const candidates = bank.questions.filter(
    (q) => q.id !== current.id && !excludeIds.has(q.id) && q.coreTopicId === current.coreTopicId,
  )
  candidates.sort((a, b) => {
    const score = (q: ExamQuestion) => {
      const rec = attempts[q.id]
      if (needsReview(rec)) return 0
      if (!rec || rec.attempts === 0) return 1
      return 2
    }
    return score(a) - score(b)
  })
  return candidates.slice(0, limit)
}

export function buildExamMockPaper(
  bank: ExamBankData,
  attempts: TakkenAttemptMap,
  options: { sectionIds?: string[]; count: number; focusWeak?: boolean },
): ExamQuestion[] {
  const allowed = options.sectionIds?.length ? new Set(options.sectionIds) : null
  const pool = bank.questions.filter((q) => !allowed || allowed.has(q.sectionId))
  const scored = pool.map((q) => {
    const rec = attempts[q.id]
    let priority = 10
    if (options.focusWeak) {
      if (needsReview(rec)) priority = 0
      else if (!rec || rec.attempts === 0) priority = 2
      else priority = 5
    } else {
      if (!rec || rec.attempts === 0) priority = 0
      else if (needsReview(rec)) priority = 2
      else priority = 5
    }
    return { q, priority, jitter: Math.random() }
  })
  scored.sort((a, b) => a.priority - b.priority || a.jitter - b.jitter)
  return scored.slice(0, Math.min(options.count, scored.length)).map((item) => item.q)
}

export function normalizeJournalSide(lines: BokiJournalLine[]): Map<string, number> {
  const totals = new Map<string, number>()
  for (const line of lines) {
    const account = line.accountJa.trim()
    const amount = Math.round(Number(line.amount))
    if (!account || !Number.isFinite(amount) || amount <= 0) continue
    totals.set(account, (totals.get(account) ?? 0) + amount)
  }
  return totals
}

function mapsEqual(a: Map<string, number>, b: Map<string, number>): boolean {
  if (a.size !== b.size) return false
  for (const [k, v] of a) {
    if (b.get(k) !== v) return false
  }
  return true
}

export function gradeBokiJournal(
  question: BokiJournalQuestion,
  userDebit: BokiJournalLine[],
  userCredit: BokiJournalLine[],
): BokiJournalGrade {
  const expDebit = normalizeJournalSide(question.debit)
  const expCredit = normalizeJournalSide(question.credit)
  const gotDebit = normalizeJournalSide(userDebit)
  const gotCredit = normalizeJournalSide(userCredit)

  const sumMap = (m: Map<string, number>) => [...m.values()].reduce((s, v) => s + v, 0)
  const expectedTotal = sumMap(expDebit)
  const userDebitTotal = sumMap(gotDebit)
  const userCreditTotal = sumMap(gotCredit)
  const debitBalanced = userDebitTotal > 0 && userDebitTotal === userCreditTotal
  const debitMatches = mapsEqual(expDebit, gotDebit)
  const creditMatches = mapsEqual(expCredit, gotCredit)

  return {
    correct: debitBalanced && debitMatches && creditMatches,
    debitBalanced,
    expectedTotal,
    userDebitTotal,
    userCreditTotal,
    debitMatches,
    creditMatches,
  }
}

export interface ExamSearchHit {
  topic: ExamCoreTopic
  tables: ExamComparisonTable[]
  matchedQuestions: ExamQuestion[]
  matchedJournals: BokiJournalQuestion[]
  score: number
}

export function searchExamKnowledge(
  bank: ExamBankData,
  rawQuery: string,
  sectionId?: string | null,
): ExamSearchHit[] {
  const query = rawQuery.trim().toLowerCase()
  const terms = query ? query.split(/\s+/).filter(Boolean) : []
  const tablesByTopic = new Map<string, ExamComparisonTable[]>()
  for (const tbl of bank.tables) {
    const list = tablesByTopic.get(tbl.coreTopicId) ?? []
    list.push(tbl)
    tablesByTopic.set(tbl.coreTopicId, list)
  }

  const hits: ExamSearchHit[] = []
  for (const topic of bank.coreTopics) {
    if (sectionId && topic.sectionId !== sectionId) continue
    const tables = tablesByTopic.get(topic.id) ?? []
    const topicQuestions = bank.questions.filter((q) => q.coreTopicId === topic.id)
    const topicJournals = (bank.journalQuestions ?? []).filter((j) => j.coreTopicId === topic.id)

    if (!terms.length) {
      hits.push({
        topic,
        tables,
        matchedQuestions: topicQuestions,
        matchedJournals: topicJournals,
        score: topic.examWeight,
      })
      continue
    }

    const topicBlob = [
      topic.name,
      topic.nameJa,
      topic.summary,
      topic.summaryJa,
      ...topic.keywords,
    ].join(' ').toLowerCase()

    const tableBlob = tables
      .flatMap((t) => [t.title, t.titleJa, ...t.rows.flat().flatMap((c) => [c.zh, c.ja])])
      .join(' ')
      .toLowerCase()

    const matchedQuestions = topicQuestions.filter((q) => {
      const qBlob = `${q.title} ${q.stemJa} ${q.stemZh} ${q.explainZh} ${q.explainJa} ${q.takeawayZh} ${q.takeawayJa}`.toLowerCase()
      return terms.every((term) => qBlob.includes(term))
    })

    const matchedJournals = topicJournals.filter((j) => {
      const jBlob = `${j.title} ${j.promptJa} ${j.promptZh} ${j.explainZh} ${j.explainJa} ${j.accountChoices.map((a) => `${a.ja} ${a.zh}`).join(' ')}`.toLowerCase()
      return terms.every((term) => jBlob.includes(term))
    })

    const topicMatches = terms.every((term) => topicBlob.includes(term))
    const tableMatches = terms.every((term) => tableBlob.includes(term))

    if (topicMatches || tableMatches || matchedQuestions.length || matchedJournals.length) {
      const score = (topicMatches ? 30 : 0) + (tableMatches ? 15 : 0) + matchedQuestions.length * 4 + matchedJournals.length * 4
      hits.push({
        topic,
        tables,
        matchedQuestions: matchedQuestions.length ? matchedQuestions : topicQuestions.slice(0, 3),
        matchedJournals: matchedJournals.length ? matchedJournals : topicJournals.slice(0, 3),
        score,
      })
    }
  }

  return hits.sort((a, b) => b.score - a.score)
}

export function buildExamAiPrompt(
  examId: ManagedExamId,
  missed: ExamQuestion[],
  notes: TakkenMistakeNotes,
  isJa: boolean,
): string {
  if (!missed.length) return ''
  const examName = examId === 'fe'
    ? (isJa ? '基本情報技術者試験（FE）' : '日本基本情报技术者考试（FE）')
    : (isJa ? '日商簿記検定（3級・2級）' : '日商簿记检定（3级・2级）')
  const header = isJa
    ? `${examName}の演習で以下の問題を間違えました。それぞれ「なぜ誤答しやすいか」「核心ルール」「類題での見分け方」を分かりやすく解説してください。\n`
    : `我在准备${examName}时做错了以下题目。请逐题用简明结构讲解：「为什么容易错」「核心判断法则」「同类题举一反三要点」。\n`
  const items = missed.slice(0, 8).map((q, idx) => {
    const note = notes[q.id]
    const reasonLine = note?.reason ? (isJa ? `\n誤答理由メモ：${note.reason}` : `\n错因备注：${note.reason}`) : ''
    const correctOpt = q.options[q.correctIndex]
    const stem = isJa ? q.stemJa : q.stemZh
    const ans = correctOpt ? `${correctOpt.label}: ${isJa ? correctOpt.textJa : correctOpt.textZh}` : ''
    const takeaway = isJa ? q.takeawayJa : q.takeawayZh
    return `${idx + 1}. 【${q.title}】\n${stem}\n${isJa ? '正解' : '正确答案'}：${ans}\n${isJa ? '要点' : '口诀'}：${takeaway}${reasonLine}`
  })
  return `${header}\n${items.join('\n\n')}`
}

export function summarizeExamStats(bank: ExamBankData, attempts: TakkenAttemptMap, now = new Date()) {
  const allIds = [...bank.questions.map((q) => q.id), ...(bank.journalQuestions ?? []).map((j) => j.id)]
  let dueCount = 0
  let masteredCount = 0
  let weakCount = 0
  let practicedCount = 0
  for (const id of allIds) {
    const rec = attempts[id]
    if (!rec || rec.attempts === 0) continue
    practicedCount += 1
    if (isMastered(rec)) masteredCount += 1
    if (needsReview(rec)) weakCount += 1
    if (isDueToday(rec, now)) dueCount += 1
  }
  return {
    totalQuestions: bank.questions.length,
    totalJournals: (bank.journalQuestions ?? []).length,
    totalUnits: allIds.length,
    practicedCount,
    masteredCount,
    weakCount,
    dueCount,
    masteryPercent: allIds.length ? Math.round((masteredCount / allIds.length) * 100) : 0,
  }
}
