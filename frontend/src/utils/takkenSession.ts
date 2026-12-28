import type { TakkenAttemptMap, TakkenQuestion } from '@/types/takken'
import type { TakkenCard } from '@/utils/takkenCards'
import { isDueToday, needsReview } from '@/utils/takkenStorage'
import {
  TAKKEN_CATEGORY_ORDER,
  TAKKEN_CATEGORY_WEIGHTS,
  TAKKEN_EXAM_TOTAL_QUESTIONS,
  classifyTakkenTag,
} from '@/utils/takkenCategories'
import { resolveCoreTopic } from '@/utils/takkenKnowledge'
import { eraSortOrder, parseQuestionMeta } from '@/utils/takkenQuestionModel'

/** Share of a session reserved for cards that are due for review; the rest introduces new ones. */
const REVIEW_SHARE = 0.6
/** Weak spots get at most this share of the new cards, so one bad session doesn't stop new coverage. */
const WEAK_SHARE = 0.5
/** A 考点 counts as weak once this share of its answers have been wrong. */
const WEAK_TOPIC_ERROR_RATE = 0.3
/** Cards from one question share a stem, so more than two in a session turns into pattern matching. */
const MAX_PER_QUESTION = 2

export interface TakkenSessionPlan {
  cards: TakkenCard[]
  /** Due for spaced review. */
  review: number
  /** New cards picked because there is evidence this is a weak spot. */
  weak: number
  /** Other new cards. */
  fresh: number
}

function weaknessByTopic(cards: TakkenCard[], records: TakkenAttemptMap): Map<string, number> {
  const totals = new Map<string, { attempts: number; wrong: number }>()
  for (const card of cards) {
    const record = records[card.id]
    if (!record) continue
    const total = totals.get(card.topic) ?? { attempts: 0, wrong: 0 }
    total.attempts += record.attempts
    total.wrong += record.wrong
    totals.set(card.topic, total)
  }
  return new Map([...totals].map(([topic, total]) => [topic, total.attempts ? total.wrong / total.attempts : 0]))
}

/** Reorders so that two cards from the same question are not back to back where that is avoidable. */
function spreadOut(cards: TakkenCard[]): TakkenCard[] {
  const pool = [...cards]
  const result: TakkenCard[] = []
  while (pool.length) {
    const previous = result[result.length - 1]?.questionId
    const index = pool.findIndex((card) => card.questionId !== previous)
    result.push(...pool.splice(index < 0 ? 0 : index, 1))
  }
  return result
}

/**
 * Today's training: due reviews first, then new cards ranked by how much evidence there is that the
 * user struggles with them — a high error rate in the same 考点, a wrong answer on the whole question,
 * or a question the user has reported getting wrong more than once — and by exam weight.
 */
export function buildTakkenSession(
  cards: TakkenCard[],
  records: TakkenAttemptMap,
  questionRecords: TakkenAttemptMap,
  size: number,
  now: Date = new Date(),
  random: () => number = Math.random,
): TakkenSessionPlan {
  const topicWeakness = weaknessByTopic(cards, records)
  const picked: TakkenCard[] = []
  const perQuestion = new Map<string, number>()
  const taken = new Set<string>()

  function take(card: TakkenCard): boolean {
    if (picked.length >= size || taken.has(card.id)) return false
    const used = perQuestion.get(card.questionId) ?? 0
    if (used >= MAX_PER_QUESTION) return false
    perQuestion.set(card.questionId, used + 1)
    taken.add(card.id)
    picked.push(card)
    return true
  }

  const due = cards
    .filter((card) => isDueToday(records[card.id], now))
    .sort((a, b) => {
      const left = records[a.id]
      const right = records[b.id]
      if (needsReview(left) !== needsReview(right)) return needsReview(left) ? -1 : 1
      return (left?.nextReviewAt ?? '').localeCompare(right?.nextReviewAt ?? '')
    })

  const unseen = cards
    .filter((card) => !records[card.id])
    .map((card) => {
      const weight = card.category === '其他' ? 0 : TAKKEN_CATEGORY_WEIGHTS[card.category] / TAKKEN_EXAM_TOTAL_QUESTIONS
      const errorRate = topicWeakness.get(card.topic) ?? 0
      const missedBefore = needsReview(questionRecords[card.questionId])
      const reported = card.timesReported >= 2
      const weakSpot = errorRate >= WEAK_TOPIC_ERROR_RATE || missedBefore || reported
      const evidence = errorRate * 3 + (missedBefore ? 2 : 0) + (reported ? 2 : 0)
      return { card, weakSpot, score: evidence + weight + random() }
    })
    .sort((a, b) => b.score - a.score)

  let review = 0
  let weak = 0
  let fresh = 0
  const reviewQuota = Math.ceil(size * REVIEW_SHARE)
  for (const card of due) {
    if (review >= reviewQuota) break
    if (take(card)) review += 1
  }
  const weakQuota = Math.ceil((size - review) * WEAK_SHARE)
  for (const { card, weakSpot } of unseen) {
    if (weakSpot && weak < weakQuota && take(card)) weak += 1
  }
  for (const { card, weakSpot } of unseen) if (!weakSpot && take(card)) fresh += 1
  for (const { card, weakSpot } of unseen) if (weakSpot && take(card)) weak += 1
  // Not enough new cards left: use the rest of the due pile, then anything not yet in the session.
  for (const card of due) if (take(card)) review += 1
  const rest = cards
    .filter((card) => !taken.has(card.id))
    .sort((a, b) => (records[a.id]?.nextReviewAt ?? '').localeCompare(records[b.id]?.nextReviewAt ?? ''))
  for (const card of rest) if (take(card)) review += 1

  const shuffled = picked
    .map((card) => ({ card, key: random() }))
    .sort((a, b) => a.key - b.key)
    .map((entry) => entry.card)

  return { cards: spreadOut(shuffled), review, weak, fresh }
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
}

