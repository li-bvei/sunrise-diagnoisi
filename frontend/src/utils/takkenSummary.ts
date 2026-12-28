import { TAKKEN_TOPIC_JA } from '@/data/takkenTopicJa'
import type {
  TakkenAttemptMap,
  TakkenBilingualText,
  TakkenQuestion,
  TakkenReviewCard,
  TakkenReviewTable,
  TakkenTopic,
  TakkenTopicBlock,
} from '@/types/takken'
import type { TakkenCard } from '@/utils/takkenCards'
import { TAKKEN_CATEGORY_ORDER, type TakkenCategory } from '@/utils/takkenCategories'
import { TAKKEN_CORE_TOPICS, resolveCoreTopic, type TakkenCoreTopic } from '@/utils/takkenKnowledge'
import { eraSortOrder, parseQuestionMeta, takkenQuestionStatus } from '@/utils/takkenQuestionModel'
import { isMastered } from '@/utils/takkenStorage'

export interface DossierTableEntry {
  id: string
  table: TakkenReviewTable
  questionCount: number
  coreTopicId: string
  category: Exclude<TakkenCategory, '其他'>
}

export interface DossierQuestionItem {
  question: TakkenQuestion
  status: 'unpracticed' | 'needsReview' | 'mastered'
  takeaway: string
}

export interface CoreTopicDossier {
  topic: TakkenCoreTopic
  tables: DossierTableEntry[]
  notes: TakkenTopic[]
  questions: DossierQuestionItem[]
  /** Deduplicated high-frequency memory hooks from past questions on this core topic. */
  takeaways: { text: string; source: string }[]
  /** Deduplicated high-frequency confusion points from review cards on this core topic. */
  confusions: { text: string; source: string }[]
  masteredUnits: number
  totalUnits: number
  masteryRatio: number
}

function compareQuestionsNewestFirst(a: TakkenQuestion, b: TakkenQuestion): number {
  const ma = parseQuestionMeta(a.title)
  const mb = parseQuestionMeta(b.title)
  const ea = eraSortOrder(ma.era)
  const eb = eraSortOrder(mb.era)
  if (ea !== eb) return eb - ea
  return (ma.number ?? 999) - (mb.number ?? 999)
}

/**
 * Aggregates the entire bank (questions, judgement cards, review tables, confusions, takeaways, and
 * reference notes) into 25 structured, browsable Knowledge Dossiers — one per canonical Core Topic.
 */
