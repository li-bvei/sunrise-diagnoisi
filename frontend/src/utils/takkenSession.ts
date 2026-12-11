import type { TakkenAttemptMap } from '@/types/takken'
import type { TakkenCard } from '@/utils/takkenCards'
import { isDueToday, needsReview } from '@/utils/takkenStorage'
import { TAKKEN_CATEGORY_WEIGHTS, TAKKEN_EXAM_TOTAL_QUESTIONS } from '@/utils/takkenCategories'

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
