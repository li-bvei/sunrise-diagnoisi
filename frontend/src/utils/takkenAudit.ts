import deskData from '@/data/takken-desk-cases.json'
import { TAKKEN_AUDIT_NOTES, TAKKEN_AUDIT_TITLES } from '@/data/takkenAuditNotes'
import type { TakkenAttemptMap, TakkenQuestion } from '@/types/takken'
import { buildTakkenCards, readStemAsk, type TakkenCard } from '@/utils/takkenCards'
import { classifyTakkenTag, type TakkenCategory } from '@/utils/takkenCategories'
import { resolveCoreTopic } from '@/utils/takkenKnowledge'
import type { TakkenExplainPart } from '@/utils/takkenQuestionModel'
import { isDueToday, isUnpracticed, needsReview } from '@/utils/takkenStorage'

/**
 * 「逐条审核」: every visitor hands in four clauses and each one is judged on its own, so nothing about the
 * page may hint at how many are wrong.
 *
 * `buildDeclarationAuditShift` (second half of this file) deals the shift from the 90 desk cases and is the
 * one to use. The question-bank version below it replaces, `buildAuditBank` / `buildAuditShift`, stays only
 * until `TakkenAuditView.vue` is removed:
 *
 * - The stem's own request (「正しいものはどれか」) is cut out of the premise: it would give the number away.
 * - A four-choice question always has one or three wrong options, so showing all four would let the last
 *   one be worked out from the other three. Those questions come in pairs, two options from each, and
 *   every sheet carries the premise of its own question.
 * - A 個数問題 (「いくつあるか」) has any number of wrong statements and is shown whole.
 */
export const AUDIT_CASE_COUNT = 6
export const AUDIT_CLAUSE_COUNT = 4
export const AUDIT_CREDIT = 3

export interface AuditPremise {
  /** 案情 — empty when the stem only names the subject. */
  facts: string
  /** 依据 — 「民法の規定及び判例」 */
  basis: string
  /** なお書き */
  note: string
}

export interface AuditClause {
  id: string
  text: string
  /** true → 适法, false → 违规 */
  lawful: boolean
  explain: TakkenExplainPart[]
  questionId: string
  /** The judgement card this clause is; null for a statement of a 個数問題, which has no card. */
  cardId: string | null
}

export interface AuditSheet {
  questionId: string
  title: string
  premise: AuditPremise
  clauses: AuditClause[]
}

export interface AuditCase {
  id: string
  category: TakkenCategory
  coreTopicId: string
  sheets: AuditSheet[]
}

const ASK = /(?:正しい|誤っている|誤りである|誤った|正しくない|適切でない|不適切な|不適切である|適切な|適切である|違反しない|違反する)もの(?:は|として)?、?(?:どれ|いくつある)か。?/
/** Anything left in a premise that would tell which or how many statements are wrong. */
export const AUDIT_ANSWER_HINT = /正しい|誤って|誤り|誤った|適切|違反する|違反しない|どれか|いくつ|組合せ|全て掲げ/

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim()
/** 「この問」 is exam-paper wording; the case is the same without it. */
const outsideExam = (text: string) => text.replace(/以下この問において/g, '以下').replace(/この問において/g, 'この案件において')

/** The premise of a stem without its request, or null when the stem isn't in the usual form. */
export function readAuditPremise(stem: string): AuditPremise | null {
  const text = tidy(stem)
  const ask = ASK.exec(text)
  if (!ask) return null
  const before = /^(.*?)次の(?:各)?記述のうち、?(.*)$/.exec(text.slice(0, ask.index))
  if (!before) return null
  const premise = {
    facts: outsideExam(before[1]!.trim()).replace(/(?:に関する|についての|における|に関して|について)、?$/, '').trim(),
    basis: outsideExam(before[2]!.trim()).replace(/(?:によれば|に照らし|に)?、?$/, '').trim(),
    note: outsideExam(text.slice(ask.index + ask[0].length).trim()),
  }
  return AUDIT_ANSWER_HINT.test(Object.values(premise).join('')) ? null : premise
}

const KANA_LABELS = ['ア', 'イ', 'ウ', 'エ'] as const
const COUNT_WORDS: Record<string, number> = { なし: 0, 一つ: 1, 二つ: 2, 三つ: 3, 四つ: 4 }
const ZH_VERDICT = /^\s*[：:]?\s*(不违反|违反|对|错|正确|错误)(?:（[^）]*）)?\s*[。，：:]?\s*/
const JA_VERDICT = /^\s*[：:]?\s*は?\s*(違反しない|違反する|違反|正しい|誤り|誤っている)(?:（[^）]*）)?(?:である|です)?\s*[。、：:]?\s*/

/** Splits text at ア・イ・ウ・エ, each label found once and in order; null when that isn't certain. */
function splitAtLabels(text: string, isStart: (at: number) => boolean): { lead: string; parts: string[] } | null {
  const starts: number[] = []
  for (const label of KANA_LABELS) {
    const found = [...text.matchAll(new RegExp(label, 'g'))].map((m) => m.index).filter(isStart)
    if (found.length !== 1 || found[0]! <= (starts.at(-1) ?? -1)) return null
    starts.push(found[0]!)
  }
  return {
    lead: text.slice(0, starts[0]),
    parts: starts.map((start, i) => text.slice(start + 1, starts[i + 1] ?? text.length).trim()),
  }
}