export interface TakkenDailyProgress {
  answeredToday: number
  /** Consecutive days with at least one card answered, counting back from today (or yesterday). */
  streakDays: number
}

export function takkenDailyProgress(records: TakkenAttemptMap, now: Date = new Date()): TakkenDailyProgress {
  const today = dayKey(now)
  const days = new Set<string>()
  let answeredToday = 0
  for (const record of Object.values(records)) {
    for (const entry of record.history) {
      const key = dayKey(new Date(entry.at))
      days.add(key)
      if (key === today) answeredToday += 1
    }
  }
  const cursor = new Date(now)
  if (!days.has(today)) cursor.setDate(cursor.getDate() - 1)
  let streakDays = 0
  while (days.has(dayKey(cursor))) {
    streakDays += 1
    cursor.setDate(cursor.getDate() - 1)
  }
  return { answeredToday, streakDays }
}

/** Unified daily progress across both judgement cards AND whole-question practice. */
export function takkenUnifiedDailyProgress(
  cardRecords: TakkenAttemptMap,
  questionRecords: TakkenAttemptMap,
  now: Date = new Date(),
): TakkenDailyProgress {
  const today = dayKey(now)
  const days = new Set<string>()
  let answeredToday = 0
  for (const map of [cardRecords, questionRecords]) {
    for (const record of Object.values(map)) {
      for (const entry of record.history) {
        const key = dayKey(new Date(entry.at))
        days.add(key)
        if (key === today) answeredToday += 1
      }
    }
  }
  const cursor = new Date(now)
  if (!days.has(today)) cursor.setDate(cursor.getDate() - 1)
  let streakDays = 0
  while (days.has(dayKey(cursor))) {
    streakDays += 1
    cursor.setDate(cursor.getDate() - 1)
  }
  return { answeredToday, streakDays }
}

/** Builds a focused drill session for one canonical Core Topic (e.g., from 考点地图 or weak-spot CTA). */
export function buildCoreTopicSession(
  coreTopicId: string,
  allCards: TakkenCard[],
  cardRecords: TakkenAttemptMap,
  questionRecords: TakkenAttemptMap,
  size: number,
  now: Date = new Date(),
  random: () => number = Math.random,
): TakkenSessionPlan {
  const scoped = allCards.filter(
    (card) => resolveCoreTopic(`${card.category}・${card.topic}`, card.title, card.stem).id === coreTopicId,
  )
  return buildTakkenSession(scoped, cardRecords, questionRecords, Math.min(size, scoped.length), now, random)
}

/**
 * Builds an intensive mistake-reinforcement session: pulls all cards due today or currently needing
 * review, PLUS fresh transfer cards from the same Core Topics so you practice 举一反三 instead of
 * only memorizing old wordings.
 */
export function buildReinforcementSession(
  allCards: TakkenCard[],
  cardRecords: TakkenAttemptMap,
  questionRecords: TakkenAttemptMap,
  size: number,
  now: Date = new Date(),
  random: () => number = Math.random,
): TakkenSessionPlan {
  const weakCards = allCards.filter(
    (card) =>
      needsReview(cardRecords[card.id]) ||
      isDueToday(cardRecords[card.id], now) ||
      needsReview(questionRecords[card.questionId]),
  )
  const weakTopicIds = new Set(
    weakCards.map((card) => resolveCoreTopic(`${card.category}・${card.topic}`, card.title, card.stem).id),
  )
  const transferPool = allCards.filter(
    (card) =>
      !cardRecords[card.id] &&
      weakTopicIds.has(resolveCoreTopic(`${card.category}・${card.topic}`, card.title, card.stem).id),
  )
  const combined = [...new Map([...weakCards, ...transferPool].map((c) => [c.id, c])).values()]
  if (!combined.length) return buildTakkenSession(allCards, cardRecords, questionRecords, size, now, random)
  return buildTakkenSession(combined, cardRecords, questionRecords, Math.min(size, combined.length), now, random)
}

