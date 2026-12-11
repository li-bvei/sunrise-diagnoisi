import type { TakkenQuestion } from '@/types/takken'
import { splitTakkenExplain, type TakkenExplainPart } from '@/utils/takkenQuestionModel'
import { classifyTakkenTag, takkenTopicName, type TakkenCategory } from '@/utils/takkenCategories'

/**
 * Breaks four-choice past questions into single-statement judgement cards.
 *
 * Cards are derived from the question bank at runtime, never stored: adding a question to the database
 * is enough to get its cards. A question is only split when its stem asks for exactly one correct /
 * incorrect (or violating / non-violating) statement, because only then does the answer key tell us the
 * truth of all four options.
 */
export type TakkenCardKind = 'truth' | 'violation'

export interface TakkenCard {
  /** `${questionId}#${position}` — stable as long as the question's option order is. */
  id: string
  questionId: string
  position: number
  kind: TakkenCardKind
  statement: string
  /** true → the affirmative button (正しい / 違反しない) is the right answer. */
  answer: boolean
  stem: string
  title: string
  category: TakkenCategory
  topic: string
  explain: TakkenExplainPart[]
  /** true when `explain` covers the whole question because it can't be split per option. */
  wholeExplain: boolean
  takeaway: string
  timesReported: number
}

const CIRCLED = '①②③④'

interface StemAsk {
  kind: TakkenCardKind
  /** What the keyed option is: true → it is the one affirmative statement among the four. */
  keyedIsAffirmative: boolean
}

export function readStemAsk(stem: string): StemAsk | null {
  const text = stem.replace(/\s/g, '')
  // 个数问题 / 组合问题 key a number or a combination, not one option; 「効力が生じないもの」 asks about a
  // legal effect rather than whether the statement is true.
  if (/いくつ|組合せ|組み合わせ|効力が生じないもの/.test(text)) return null
  if (/違反しないもの(は|として)?、?どれ/.test(text)) return { kind: 'violation', keyedIsAffirmative: true }
  if (/違反するもの(は|として)?、?どれ/.test(text)) return { kind: 'violation', keyedIsAffirmative: false }
  if (/(誤っている|誤りである|誤った|正しくない|適切でない|不適切な|不適切である)ものは、?どれ/.test(text)) {
    return { kind: 'truth', keyedIsAffirmative: false }
  }
  if (/(正しい|適切な|適切である)ものは、?どれ/.test(text)) return { kind: 'truth', keyedIsAffirmative: true }
  return null
}

const VERDICT_START = /^[①②③④]\s*(对|错|不违|违|不必须|必须|不是条文|是条文)/

/**
 * Groups the explanation into one slice per option. Explanations often number sub-points with the same
 * circled digits (「两条途径：①…②…」), so an option's slice only starts at the next expected number,
 * preferring the segment that opens with a verdict. Returns null when the four can't all be located.
 */
export function groupExplainByOption(parts: TakkenExplainPart[]): TakkenExplainPart[][] | null {
  const starts: number[] = []
  let from = 0
  for (let option = 0; option < 4; option += 1) {
    const digit = CIRCLED.charAt(option)
    const matches = (index: number) => index >= from && parts[index]?.zh.startsWith(digit)
    let found = parts.findIndex((part, index) => matches(index) && VERDICT_START.test(part.zh))
    if (found < 0) found = parts.findIndex((_, index) => matches(index))
    if (found < 0) return null
    starts.push(found)
    from = found + 1
  }
  return starts.map((start, option) => parts.slice(start, starts[option + 1] ?? parts.length))
}

/** The verdict the explanation itself states for an option, if it states one. */
function statedVerdict(kind: TakkenCardKind, zh: string): boolean | null {
  const text = zh.replace(/^[①②③④]\s*/, '')
  if (kind === 'violation') {
    if (/^不违(反|法)/.test(text)) return true
    if (/^违(反|法)/.test(text)) return false
    return null
  }
  if (text.startsWith('对')) return true
  if (text.startsWith('错')) return false
  return null
}

/** Drops the 「①错（答案）。」 lead-in, which talks about the four-choice question rather than this card. */
function stripLead(text: string, lead: RegExp): string {
  const stripped = text.replace(lead, '').trim()
  return stripped || text
}

function cleanLead(parts: TakkenExplainPart[]): TakkenExplainPart[] {
  const [first, ...rest] = parts
  if (!first) return parts
  return [
    {
      zh: stripLead(first.zh, /^[①②③④]\s*(?:(?:对|错|不违反|不违法|违反|违法)(?:（[^）]*）)?[。，：]?)?/),
      ja: stripLead(first.ja, /^[①②③④]?\s*(?:(?:正しい|誤り|違反しない|違反)(?:（[^）]*）)?[。、：])?/),
    },
    ...rest,
  ]
}

export function buildTakkenCards(questions: TakkenQuestion[]): TakkenCard[] {
  const cards: TakkenCard[] = []
  for (const question of questions) {
    const ask = readStemAsk(question.stem)
    if (!ask || question.options.length !== 4) continue
    // Short options are values or combinations (「ア、イ」「一つ」), not statements that can be judged.
    if (question.options.some((option) => option.text.length < 12)) continue
    // Officially accepted two answers (「复数解」), so the key doesn't determine each statement.
    if (question.explain.includes('复数解')) continue

    const parts = splitTakkenExplain(question.explain)
    const grouped = groupExplainByOption(parts)

    question.options.forEach((option, index) => {
      const keyed = option.id === question.correctOptionId
      const answer = keyed ? ask.keyedIsAffirmative : !ask.keyedIsAffirmative
      const own = grouped?.[index]
      const verdict = own?.[0] ? statedVerdict(ask.kind, own[0].zh) : null
      // If the answer key and the explanation disagree (e.g. a question with two official answers),
      // don't drill a card whose answer we can't vouch for.
      if (verdict !== null && verdict !== answer) return
      cards.push({
        id: `${question.id}#${index + 1}`,
        questionId: question.id,
        position: index + 1,
        kind: ask.kind,
        statement: option.text,
        answer,
        stem: question.stem,
        title: question.title,
        category: classifyTakkenTag(question.tag),
        topic: takkenTopicName(question.tag),
        explain: own ? cleanLead(own) : parts,
        wholeExplain: !own,
        takeaway: question.takeaway,
        timesReported: question.timesReported,
      })
    })
  }
  return cards
}

/** Statements that lean on the stem's setup (人物 Ａ・Ｂ、「本件」「当該」) are unreadable without it. */
export function cardNeedsStem(card: TakkenCard): boolean {
  return /[Ａ-Ｚ]|本件|当該|この場合|契約[①②]/.test(card.statement)
}