/** Where an explanation stops explaining エ and starts adding up the answer (「综上，正确的有…共3项（答案）」). */
const ZH_TOTAL = /综上|答案|正解|以上|[ア-エ](?:、|和|・)[ア-エ]|只有[ア-エ]|(?:全错|全对|全部正确|全部错误)|(?:正确|错误|违反)(?:的|项)(?:只|共|有|为|仅)/
const JA_TOTAL = /以上(?:より|から|、)|答え|正解|[ア-エ](?:、|・|と)[ア-エ]|[ア-エ]の(?:1つ|一つ|み|1つ)|(?:正しい|誤って|違反)[^。]*(?:つ(?:である|とも)|だけ|のみ)|ものは[1-4一二三四]つ|4つとも/

function dropTotal(text: string, total: RegExp): string {
  const sentences = text.split(/(?<=。)/)
  const end = sentences.findIndex((sentence, index) => index > 0 && total.test(sentence))
  return (end > 0 ? sentences.slice(0, end) : sentences).join('').trim()
}

function splitVerdicts(text: string, verdict: RegExp, total: RegExp): { lawful: boolean; text: string }[] | null {
  const split = splitAtLabels(text, (at) => verdict.test(text.slice(at + 1, at + 16)) && (at === 0 || /[。；】）\s]/.test(text[at - 1]!)))
  if (!split) return null
  return split.parts.map((part, index) => {
    const lead = verdict.exec(part)!
    const body = part.slice(lead[0].length).trim()
    return {
      lawful: /^(?:不违反|对|正确|違反しない|正しい)$/.test(lead[1]!),
      text: index === KANA_LABELS.length - 1 ? dropTotal(body, total) : body,
    }
  })
}

/**
 * A 個数問題 as one sheet of four judged statements. The explanation has to state a verdict for all four,
 * in both languages, and the number of them has to agree with the official answer; otherwise it is left out.
 */
export function readCountQuestion(question: TakkenQuestion): AuditSheet | null {
  const stem = tidy(question.stem)
  const ask = ASK.exec(stem)
  if (!ask || !ask[0].includes('いくつある') || question.explain.includes('复数解')) return null
  const split = splitAtLabels(stem, (at) => at > ask.index && /[。か」）\s]/.test(stem[at - 1]!))
  const premise = split && readAuditPremise(split.lead)
  if (!premise || split.parts.some((part) => part.length < 12)) return null

  const [zhText = '', jaText = ''] = question.explain.split('日：')
  const zh = splitVerdicts(zhText, ZH_VERDICT, ZH_TOTAL)
  const ja = splitVerdicts(jaText, JA_VERDICT, JA_TOTAL)
  if (!zh || !ja || zh.some((item, i) => item.lawful !== ja[i]!.lawful || !item.text || !ja[i]!.text)) return null

  const asksWrong = /^(?:誤|正しくない|適切でない|不適切|違反する)/.test(ask[0])
  const keyed = COUNT_WORDS[question.options.find((o) => o.id === question.correctOptionId)?.text.trim() ?? '']
  if (keyed === undefined || keyed !== zh.filter((item) => item.lawful !== asksWrong).length) return null

  return {
    questionId: question.id,
    title: question.title,
    premise,
    clauses: split.parts.map((text, i) => ({
      id: `${question.id}@${i + 1}`,
      text,
      lawful: zh[i]!.lawful,
      explain: [{ zh: zh[i]!.text, ja: ja[i]!.text }],
      questionId: question.id,
      cardId: null,
    })),
  }
}

/** A four-choice question whose options can each be judged and explained on their own. */
interface AuditSource {
  question: TakkenQuestion
  premise: AuditPremise
  cards: TakkenCard[]
}

export interface AuditBank {
  /** Four-choice questions by core topic. */
  pairs: Map<string, AuditSource[]>
  counts: { question: TakkenQuestion; sheet: AuditSheet; coreTopicId: string }[]
}

export function buildAuditBank(questions: TakkenQuestion[]): AuditBank {
  const cardsByQuestion = new Map<string, TakkenCard[]>()
  for (const card of buildTakkenCards(questions)) {
    cardsByQuestion.set(card.questionId, [...(cardsByQuestion.get(card.questionId) ?? []), card])
  }
  const bank: AuditBank = { pairs: new Map(), counts: [] }
  for (const question of questions) {
    const coreTopicId = resolveCoreTopic(question.tag, question.title, question.stem).id
    const sheet = readCountQuestion(question)
    if (sheet) {
      bank.counts.push({ question, sheet, coreTopicId })
      continue
    }
    const cards = cardsByQuestion.get(question.id) ?? []
    const premise = readStemAsk(question.stem) && readAuditPremise(question.stem)
    if (!premise || cards.length !== 4 || cards.some((card) => card.wholeExplain || /この問|上記|前記/.test(card.statement))) continue
    bank.pairs.set(coreTopicId, [...(bank.pairs.get(coreTopicId) ?? []), { question, premise, cards }])
  }
  return bank
}