export interface OfficialExamYear {
  era: string
  count: number
  complete: boolean
  /** Official pass mark out of 45 for 登録講習修了者; null when RETIO published none for that sitting. */
  passingScore: number | null
  /** The 50-question pass mark, given only when it is the only one published. */
  passingScoreOf50?: number
}

// Official RETIO 登録講習修了者（5問免除・45問中）合格基準点。
const KNOWN_PASSING_SCORES: Record<string, number> = {
  '令和8年': 28,
  '令和7年': 28,
  '令和6年': 32,
  '令和5年': 31,
  '令和4年': 31,
  '令和3年10月': 29,
  '令和2年12月': 31,
  '令和2年10月': 33,
  '令和元年': 30,
}
// 令和3年12月 was published with a 50-question pass mark only.
const PASSING_SCORES_OF_50: Record<string, number> = { '令和3年12月': 34 }

/** Lists exam years present in the bank with at least 20 questions, putting complete 45-question exams first. */
export function listOfficialExamYears(questions: TakkenQuestion[]): OfficialExamYear[] {
  const counts = new Map<string, number>()
  for (const q of questions) {
    const { era, number } = parseQuestionMeta(q.title)
    if (number !== null && era) counts.set(era, (counts.get(era) ?? 0) + 1)
  }
  return [...counts.entries()]
    .filter(([, count]) => count >= 20)
    .map(([era, count]) => ({
      era,
      count,
      complete: count >= TAKKEN_EXAM_TOTAL_QUESTIONS,
      passingScore: era in PASSING_SCORES_OF_50 ? null : KNOWN_PASSING_SCORES[era] ?? 30,
      passingScoreOf50: PASSING_SCORES_OF_50[era],
    }))
    .sort((a, b) => {
      if (a.complete !== b.complete) return a.complete ? -1 : 1
      return eraSortOrder(b.era) - eraSortOrder(a.era)
    })
}

/**
 * Builds a 50-question mock exam paper:
 * - `era`: exact official exam questions sorted 問1..問50
 * - `'weighted'`: smart 50-question paper matching official subject weights (14/8/3/20/5),
 *   prioritizing unseen and weak questions so every mock exam maximizes learning signal.
 */
export function buildMockExamPaper(
  questions: TakkenQuestion[],
  mode: { type: 'era'; era: string } | { type: 'weighted'; focusWeak?: boolean },
  questionRecords: TakkenAttemptMap = {},
  random: () => number = Math.random,
): TakkenQuestion[] {
  if (mode.type === 'era') {
    return questions
      .filter((q) => parseQuestionMeta(q.title).era === mode.era)
      .sort((a, b) => (parseQuestionMeta(a.title).number ?? 999) - (parseQuestionMeta(b.title).number ?? 999))
  }

  const picked: TakkenQuestion[] = []
  const used = new Set<string>()

  for (const category of TAKKEN_CATEGORY_ORDER) {
    const quota = TAKKEN_CATEGORY_WEIGHTS[category]
    const pool = questions
      .filter((q) => classifyTakkenTag(q.tag) === category && !used.has(q.id))
      .map((q) => {
        const rec = questionRecords[q.id]
        let priority = random()
        if (mode.focusWeak) {
          if (needsReview(rec)) priority += 4
          else if (q.timesReported >= 2) priority += 2.5
          else if (!rec) priority += 1.5
        } else {
          if (!rec) priority += 3
          else if (needsReview(rec)) priority += 2
        }
        return { q, priority }
      })
      .sort((a, b) => b.priority - a.priority)

    for (const { q } of pool.slice(0, quota)) {
      used.add(q.id)
      picked.push(q)
    }
  }

  // Top up to 50 if any subject had fewer questions than its quota
  if (picked.length < TAKKEN_EXAM_TOTAL_QUESTIONS) {
    const rest = questions
      .filter((q) => !used.has(q.id))
      .map((q) => ({ q, key: random() }))
      .sort((a, b) => b.key - a.key)
    for (const { q } of rest) {
      if (picked.length >= TAKKEN_EXAM_TOTAL_QUESTIONS) break
      used.add(q.id)
      picked.push(q)
    }
  }

  return picked
}
