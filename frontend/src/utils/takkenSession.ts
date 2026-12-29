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

export interface TakkenSessionExternalProfile {
  topicErrorRate: Map<string, number>
  missedQuestionCounts: Map<string, number>
}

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

interface ScoredUnseen {
  card: TakkenCard
  weakSpot: boolean
  coreTopicId: string
  score: number
}

/**
 * Picks up to `limit` cards proportionally across all 4 official Takken subjects (14/8/3/20)
 * while diversifying core topics within each subject, preventing the highest-weight subject
 * (宅建业法) from mathematically monopolizing top-N slots.
 */
function pickBalancedAcrossSubjects(
  entries: ScoredUnseen[],
  limit: number,
  take: (card: TakkenCard) => boolean,
  random: () => number,
): number {
  if (limit <= 0 || !entries.length) return 0

  const buckets = new Map<string, ScoredUnseen[]>()
  for (const entry of entries) {
    const list = buckets.get(entry.card.category) ?? []
    list.push(entry)
    buckets.set(entry.card.category, list)
  }

  // Within each subject, interleave by coreTopicId with gentle topic-level jitter so high-mistake
  // topics of similar urgency (e.g. 建筑基准法, 农地法, 国土法, 区画整理) all rotate naturally.
  const interleaved = new Map<string, ScoredUnseen[]>()
  for (const [cat, list] of buckets) {
    const byTopic = new Map<string, ScoredUnseen[]>()
    for (const item of list) {
      const arr = byTopic.get(item.coreTopicId) ?? []
      arr.push(item)
      byTopic.set(item.coreTopicId, arr)
    }
    const topicQueues = [...byTopic.values()]
      .map((q) => ({ q, rank: (q[0]?.score ?? 0) + random() * 0.85 }))
      .sort((a, b) => b.rank - a.rank)
      .map((item) => item.q)
    const flat: ScoredUnseen[] = []
    let progressed = true
    while (progressed) {
      progressed = false
      for (const q of topicQueues) {
        const next = q.shift()
        if (next) {
          flat.push(next)
          progressed = true
        }
      }
    }
    interleaved.set(cat, flat)
  }

  const activeCategories = TAKKEN_CATEGORY_ORDER.filter((c) => (interleaved.get(c)?.length ?? 0) > 0)
  const extraCategories = [...interleaved.keys()].filter((c) => !(TAKKEN_CATEGORY_ORDER as readonly string[]).includes(c))
  const totalWeight = activeCategories.reduce((sum, c) => sum + TAKKEN_CATEGORY_WEIGHTS[c], 0)

  // Compute integer quotas via largest-remainder method (minimum 1 per active official subject if limit >= active count)
  const quotas = new Map<string, number>()
  if (activeCategories.length > 0 && totalWeight > 0) {
    let assigned = 0
    const remainders: { cat: string; rem: number }[] = []
    for (const cat of activeCategories) {
      const exact = (limit * TAKKEN_CATEGORY_WEIGHTS[cat]) / totalWeight
      const base = Math.min(interleaved.get(cat)!.length, limit >= activeCategories.length ? Math.max(1, Math.floor(exact)) : Math.floor(exact))
      quotas.set(cat, base)
      assigned += base
      remainders.push({ cat, rem: exact - Math.floor(exact) })
    }
    while (assigned > limit) {
      const largest = [...quotas.entries()].sort((a, b) => b[1] - a[1])[0]
      if (!largest || largest[1] <= 0) break
      quotas.set(largest[0], largest[1] - 1)
      assigned -= 1
    }
    remainders.sort((a, b) => b.rem - a.rem)
    for (const { cat } of remainders) {
      if (assigned >= limit) break
      const cur = quotas.get(cat) ?? 0
      if (cur < interleaved.get(cat)!.length) {
        quotas.set(cat, cur + 1)
        assigned += 1
      }
    }
  }

  let added = 0
  for (const cat of activeCategories) {
    const quota = quotas.get(cat) ?? 0
    const list = interleaved.get(cat) ?? []
    let takenInCat = 0
    for (const entry of list) {
      if (added >= limit || takenInCat >= quota) break
      if (take(entry.card)) {
        added += 1
        takenInCat += 1
      }
    }
  }

  // Fill any remaining slots across all categories (including '其他') by score
  if (added < limit) {
    const fallbackOrder = [
      ...activeCategories.flatMap((c) => interleaved.get(c) ?? []),
      ...extraCategories.flatMap((c) => interleaved.get(c) ?? []),
    ].sort((a, b) => b.score - a.score)
    for (const entry of fallbackOrder) {
      if (added >= limit) break
      if (take(entry.card)) added += 1
    }
  }

  return added
}