/** How often a pair case has 0・1・2・3・4 wrong clauses. */
const VIOLATION_WEIGHTS = [15, 30, 30, 20, 5]

interface AuditPriority {
  records: TakkenAttemptMap
  attempts: TakkenAttemptMap
  missedQuestionIds: Set<string>
}

const wrongCount = (cards: TakkenCard[]) => cards.filter((card) => !card.answer).length
/** Two options of a question with one wrong statement hold 0–1 of it, of one with three wrong 1–2. */
const wrongRange = (source: AuditSource): [number, number] => (wrongCount(source.cards) === 1 ? [0, 1] : [1, 2])

function pickWeighted<T>(items: T[], weight: (item: T) => number, random: () => number): T {
  const total = items.reduce((sum, item) => sum + weight(item), 0)
  let at = random() * total
  return items.find((item) => (at -= weight(item)) < 0) ?? items.at(-1)!
}

function shuffled<T>(items: T[], random: () => number): T[] {
  return items.map((item) => ({ item, at: random() })).sort((a, b) => a.at - b.at).map(({ item }) => item)
}

/** Two options each from `first` and another question of its topic, `wrong` of the four being wrong; null when they can't add up to that. */
function buildPair(first: AuditSource, others: AuditSource[], wrong: number, priority: AuditPriority, random: () => number): AuditSheet[] | null {
  const [low, high] = wrongRange(first)
  const second = others.find((source) => {
    const [from, to] = wrongRange(source)
    return source.question.id !== first.question.id && low + from <= wrong && wrong <= high + to
  })
  if (!second) return null
  const [from, to] = wrongRange(second)
  const inFirst = pickWeighted([low, high].filter((n) => from <= wrong - n && wrong - n <= to), () => 1, random)

  const sheet = (source: AuditSource, wrongs: number): AuditSheet => {
    const due = (card: TakkenCard) => {
      const record = priority.records[card.id]
      return random() + (isDueToday(record) || needsReview(record) ? 2 : isUnpracticed(record) ? 1 : 0)
    }
    const take = (answer: boolean, count: number) => source.cards
      .filter((card) => card.answer === answer)
      .map((card) => ({ card, at: due(card) }))
      .sort((a, b) => b.at - a.at)
      .slice(0, count)
      .map(({ card }) => card)
    return {
      questionId: source.question.id,
      title: source.question.title,
      premise: source.premise,
      clauses: [...take(false, wrongs), ...take(true, 2 - wrongs)]
        .sort((a, b) => a.position - b.position)
        .map((card) => ({ id: card.id, text: card.statement, lawful: card.answer, explain: card.explain, questionId: card.questionId, cardId: card.id })),
    }
  }
  return shuffled([sheet(first, inFirst), sheet(second, wrong - inFirst)], random)
}

/**
 * Six cases on six different topics, in the subject proportions of the exam. Questions missed in the mock
 * exams or due for review come first; `exclude` keeps the previous shift's questions out of the next one.
 */
export function buildAuditShift(
  bank: AuditBank,
  priority: AuditPriority,
  exclude: ReadonlySet<string> = new Set(),
  random: () => number = Math.random,
): AuditCase[] {
  const score = (question: TakkenQuestion, records: (string | undefined)[]) => {
    const states = records.map((id) => (id ? priority.records[id] : priority.attempts[question.id]))
    return random() * 3
      + (priority.missedQuestionIds.has(question.id) ? 2 : 0)
      + (states.some((record) => isDueToday(record)) ? 2 : 0)
      + (states.some((record) => needsReview(record)) ? 1 : 0)
      - (exclude.has(question.id) ? 100 : 0)
  }
  const ranked = <T>(items: T[], rate: (item: T) => number) =>
    items.map((item) => ({ item, at: rate(item) })).sort((a, b) => b.at - a.at).map(({ item }) => item)

  const pairs = ranked([...bank.pairs].flatMap(([coreTopicId, sources]) => sources.map((source) => ({ coreTopicId, source }))),
    ({ source }) => score(source.question, source.cards.map((card) => card.id)))
  const counts = ranked(bank.counts, ({ question }) => score(question, [undefined]))
  const usedTopics = new Set<string>()

  const countCase = (): AuditCase | null => {
    const found = counts.find((item) => !usedTopics.has(item.coreTopicId))
    if (!found) return null
    usedTopics.add(found.coreTopicId)
    return { id: found.question.id, category: classifyTakkenTag(found.question.tag), coreTopicId: found.coreTopicId, sheets: [found.sheet] }
  }
  const pairCase = (category: TakkenCategory): AuditCase | null => {
    // Drawn before the questions, so the number never depends on which questions happen to come first.
    const wrong = pickWeighted([0, 1, 2, 3, 4], (n) => VIOLATION_WEIGHTS[n]!, random)
    for (const { coreTopicId, source } of pairs) {
      if (usedTopics.has(coreTopicId) || classifyTakkenTag(source.question.tag) !== category) continue
      const sameTopic = pairs.filter((item) => item.coreTopicId === coreTopicId).map((item) => item.source)
      const sheets = buildPair(source, sameTopic, wrong, priority, random)
      if (!sheets) continue
      usedTopics.add(coreTopicId)
      return { id: sheets.map((sheet) => sheet.questionId).join('+'), category, coreTopicId, sheets }
    }
    return null
  }

  const cases = [
    countCase(),
    random() < 0.5 ? countCase() : pairCase('宅地建物取引业法等'),
    pairCase('权利关系'),
    pairCase('权利关系'),
    pairCase('法令上的限制'),
    pairCase('税に関する法令'),
  ].filter((item): item is AuditCase => item !== null)
  return shuffled(cases, random)
}