export function buildCoreTopicDossiers(
  questions: TakkenQuestion[],
  cards: TakkenCard[],
  topics: TakkenTopic[],
  reviewCards: Record<string, TakkenReviewCard>,
  reviewTables: Record<string, TakkenReviewTable>,
  questionRecords: TakkenAttemptMap,
  cardRecords: TakkenAttemptMap,
): CoreTopicDossier[] {
  const buckets = new Map<string, {
    questions: TakkenQuestion[]
    cards: TakkenCard[]
    notes: TakkenTopic[]
    tableCounts: Map<string, number>
  }>()

  for (const core of TAKKEN_CORE_TOPICS) {
    buckets.set(core.id, { questions: [], cards: [], notes: [], tableCounts: new Map() })
  }

  for (const q of questions) {
    const core = resolveCoreTopic(q.tag, q.title, q.stem)
    const bucket = buckets.get(core.id)
    if (!bucket) continue
    bucket.questions.push(q)
    const rc = reviewCards[q.id]
    if (rc?.table && reviewTables[rc.table]) {
      bucket.tableCounts.set(rc.table, (bucket.tableCounts.get(rc.table) ?? 0) + 1)
    }
  }

  for (const c of cards) {
    const core = resolveCoreTopic(`${c.category}・${c.topic}`, c.title, c.stem)
    buckets.get(core.id)?.cards.push(c)
  }

  for (const note of topics) {
    if (note.examSprint) continue
    const core = resolveCoreTopic(note.tag, note.title.zh)
    buckets.get(core.id)?.notes.push(note)
  }

  return TAKKEN_CORE_TOPICS.map((topic) => {
    const bucket = buckets.get(topic.id)!
    const sortedQuestions = [...bucket.questions].sort(compareQuestionsNewestFirst)

    const tables: DossierTableEntry[] = [...bucket.tableCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([id, questionCount]) => ({
        id,
        table: reviewTables[id]!,
        questionCount,
        coreTopicId: topic.id,
        category: topic.category,
      }))

    const seenTakeaway = new Set<string>()
    const takeaways: { text: string; source: string }[] = []
    const seenConfusion = new Set<string>()
    const confusions: { text: string; source: string }[] = []

    for (const q of sortedQuestions) {
      const tip = q.takeaway.trim()
      if (tip && !seenTakeaway.has(tip) && takeaways.length < 10) {
        seenTakeaway.add(tip)
        takeaways.push({ text: tip, source: q.title })
      }
      const rc = reviewCards[q.id]
      for (const conf of rc?.confusions ?? []) {
        const clean = conf.trim()
        if (clean && !seenConfusion.has(clean) && confusions.length < 12) {
          seenConfusion.add(clean)
          confusions.push({ text: clean, source: q.title })
        }
      }
    }

    let masteredUnits = 0
    for (const q of sortedQuestions) if (isMastered(questionRecords[q.id])) masteredUnits += 1
    for (const c of bucket.cards) if (isMastered(cardRecords[c.id])) masteredUnits += 1
    const totalUnits = sortedQuestions.length + bucket.cards.length

    return {
      topic,
      tables,
      notes: bucket.notes,
      questions: sortedQuestions.map((q) => ({
        question: q,
        status: takkenQuestionStatus(q.id, questionRecords),
        takeaway: q.takeaway,
      })),
      takeaways,
      confusions,
      masteredUnits,
      totalUnits,
      masteryRatio: totalUnits > 0 ? masteredUnits / totalUnits : 0,
    }
  })
}

/** Collects all deduplicated comparison tables across the entire bank, grouped by official subject. */
export function buildTablesByCategory(
  dossiers: CoreTopicDossier[],
): { category: Exclude<TakkenCategory, '其他'>; tables: (DossierTableEntry & { coreTopic: TakkenCoreTopic })[] }[] {
  const seen = new Set<string>()
  const byCat = new Map<Exclude<TakkenCategory, '其他'>, (DossierTableEntry & { coreTopic: TakkenCoreTopic })[]>()
  for (const cat of TAKKEN_CATEGORY_ORDER) byCat.set(cat, [])

  for (const dossier of dossiers) {
    for (const entry of dossier.tables) {
      if (seen.has(entry.id)) continue
      seen.add(entry.id)
      byCat.get(dossier.topic.category)?.push({ ...entry, coreTopic: dossier.topic })
    }
  }

  return TAKKEN_CATEGORY_ORDER.map((category) => ({
    category,
    tables: byCat.get(category) ?? [],
  }))
}

/** A text in one language; the Japanese falls back to the front-end translations, as everywhere on the page. */
type Reader = (text: TakkenBilingualText) => string
const readZh: Reader = (text) => text.zh
const readJa: Reader = (text) => text.ja || TAKKEN_TOPIC_JA[text.zh] || ''

function blockPlainText(block: TakkenTopicBlock, read: Reader): string {
  if (block.type === 'list') return block.items.map(read).join(' ')
  if (block.type === 'table') return [...block.headers, ...block.rows.flat()].map(read).join(' ')
  return read(block.content)
}

function topicBodyText(topic: TakkenTopic, read: Reader): string {
  return topic.sections.flatMap((section) => section.blocks.map((block) => blockPlainText(block, read))).filter(Boolean).join(' ')
}

/** The passage around the first search word that occurs in this language, else the opening of the text. */
function extractSnippet(haystack: string, tokens: string[], maxLen = 84): string {
  const lower = haystack.toLowerCase()
  const idx = Math.max(0, tokens.map((token) => lower.indexOf(token)).find((at) => at >= 0) ?? 0)
  const start = Math.max(0, idx - 22)
  const end = Math.min(haystack.length, idx + maxLen - 22)
  const slice = haystack.slice(start, end).replace(/\s+/g, ' ').trim()
  return `${start > 0 ? '…' : ''}${slice}${end < haystack.length ? '…' : ''}`
}