/**
 * Today's training: due reviews first, then new cards ranked by how much evidence there is that the
 * user struggles with them — a high error rate in the same 考点, a wrong answer on the whole question,
 * or a question the user has reported getting wrong more than once — balanced proportionally across
 * all 4 official subjects (14/8/3/20) so no subject is ever starved.
 */
export function buildTakkenSession(
  cards: TakkenCard[],
  records: TakkenAttemptMap,
  questionRecords: TakkenAttemptMap,
  size: number,
  now: Date = new Date(),
  random: () => number = Math.random,
  externalProfile?: TakkenSessionExternalProfile,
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

  const unseen: ScoredUnseen[] = cards
    .filter((card) => !records[card.id])
    .map((card) => {
      const core = resolveCoreTopic(`${card.category}・${card.topic}`, card.title, card.stem)
      const errorRate = topicWeakness.get(card.topic) ?? 0
      const missedBefore = needsReview(questionRecords[card.questionId])
      const reported = card.timesReported >= 2
      const externalTopicErr = externalProfile?.topicErrorRate.get(core.id) ?? 0
      const externalMissedCount = externalProfile?.missedQuestionCounts.get(card.questionId) ?? 0
      const weakSpot =
        errorRate >= WEAK_TOPIC_ERROR_RATE
        || missedBefore
        || reported
        || externalMissedCount > 0
        || externalTopicErr >= 0.35
      const evidence =
        errorRate * 3
        + (missedBefore ? 2 : 0)
        + (reported ? 2 : 0)
        + externalMissedCount * 2.5
        + externalTopicErr * 2.2
      return { card, weakSpot, coreTopicId: core.id, score: evidence + random() }
    })
    .sort((a, b) => b.score - a.score)

  const weakUnseen = unseen.filter((u) => u.weakSpot)
  const freshUnseen = unseen.filter((u) => !u.weakSpot)

  let review = 0
  let weak = 0
  let fresh = 0
  const reviewQuota = Math.ceil(size * REVIEW_SHARE)
  for (const card of due) {
    if (review >= reviewQuota) break
    if (take(card)) review += 1
  }
  const weakQuota = Math.ceil((size - review) * WEAK_SHARE)
  weak += pickBalancedAcrossSubjects(weakUnseen, weakQuota, take, random)
  fresh += pickBalancedAcrossSubjects(freshUnseen, size - picked.length, take, random)
  weak += pickBalancedAcrossSubjects(weakUnseen, size - picked.length, take, random)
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
  externalProfile?: TakkenSessionExternalProfile,
): TakkenSessionPlan {
  const weakCards = allCards.filter(
    (card) =>
      needsReview(cardRecords[card.id]) ||
      isDueToday(cardRecords[card.id], now) ||
      needsReview(questionRecords[card.questionId]) ||
      (externalProfile ? (externalProfile.missedQuestionCounts.get(card.questionId) ?? 0) > 0 && !cardRecords[card.id]?.mastered : false),
  )
  const weakTopicIds = new Set(
    weakCards.map((card) => resolveCoreTopic(`${card.category}・${card.topic}`, card.title, card.stem).id),
  )
  if (externalProfile) {
    for (const [topicId, err] of externalProfile.topicErrorRate) {
      if (err >= 0.4) weakTopicIds.add(topicId)
    }
  }
  const transferPool = allCards.filter(
    (card) =>
      !cardRecords[card.id] &&
      weakTopicIds.has(resolveCoreTopic(`${card.category}・${card.topic}`, card.title, card.stem).id),
  )
  const combined = [...new Map([...weakCards, ...transferPool].map((c) => [c.id, c])).values()]
  if (!combined.length) return buildTakkenSession(allCards, cardRecords, questionRecords, size, now, random, externalProfile)
  return buildTakkenSession(combined, cardRecords, questionRecords, Math.min(size, combined.length), now, random, externalProfile)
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