export function auditClauses(item: AuditCase): AuditClause[] {
  return item.sheets.flatMap((sheet) => sheet.clauses)
}

/**
 * Three ways to look into a case, paid from the same few points: the surer the answer, the dearer it is.
 * - ask 盘问: the visitor's reaction to one clause — a hint, not proof
 * - registry 底档: how many clauses of one sheet are wrong, without saying which
 * - uv: whether one clause is lawful
 */
export type AuditProbe = 'ask' | 'registry' | 'uv'
export const AUDIT_PROBE_POINTS = 3
export const AUDIT_PROBE_COST: Record<AuditProbe, number> = { ask: 1, registry: 2, uv: 3 }

/** A liar usually shows it, and an honest visitor sometimes looks nervous too. */
export const NERVOUS_RATE = { wrong: 0.8, lawful: 0.25 }

/** Whether the visitor would look nervous about each clause; drawn once, so asking can't be repeated for a better reading. */
export function drawTells(item: AuditCase, random: () => number = Math.random): Record<string, boolean> {
  return Object.fromEntries(auditClauses(item).map((clause) =>
    [clause.id, random() < (clause.lawful ? NERVOUS_RATE.lawful : NERVOUS_RATE.wrong)]))
}

export type AuditMarks = Record<string, boolean>
/** `missed` 漏查: a wrong clause passed. `falseAlarm` 误判: a right clause rejected. */
export type AuditClauseResult = 'right' | 'missed' | 'falseAlarm'
/** What the visitor does: taken away, slips out, complains, or leaves satisfied. */
export type AuditEnding = 'busted' | 'escaped' | 'offended' | 'cleared'

export interface AuditPlay {
  /** Points spent on this case. */
  spent?: number
  /** Cases judged perfectly in a row before this one. */
  combo?: number
  /** 赌警徽: doubles a perfect case, and anything less costs the reward and a credit. */
  staked?: boolean
}

export interface AuditOutcome {
  results: Record<string, AuditClauseResult>
  right: number
  perfect: boolean
  /** 铁眼: perfect without spending a point. */
  ironEye: boolean
  reward: number
  losesCredit: boolean
  ending: AuditEnding
}

/** Missing a violation and rejecting a lawful clause cost the same, so passing everything is never the safe guess. */
export function judgeAudit(
  item: AuditCase | { cards: { id: string; lawful: boolean }[] },
  marks: AuditMarks,
  { spent = 0, combo = 0, staked = false }: AuditPlay = {},
): AuditOutcome {
  const clauses: { id: string; lawful: boolean }[] = 'cards' in item ? item.cards : auditClauses(item)
  const results: Record<string, AuditClauseResult> = {}
  for (const clause of clauses) {
    results[clause.id] = marks[clause.id] === clause.lawful ? 'right' : clause.lawful ? 'falseAlarm' : 'missed'
  }
  const verdicts = Object.values(results)
  const right = verdicts.filter((result) => result === 'right').length
  const perfect = right === clauses.length
  const ironEye = perfect && spent === 0

  let reward = right === 3 && !staked ? 30000 : 0
  if (perfect) reward = ((ironEye ? 90000 : 60000) + Math.min(combo, 3) * 10000) * (staked ? 2 : 1)
  return {
    results,
    right,
    perfect,
    ironEye,
    reward,
    losesCredit: right <= 2 || (staked && !perfect),
    ending: verdicts.includes('missed') ? 'escaped'
      : verdicts.includes('falseAlarm') ? 'offended'
        : clauses.some((clause) => !clause.lawful) ? 'busted' : 'cleared',
  }
}

export type AuditRank = 'S' | 'A' | 'B' | 'C'

export function auditRank(right: number, total: number): AuditRank {
  const ratio = total ? right / total : 0
  return ratio === 1 ? 'S' : ratio >= 0.8 ? 'A' : ratio >= 0.6 ? 'B' : 'C'
}

/* ------------------------------------------------------------------ */
/* 申报短卡: the shift dealt from the 90 desk cases                      */
/* ------------------------------------------------------------------ */

export type AuditSubject = 'kenri' | 'hourei' | 'gyouhou' | 'zei'
/** `all` covers the four subjects; `wanted` puts the villains not caught yet first. */
export type AuditScope = 'all' | AuditSubject | 'wanted'