export interface TakkenSearchResults {
  coreTopics: CoreTopicDossier[]
  tables: (DossierTableEntry & { coreTopic: TakkenCoreTopic })[]
  notes: { topic: TakkenTopic; coreTopic: TakkenCoreTopic; snippet: TakkenBilingualText }[]
  questions: { question: TakkenQuestion; coreTopic: TakkenCoreTopic }[]
}

/**
 * Full-text cross-search across 25 core topics, 90+ comparison tables (including table cells &
 * legal articles), all 156 reference notes (including body text, traps, mnemonics & tables), and
 * every past exam question (stem, options, explanations, confusions).
 */
export function searchTakkenKnowledge(
  rawQuery: string,
  dossiers: CoreTopicDossier[],
  allTopics: TakkenTopic[],
  allQuestions: TakkenQuestion[],
  reviewCards: Record<string, TakkenReviewCard>,
): TakkenSearchResults {
  const tokens = rawQuery
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)

  if (!tokens.length) return { coreTopics: [], tables: [], notes: [], questions: [] }

  const matchesAll = (text: string) => {
    const lower = text.toLowerCase()
    return tokens.every((tok) => lower.includes(tok))
  }

  // 1. Core topics
  const coreTopics = dossiers.filter((d) =>
    matchesAll(`${d.topic.name} ${d.topic.nameJa} ${d.topic.summary} ${d.topic.summaryJa} ${d.topic.keywords.join(' ')}`),
  )

  // 2. Comparison tables (full-text across title, law, headers, and every row cell!)
  const seenTables = new Set<string>()
  const tables: (DossierTableEntry & { coreTopic: TakkenCoreTopic })[] = []
  for (const dossier of dossiers) {
    for (const entry of dossier.tables) {
      if (seenTables.has(entry.id)) continue
      const text = `${entry.table.title} ${entry.table.law} ${entry.table.headers.join(' ')} ${entry.table.rows.flat().join(' ')}`
      if (matchesAll(text)) {
        seenTables.add(entry.id)
        tables.push({ ...entry, coreTopic: dossier.topic })
      }
    }
  }

  // 3. Reference notes (full-text across title, source, sections, blocks)
  const notes: TakkenSearchResults['notes'] = []
  for (const topic of allTopics) {
    const zh = topicBodyText(topic, readZh)
    const ja = topicBodyText(topic, readJa)
    const names = [readZh(topic.title), readJa(topic.title), topic.tag, topic.source, ...topic.sections.map((section) => section.heading)]
    if (matchesAll([...names, zh, ja].join(' '))) {
      notes.push({
        topic,
        coreTopic: resolveCoreTopic(topic.tag, topic.title.zh),
        snippet: { zh: extractSnippet(zh, tokens), ja: extractSnippet(ja, tokens) },
      })
    }
  }

  // 4. Past exam questions (stem, options, explain, takeaway, review card answer/confusions)
  const questions: { question: TakkenQuestion; coreTopic: TakkenCoreTopic }[] = []
  for (const q of allQuestions) {
    const rc = reviewCards[q.id]
    const text = [
      q.title,
      q.tag,
      q.stem,
      q.options.map((o) => o.text).join(' '),
      q.explain,
      q.takeaway,
      rc?.answer ?? '',
      (rc?.confusions ?? []).join(' '),
    ].join(' ')
    if (matchesAll(text)) {
      questions.push({
        question: q,
        coreTopic: resolveCoreTopic(q.tag, q.title, q.stem),
      })
    }
  }
  questions.sort((a, b) => compareQuestionsNewestFirst(a.question, b.question))

  return {
    coreTopics,
    tables: tables.slice(0, 12),
    notes: notes.slice(0, 18),
    questions: questions.slice(0, 24),
  }
}