/** One declared item. It is judged from what it says: `big` is the claim, `sub` the fact that decides it. */
export interface DeclarationCard {
  /** `desk-32:f2` — the source case and its slot. */
  id: string
  icon: string
  tagZh: string
  tagJa: string
  /** Japanese; the JSON names it this way. */
  big: string
  bigZh: string
  subZh: string
  subJa: string
  /** true → 适法, false → 违规 */
  lawful: boolean
  lawRefZh: string
  lawRefJa: string
  explainZh: string
  explainJa: string
  coreTopicId: string
  /** Differs from the visitor's own case when the card was put in from another one; such cards can be lawful too. */
  sourceCaseId: string
  uvHintZh: string
  uvHintJa: string
  intercomReplyZh: string
  intercomReplyJa: string
  /** A hint only: see NERVOUS_RATE. */
  intercomNervous: boolean
}

export interface DeclarationVisitor {
  nameZh: string
  nameJa: string
  roleZh: string
  roleJa: string
  avatarStyle: string
  speechZh: string
  speechJa: string
}

export interface DeclarationCase {
  /** The visitor's own case, `desk-32`; what the wanted list records as captured. */
  id: string
  shiftId: string
  coreTopicId: string
  subject: AuditSubject
  category: TakkenCategory
  clock: string
  breachRisk: boolean
  visitor: DeclarationVisitor
  phoneChecks: Record<'110' | '220' | '330', { zh: string; ja: string }>
  /** Always about a card that is on the sheet. */
  uvSecret: { cardId: string; textZh: string; textJa: string }
  radarHintZh: string
  radarHintJa: string
  verdictTitleZh: string
  verdictTitleJa: string
  cards: DeclarationCard[]
  /** How many of the four are wrong, 0–3. */
  violations: number
}

export interface DeclarationShiftOptions {
  scope?: AuditScope
  /** `shift-1` … `shift-15`: the six visitors of that shift. Takes the place of `scope`. */
  shiftId?: string
  /** Mix in cards of other cases. Off by default for a classic shift, which then keeps its own four cards. */
  mix?: boolean
  capturedIds?: Iterable<string>
  /** Topics that should turn up more often. */
  weakTopicIds?: Iterable<string>
  /** Cases to leave out while others are left, e.g. those of the previous shift. */
  exclude?: Iterable<string>
  random?: () => number
}

type Bilingual = readonly [zh: string, ja: string]

interface DeskSlot { id: string; icon: string; tagZh: string; tagJa: string; big: string; bigZh: string; subZh: string; subJa: string }
interface DeskReply { askZh: string; askJa: string; replyZh: string; replyJa: string; isKeyClue: boolean }
interface DeskCaseData {
  id: string
  shiftId: string
  coreTopicId: string
  clock: string
  breachRisk: boolean
  radarHintZh: string
  radarHintJa: string
  visitor: DeclarationVisitor
  intercomByDim: Record<string, DeskReply>
  phoneChecks: DeclarationCase['phoneChecks']
  uvSecret: { slotId: string; textZh: string; textJa: string }
  artifacts: { slots: DeskSlot[] }[]
  isFake: boolean
  faultFieldId: string
  verdictTitleZh: string
  verdictTitleJa: string
  explainZh: string
  explainJa: string
  lawRefZh: string
  lawRefJa: string
}

type DeclaredFacts = Omit<DeclarationCard, 'intercomReplyZh' | 'intercomReplyJa' | 'intercomNervous'>
interface CardSource {
  card: DeclaredFacts
  /** May be put on another visitor's sheet. */
  movable: boolean
  /** Has to stay on its own sheet: the violation of a villain, or the card the UV secret is about. */
  fixed: boolean
  /** A plain fact of the case, the first to make room for another card. */
  plainFact: boolean
  /** What this visitor says about the card when nervous, besides hesitating. */
  slip: Bilingual | null
}
interface CaseSource { data: DeskCaseData; subject: AuditSubject; topicId: string; cards: CardSource[] }

const SUBJECT_CATEGORY: Record<AuditSubject, TakkenCategory> = {
  kenri: '权利关系',
  hourei: '法令上的限制',
  gyouhou: '宅地建物取引业法等',
  zei: '税に関する法令',
}
/** Topic ids of the desk cases that the knowledge list files under a wider one. */
const TOPIC_ALIAS: Record<string, string> = {
  'kenri-saiken': 'kenri-hoshou-jouto',
  'kenri-teitou': 'kenri-tanpo',
  'kenri-souzoku': 'kenri-souzoku-kubun-touki',
  'kenri-kubun': 'kenri-souzoku-kubun-touki',
  'hourei-kaihatsu': 'hourei-toshi',
  'gyouhou-hosho': 'gyouhou-hoshoukin',
}
const PLAIN_FACT: Bilingual = ['这是案件的基本事实，本身不违反规定。', '取引の基本的な事実で、それ自体に違反はありません。']
const UV_CLEAN: Bilingual = ['UV显影：没有涂改痕迹，和存档一致', 'UV顕影：書き換えの跡なし。控えと一致']

/** Without check marks, which only wrong cards tended to carry, and with years as everybody writes them. */
const plain = (text: string) => text
  .replace(/^[☑☐]\s*/, '')
  .replace(/令和(\d+)年(?:（\d{4}年?）)?/g, (_, year: string) => `${2018 + Number(year)}年`)
const unquoted = (text: string) => plain(text.replace(/^[“「]|[”」]$/g, ''))
const firstSentence = (text: string) => unquoted(text).split(/(?<=[。！？])/)[0]!

/** Share of the two-character pieces of `text` that also occur in `other`. */
function overlap(text: string, other: string): number {
  const pieces = (value: string) => {
    const letters = [...value.replace(/[\s\p{P}\p{S}]/gu, '')]
    return new Set(letters.slice(1).map((letter, i) => letters[i]! + letter))
  }
  const mine = pieces(text)
  const theirs = pieces(other)
  return mine.size ? [...mine].filter((piece) => theirs.has(piece)).length / mine.size : 0
}

/** The visitor's own answer about a lawful card, if one of them is clearly about it and leaves the law out. */
function ownAnswer(data: DeskCaseData, card: DeclaredFacts): Bilingual | null {
  const rated = Object.values(data.intercomByDim)
    .filter((reply) => !reply.isKeyClue && !/不用|不需要|无需|合法|依法|按规定|即可|不影响/.test(reply.replyZh))
    .map((reply) => ({
      reply,
      at: overlap(card.tagZh + card.bigZh + card.subZh, reply.askZh + reply.replyZh)
        + overlap(card.tagJa + card.big + card.subJa, reply.askJa + reply.replyJa),
    }))
    .sort((a, b) => b.at - a.at)[0]
  if (!rated || rated.at < 0.7) return null
  // 「是的，」 answered the question asked in the old game; here the officer only points at the card.
  return [
    unquoted(rated.reply.replyZh).replace(/^(?:是的?|对|没错|不是|没有|不会|有的?|可以|能用|够|都不是|不包含|取得了|拿到了|写了|说明了|申请过了)[，。]\s*/, ''),
    unquoted(rated.reply.replyJa).replace(/^(?:はい|いいえ|ありません|あります|閉めません|使えます|書きました|申請して)[、。]\s*/, ''),
  ]
}

function readCase(data: DeskCaseData): CaseSource {
  const subject = data.coreTopicId.split('-')[0] as AuditSubject
  const topicId = TOPIC_ALIAS[data.coreTopicId] ?? data.coreTopicId
  const keyReply = Object.values(data.intercomByDim).find((reply) => reply.isKeyClue)
  const cards = data.artifacts.flatMap((artifact) => artifact.slots).map((slot): CardSource => {
    const note = TAKKEN_AUDIT_NOTES[data.id]?.[slot.id] ?? {}
    const lawful = !(data.isFake && slot.id === data.faultFieldId)
    const aboutCase = !data.isFake || !lawful
    const explain = note.why ?? (aboutCase ? [data.explainZh, data.explainJa] : PLAIN_FACT)
    const law = note.law ?? [data.lawRefZh, data.lawRefJa]
    const secret = data.uvSecret.slotId === slot.id
    const card: DeclaredFacts = {
      id: `${data.id}:${slot.id}`,
      icon: slot.icon,
      tagZh: plain(note.tag?.[0] ?? slot.tagZh),
      tagJa: plain(note.tag?.[1] ?? slot.tagJa),
      big: plain(note.big?.[1] ?? slot.big),
      bigZh: plain(note.big?.[0] ?? slot.bigZh),
      subZh: plain(note.sub?.[0] ?? slot.subZh),
      subJa: plain(note.sub?.[1] ?? slot.subJa),
      lawful,
      lawRefZh: plain(law[0]),
      lawRefJa: plain(law[1]),
      explainZh: plain(explain[0]),
      explainJa: plain(explain[1]),
      coreTopicId: topicId,
      sourceCaseId: data.id,
      uvHintZh: plain(secret ? note.uv?.[0] ?? data.uvSecret.textZh : UV_CLEAN[0]),
      uvHintJa: plain(secret ? note.uv?.[1] ?? data.uvSecret.textJa : UV_CLEAN[1]),
    }
    return {
      card,
      movable: !lawful || note.alone === true,
      fixed: !lawful || secret,
      plainFact: !note.why,
      slip: note.slip
        ?? (lawful ? ownAnswer(data, card) : keyReply ? [firstSentence(keyReply.replyZh), firstSentence(keyReply.replyJa)] : null),
    }
  })
  return { data, subject, topicId, cards }
}

let deck: CaseSource[] | null = null
const auditDeck = () => (deck ??= (deskData.cases as unknown as DeskCaseData[]).map(readCase))

/** How often a visitor has 0・1・2・3 wrong cards. */
const DECLARATION_WEIGHTS = [20, 30, 30, 20]
/** How likely the visitor's own case is one of the villains', given that number. */
const VILLAIN_RATE = [0, 0.8, 0.8, 1]
const ALL_SUBJECTS: AuditSubject[] = ['zei', 'hourei', 'gyouhou', 'gyouhou', 'kenri', 'kenri']
/** The ten tax cases share four portraits; a visitor whose own is taken wears a similar one. */
const SIMILAR_PORTRAITS: Record<string, string[]> = {
  glasses: ['suit-brown', 'buyer-sharp', 'casual'],
  homemaker: ['blazer-blue', 'exec-woman'],
}

interface Seat { source: CaseSource; portrait: string; wrong: number }

const drawWrong = (allowed: number[], random: () => number) => pickWeighted(allowed, (n) => DECLARATION_WEIGHTS[n]!, random)

/** Six visitors with six faces, and how many wrong cards each should have. */
function seatVisitors({ scope = 'all', capturedIds = [], weakTopicIds = [], exclude = [] }: DeclarationShiftOptions, random: () => number): Seat[] {
  const captured = new Set(capturedIds)
  const weak = new Set(weakTopicIds)
  const left = new Set(exclude)
  const cases = auditDeck()
  const inScope = (subject: AuditSubject | null) => cases.filter((source) => !subject || source.subject === subject)
  const subjects: (AuditSubject | null)[] = scope === 'all' ? ALL_SUBJECTS : Array(AUDIT_CASE_COUNT).fill(scope === 'wanted' ? null : scope)
  const seats: Seat[] = []

  subjects.forEach((subject, index) => {
    const pool = inScope(subject)
    const fewFaces = new Set(pool.map((source) => source.data.visitor.avatarStyle)).size < AUDIT_CASE_COUNT
    // The honest visitor of a wanted shift is seated last, so as not to take a villain's face.
    const honest = scope === 'wanted' && index === subjects.length - 1
    const planned = scope === 'wanted'
      ? drawWrong(honest ? [0, 1, 2] : [1, 2, 3], random)
      : drawWrong([0, 1, 2, 3], random)
    const villain = scope === 'wanted' ? !honest : random() < VILLAIN_RATE[planned]!

    const faceOf = ({ data: { visitor } }: CaseSource) =>
      [visitor.avatarStyle, ...(fewFaces ? SIMILAR_PORTRAITS[visitor.avatarStyle] ?? [] : [])]
        .find((style) => !seats.some((seat) => seat.portrait === style))
    // The wanted list is about who is still at large; elsewhere new faces matter more than the exact mix.
    const rate = (source: CaseSource) => random()
      + (source.data.isFake === villain ? (scope === 'wanted' ? 1000 : 10) : 0)
      + (scope === 'wanted' && source.data.isFake && !captured.has(source.data.id) ? 400 : 0)
      - (left.has(source.data.id) ? 100 : 0)
      + (weak.has(source.topicId) ? 0.6 : 0)
      - (seats.some((seat) => seat.source.topicId === source.topicId) ? 0.4 : 0)
    const best = pool
      .filter((source) => faceOf(source) && !seats.some((seat) => seat.source === source || seat.source.data.visitor.nameZh === source.data.visitor.nameZh))
      .map((source) => ({ source, at: rate(source) }))
      .sort((a, b) => b.at - a.at)[0]
    if (!best) return
    // Too few cases of the kind asked for: a villain has at least one wrong card, a lawful case room for two.
    const wrong = best.source.data.isFake ? Math.max(planned, 1) : Math.min(planned, 2)
    seats.push({ source: best.source, portrait: faceOf(best.source)!, wrong })
  })
  return shuffled(seats, random)
}

const CALM_ENDINGS: Bilingual[] = [
  ['材料上写的就是这样。', '書類のとおりです。'],
  ['您可以对照材料看。', '書類と見比べてください。'],
  ['我就是这样申报的。', 'この内容で申請しました。'],
  ['没有别的要补充了。', 'ほかに補足はありません。'],
]
const HESITATIONS: Bilingual[] = [
  ['呃…', 'えっ…'],
  ['这个…', 'その…'],
  ['嗯…', 'ええと…'],
  ['啊…', 'あの…'],
]
const pickOne = <T>(items: T[], random: () => number) => items[Math.floor(random() * items.length)]!

/**
 * The answer about one card, drawn once per visitor. Reading a card out is what everybody does when calm,
 * and part of what they do when nervous, so the wording proves no more than the nervousness itself.
 */
function dealCard({ card, slip }: CardSource, random: () => number): DeclarationCard {
  const nervous = random() < (card.lawful ? NERVOUS_RATE.lawful : NERVOUS_RATE.wrong)
  const ending = pickOne(CALM_ENDINGS, random)
  const spoken = (text: string, pause: string) => text.replace(/\s*[▶⇄→]\s*/g, pause)
  let zh = `${card.tagZh}：${spoken(card.bigZh, '，')}。${card.subZh}。${ending[0]}`
  let ja = `${card.tagJa}は、${spoken(card.big, '、')}。${card.subJa}。${ending[1]}`
  if (nervous) {
    const hesitation = pickOne(HESITATIONS, random)
    if (slip && random() < 0.6) [zh, ja] = slip
    if (!/^.{0,3}…/.test(zh)) zh = hesitation[0] + zh
    if (!/^.{0,5}…/.test(ja)) ja = hesitation[1] + ja
  }
  return { ...card, intercomReplyZh: `“${zh}”`, intercomReplyJa: `「${ja}」`, intercomNervous: nervous }
}

/** Two cards about the same thing on one sheet could contradict each other. */
const sameThing = (a: DeclaredFacts, b: DeclaredFacts) => a.sourceCaseId === b.sourceCaseId || a.tagZh.slice(0, 4) === b.tagZh.slice(0, 4)

/**
 * A shift of six visitors with four declared cards each.
 *
 * In a mixed shift a visitor has 0–3 wrong cards. Their own case gives at most one of them; the rest come
 * from other cases of the subject, each with its own facts, article and explanation. Lawful cards are swapped
 * in the same way, or a card that does not fit the visitor would always be a wrong one.
 */
export function buildDeclarationAuditShift(options: DeclarationShiftOptions = {}): DeclarationCase[] {
  const { shiftId, mix = !shiftId, random = Math.random } = options
  let seats: Seat[]
  if (shiftId) {
    const shift = deskData.shifts.find((item) => item.id === shiftId)
    if (!shift) throw new RangeError(`Unknown shift: ${shiftId}`)
    seats = shift.caseIds.map((id) => {
      const source = auditDeck().find((item) => item.data.id === id)!
      const { isFake, visitor } = source.data
      const wrong = mix ? drawWrong(isFake ? [1, 2, 3] : [0, 1, 2], random) : isFake ? 1 : 0
      return { source, portrait: visitor.avatarStyle, wrong }
    })
  } else {
    seats = seatVisitors(options, random)
  }

  const onDuty = new Set(seats.map((seat) => seat.source))
  const spare = auditDeck().filter((source) => !onDuty.has(source))
    .flatMap((source) => source.cards.filter((item) => item.movable).map((item) => ({ ...item, subject: source.subject })))
  const dealt = new Set<string>()
  const added = new Map(seats.map((seat) => [seat, [] as CardSource[]]))
  const weak = new Set(options.weakTopicIds ?? [])
  const addFrom = (seat: Seat, lawful: boolean, count: number) => {
    const extra = added.get(seat)!
    for (let i = 0; i < count; i += 1) {
      const sheet = [...seat.source.cards, ...extra].map((item) => item.card)
      const fitting = spare.filter(({ card, subject }) => subject === seat.source.subject && card.lawful === lawful
        && !dealt.has(card.id) && !sheet.some((other) => sameThing(card, other)))
      const otherTopics = fitting.filter(({ card }) => !sheet.some((other) => other.coreTopicId === card.coreTopicId))
      const pool = otherTopics.length || lawful ? otherTopics : fitting
      if (!pool.length) return
      const chosen = pickWeighted(pool, ({ card }) => (weak.has(card.coreTopicId) ? 3 : 1), random)
      dealt.add(chosen.card.id)
      extra.push(chosen)
    }
  }

  // Wrong cards are dealt first: a small subject has few of them.
  const swaps = new Map(seats.map((seat) => {
    const wrongs = seat.wrong - (seat.source.data.isFake ? 1 : 0)
    const missing = AUDIT_CLAUSE_COUNT - seat.source.cards.length
    const total = mix ? Math.max(wrongs, random() < 0.6 ? 2 : 1) : missing
    return [seat, { wrongs, lawful: total - wrongs }]
  }))
  for (const seat of seats) addFrom(seat, false, swaps.get(seat)!.wrongs)
  for (const seat of seats) addFrom(seat, true, swaps.get(seat)!.lawful)

  return seats.map((seat) => {
    const { data, subject, topicId, cards: own } = seat.source
    const extra = added.get(seat)!
    const kept = [...own]
    for (let surplus = own.length + extra.length - AUDIT_CLAUSE_COUNT; surplus > 0; surplus -= 1) {
      const leaving = pickWeighted(kept.filter((item) => !item.fixed), (item) => (item.plainFact ? 3 : 1), random)
      kept.splice(kept.indexOf(leaving), 1)
    }
    const sheet = [...kept, ...extra]
    const cards = (mix ? shuffled(sheet, random) : sheet).map((item) => dealCard(item, random))
    const secretCard = cards.find((card) => card.id === `${data.id}:${data.uvSecret.slotId}`)!
    const title = TAKKEN_AUDIT_TITLES[data.id] ?? [data.verdictTitleZh, data.verdictTitleJa]
    const ledger = (line: '110' | '220' | '330') => ({ zh: plain(data.phoneChecks[line].zh), ja: plain(data.phoneChecks[line].ja) })
    return {
      id: data.id,
      shiftId: data.shiftId,
      coreTopicId: topicId,
      subject,
      category: SUBJECT_CATEGORY[subject],
      clock: data.clock,
      breachRisk: data.breachRisk,
      visitor: { ...data.visitor, avatarStyle: seat.portrait },
      phoneChecks: { 110: ledger('110'), 220: ledger('220'), 330: ledger('330') },
      uvSecret: { cardId: secretCard.id, textZh: secretCard.uvHintZh, textJa: secretCard.uvHintJa },
      radarHintZh: plain(data.radarHintZh),
      radarHintJa: plain(data.radarHintJa),
      verdictTitleZh: title[0],
      verdictTitleJa: title[1],
      cards,
      violations: cards.filter((card) => !card.lawful).length,
    }
  })
}
