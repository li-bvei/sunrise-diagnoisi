import baselineData from '@/data/takken-baseline-mocks.json'
import type { TakkenQuestion, TakkenUploadRecord } from '@/types/takken'
import {
  TAKKEN_CATEGORY_ORDER,
  TAKKEN_CATEGORY_WEIGHTS,
  classifyCsvCategory,
  type TakkenCategory,
} from '@/utils/takkenCategories'
import { resolveCoreTopic, type TakkenCoreTopic } from '@/utils/takkenKnowledge'
import { loadTakkenExamDate, loadTakkenUpload, saveTakkenExamDate } from '@/utils/takkenStorage'

export type OfficialTakkenCategory = Exclude<TakkenCategory, '其他'>

export interface TakkenMockSessionEntry {
  id: string
  fileName: string
  date: string
  time?: string
  isBaseline?: boolean
  records: TakkenUploadRecord[]
}

export interface TakkenMockSessionSummary {
  id: string
  fileName: string
  date: string
  time: string
  isBaseline: boolean
  total: number
  score: number
  accuracy: number
  byCategory: Record<OfficialTakkenCategory, { correct: number; total: number }>
}

export interface TakkenSubjectDiagnostic {
  category: OfficialTakkenCategory
  examWeight: number
  targetScore: number
  avgScore: number
  recentAvgScore: number
  totalAnswered: number
  totalCorrect: number
  accuracy: number
  gapToTarget: number
  roiScore: number
  advice: { zh: string; ja: string }
}

export interface TakkenCoreTopicMockStat {
  topic: TakkenCoreTopic
  total: number
  correct: number
  wrong: number
  accuracy: number
  errorRate: number
}

export interface TakkenExternalProfile {
  topicErrorRate: Map<string, number>
  missedQuestionCounts: Map<string, number>
}

export interface TakkenMockProfile {
  sessions: TakkenMockSessionSummary[]
  totalRecords: number
  totalCorrect: number
  overallAccuracy: number
  avgScore45: number
  recent3AvgScore45: number
  bestScore45: number
  safeTarget45: number
  subjectDiagnostics: TakkenSubjectDiagnostic[]
  coreTopicStats: TakkenCoreTopicMockStat[]
  matchedMissedQuestionIds: string[]
  repeatedMissedLabels: { label: string; count: number; questionId: string | null }[]
  externalProfile: TakkenExternalProfile
}

export interface TakkenCountdownInfo {
  examDate: string
  isCustom: boolean
  daysLeft: number
  phase: 'foundation' | 'strengthen' | 'sprint' | 'examday' | 'past'
  phaseLabel: { zh: string; ja: string }
  recommendedDailyCards: number
}

const CUSTOM_SESSIONS_KEY = 'sunrise-diagnosis-takken-mock-csv-sessions-v1'
const BASELINE_DISABLED_KEY = 'sunrise-diagnosis-takken-baseline-disabled'

/** 5-question exemption (45-question) safe-pass target by subject: 18 + 6 + 8 + 2 = 34/45. */
export const TAKKEN_SAFE_TARGETS: Record<OfficialTakkenCategory, number> = {
  '宅地建物取引业法等': 18,
  '法令上的限制': 6,
  '权利关系': 8,
  '税に関する法令': 2,
}

const SUBJECT_ROI_MULTIPLIER: Record<OfficialTakkenCategory, number> = {
  '宅地建物取引业法等': 1.45,
  '税に関する法令': 1.35,
  '法令上的限制': 1.25,
  '权利关系': 0.95,
}

const SUBJECT_ADVICE: Record<OfficialTakkenCategory, { zh: string; ja: string }> = {
  '宅地建物取引业法等': {
    zh: '业法占 20 分且最易提分，把 37 条书面、业务规制、报酬额与 8 种限制冲到 18+ 分，合格基本稳拿。',
    ja: '業法は20問で最も得点源になりやすい分野。37条書面・業務規制・報酬・8種制限で18点超を狙いましょう。',
  },
  '法令上的限制': {
    zh: '规则型记忆题性价比高，重点攻克建筑基准法、农地法、土地区画整理法与国土法的数字门槛，稳拿 6/8 分。',
    ja: '暗記ルール中心で伸びやすい分野。建築基準法・農地法・区画整理・国土法の数字要件を固めて6/8点を目指しましょう。',
  },
  '税に関する法令': {
    zh: '地方税与地价公示稳拿的基础上，专项突破国税（所得税 3000 万控除 / 印纸税 / 赠与税），直接白捡 +1 分。',
    ja: '地方税と地価公示を堅守しつつ、国税（所得税の特例・印紙税・贈与税）を集中的に補えば確実に+1点できます。',
  },
  '权利关系': {
    zh: '避免死磕偏题，把高频的债权总则（保证/连带）、抵当权、时效、借地借家法（土地）与不动产登记稳在 8–9/14 分。',
    ja: '難問に深入りせず、債権総則・抵当権・時効・借地借家法・不動産登記法の頻出論点を固めて8〜9/14点を安定させましょう。',
  },
}

/** Official Takken exam is held on the 3rd Sunday of October each year. */
export function thirdSundayOfOctober(year: number): string {
  const oct1 = new Date(year, 9, 1)
  const firstSundayDay = 1 + ((7 - oct1.getDay()) % 7)
  const thirdSundayDay = firstSundayDay + 14
  return `${year}-10-${String(thirdSundayDay).padStart(2, '0')}`
}

export function defaultNextTakkenExamDate(now: Date = new Date()): string {
  const year = now.getFullYear()
  const thisYearStr = thirdSundayOfOctober(year)
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const targetStart = new Date(`${thisYearStr}T00:00:00`).getTime()
  if (targetStart >= todayStart) return thisYearStr
  return thirdSundayOfOctober(year + 1)
}

export function getTakkenCountdown(unmasteredCards = 600, now: Date = new Date()): TakkenCountdownInfo {
  const saved = loadTakkenExamDate()
  const examDate = saved || defaultNextTakkenExamDate(now)
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const targetStart = new Date(`${examDate}T00:00:00`).getTime()
  const daysLeft = Math.round((targetStart - todayStart) / 86_400_000)

  let phase: TakkenCountdownInfo['phase'] = 'foundation'
  let phaseLabel = { zh: '基础巩固期', ja: '基礎固め期' }
  if (daysLeft < 0) {
    phase = 'past'
    phaseLabel = { zh: '考试日已过（可更新目标日）', ja: '試験日経過（目標日を更新可）' }
  } else if (daysLeft === 0) {
    phase = 'examday'
    phaseLabel = { zh: '本试验决战日', ja: '本試験当日' }
  } else if (daysLeft <= 45) {
    phase = 'sprint'
    phaseLabel = { zh: '考前冲刺期', ja: '直前総仕上げ期' }
  } else if (daysLeft <= 120) {
    phase = 'strengthen'
    phaseLabel = { zh: '弱项突破期', ja: '弱点突破期' }
  }

  const effectiveDays = Math.max(daysLeft, 14)
  // Need ~2 passes to master cards, clamped to comfortable daily habit range 20..60
  const rawDaily = Math.ceil((Math.max(0, unmasteredCards) * 1.5) / effectiveDays)
  const recommendedDailyCards = Math.min(60, Math.max(20, rawDaily))

  return {
    examDate,
    isCustom: Boolean(saved),
    daysLeft,
    phase,
    phaseLabel,
    recommendedDailyCards,
  }
}

export function setTakkenExamDate(date: string | null): void {
  saveTakkenExamDate(date)
}

interface RawBaselineSession {
  id: string
  fileName: string
  date: string
  time: string
  rows: string[][]
}

export function getBaselineMockSessions(): TakkenMockSessionEntry[] {
  const raw = (baselineData as { sessions: RawBaselineSession[] }).sessions
  return raw.map((session) => ({
    id: session.id,
    fileName: session.fileName,
    date: session.date,
    time: session.time,
    isBaseline: true,
    records: session.rows.map(([label = '', result = '', categoryRaw = '', subItemRaw = '']) => ({
      date: session.date,
      label,
      url: null,
      correct: result === '○',
      categoryRaw,
      subItemRaw,
    })),
  }))
}

export function isBaselineEnabled(): boolean {
  if (typeof localStorage === 'undefined') return true
  try {
    return localStorage.getItem(BASELINE_DISABLED_KEY) !== '1'
  } catch {
    return true
  }
}

export function setBaselineEnabled(enabled: boolean): void {
  if (typeof localStorage === 'undefined') return
  try {
    if (enabled) localStorage.removeItem(BASELINE_DISABLED_KEY)
    else localStorage.setItem(BASELINE_DISABLED_KEY, '1')
  } catch {
    // ignore
  }
}

export function loadCustomMockCsvSessions(): TakkenMockSessionEntry[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(CUSTOM_SESSIONS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) return parsed as TakkenMockSessionEntry[]
    }
  } catch {
    // fall through
  }
  // Backward compatibility: migrate legacy single-file upload if present
  const legacy = loadTakkenUpload()
  if (legacy && legacy.records.length > 0) {
    return [{
      id: `legacy-${legacy.fileName}`,
      fileName: legacy.fileName,
      date: legacy.records[0]?.date || legacy.uploadedAt.slice(0, 10),
      time: '',
      isBaseline: false,
      records: legacy.records,
    }]
  }
  return []
}

export function saveCustomMockCsvSessions(sessions: TakkenMockSessionEntry[]): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(CUSTOM_SESSIONS_KEY, JSON.stringify(sessions))
  } catch {
    // ignore quota errors
  }
}

export function appendCustomMockCsvSession(fileName: string, records: TakkenUploadRecord[]): TakkenMockSessionEntry[] {
  const existing = loadCustomMockCsvSessions().filter((s) => s.fileName !== fileName)
  const date = records[0]?.date || new Date().toLocaleDateString('sv-SE').replace(/-/g, '/')
  const next: TakkenMockSessionEntry[] = [
    ...existing,
    {
      id: `csv-${Date.now()}-${fileName}`,
      fileName,
      date,
      time: '',
      isBaseline: false,
      records,
    },
  ]
  saveCustomMockCsvSessions(next)
  return next
}

export function removeCustomMockCsvSession(sessionId: string): TakkenMockSessionEntry[] {
  const next = loadCustomMockCsvSessions().filter((s) => s.id !== sessionId)
  saveCustomMockCsvSessions(next)
  return next
}

export function loadActiveMockSessions(): TakkenMockSessionEntry[] {
  const base = isBaselineEnabled() ? getBaselineMockSessions() : []
  const custom = loadCustomMockCsvSessions()
  const byFile = new Map<string, TakkenMockSessionEntry>()
  for (const s of base) byFile.set(s.fileName, s)
  for (const s of custom) byFile.set(s.fileName, s)
  return [...byFile.values()].sort((a, b) => `${a.date} ${a.time ?? ''}`.localeCompare(`${b.date} ${b.time ?? ''}`))
}

function normalizeTitleKey(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

export function buildTakkenMockProfile(
  questions: TakkenQuestion[],
  sessions: TakkenMockSessionEntry[] = loadActiveMockSessions(),
): TakkenMockProfile {
  const questionIdByTitle = new Map(questions.map((q) => [normalizeTitleKey(q.title), q.id]))

  const sessionSummaries: TakkenMockSessionSummary[] = []
  const catTotals = new Map<OfficialTakkenCategory, { correct: number; total: number }>()
  for (const c of TAKKEN_CATEGORY_ORDER) catTotals.set(c, { correct: 0, total: 0 })

  const coreMap = new Map<string, { topic: TakkenCoreTopic; total: number; correct: number; wrong: number }>()
  const missedLabelCounts = new Map<string, number>()

  let totalRecords = 0
  let totalCorrect = 0

  for (const session of sessions) {
    const byCategory = {} as Record<OfficialTakkenCategory, { correct: number; total: number }>
    for (const c of TAKKEN_CATEGORY_ORDER) byCategory[c] = { correct: 0, total: 0 }
    let score = 0

    for (const rec of session.records) {
      totalRecords += 1
      if (rec.correct) {
        score += 1
        totalCorrect += 1
      } else {
        const key = normalizeTitleKey(rec.label)
        missedLabelCounts.set(key, (missedLabelCounts.get(key) ?? 0) + 1)
      }

      const cat = classifyCsvCategory(rec.categoryRaw)
      if (cat !== '其他') {
        byCategory[cat].total += 1
        if (rec.correct) byCategory[cat].correct += 1
        const agg = catTotals.get(cat)!
        agg.total += 1
        if (rec.correct) agg.correct += 1
      }

      const core = resolveCoreTopic(`${rec.categoryRaw}・${rec.subItemRaw}`, rec.label)
      const entry = coreMap.get(core.id) ?? { topic: core, total: 0, correct: 0, wrong: 0 }
      entry.total += 1
      if (rec.correct) entry.correct += 1
      else entry.wrong += 1
      coreMap.set(core.id, entry)
    }

    sessionSummaries.push({
      id: session.id,
      fileName: session.fileName,
      date: session.date,
      time: session.time ?? '',
      isBaseline: Boolean(session.isBaseline),
      total: session.records.length,
      score,
      accuracy: session.records.length ? Math.round((score / session.records.length) * 100) : 0,
      byCategory,
    })
  }

  const normalizedScores45 = sessionSummaries.map((s) => (s.total > 0 ? (s.score / s.total) * 45 : 0))
  const avgScore45 = normalizedScores45.length
    ? Math.round((normalizedScores45.reduce((a, b) => a + b, 0) / normalizedScores45.length) * 10) / 10
    : 0
  const recent3 = normalizedScores45.slice(-3)
  const recent3AvgScore45 = recent3.length
    ? Math.round((recent3.reduce((a, b) => a + b, 0) / recent3.length) * 10) / 10
    : 0
  const bestScore45 = normalizedScores45.length ? Math.round(Math.max(...normalizedScores45)) : 0

  const recent3Sessions = sessionSummaries.slice(-3)
  const subjectDiagnostics: TakkenSubjectDiagnostic[] = TAKKEN_CATEGORY_ORDER.map((category) => {
    const agg = catTotals.get(category)!
    const examWeight = TAKKEN_CATEGORY_WEIGHTS[category]
    const targetScore = TAKKEN_SAFE_TARGETS[category]
    const avgScore = agg.total > 0 ? Math.round(((agg.correct / agg.total) * examWeight) * 10) / 10 : 0

    let recCorrect = 0
    let recTotal = 0
    for (const s of recent3Sessions) {
      recCorrect += s.byCategory[category].correct
      recTotal += s.byCategory[category].total
    }
    const recentAvgScore = recTotal > 0 ? Math.round(((recCorrect / recTotal) * examWeight) * 10) / 10 : avgScore
    const gapToTarget = Math.max(0, Math.round((targetScore - avgScore) * 10) / 10)
    const roiScore = Math.round(gapToTarget * SUBJECT_ROI_MULTIPLIER[category] * 10) / 10

    return {
      category,
      examWeight,
      targetScore,
      avgScore,
      recentAvgScore,
      totalAnswered: agg.total,
      totalCorrect: agg.correct,
      accuracy: agg.total > 0 ? Math.round((agg.correct / agg.total) * 100) : 0,
      gapToTarget,
      roiScore,
      advice: SUBJECT_ADVICE[category],
    }
  }).sort((a, b) => b.roiScore - a.roiScore)

  const coreTopicStats: TakkenCoreTopicMockStat[] = [...coreMap.values()]
    .map((entry) => {
      const accuracy = entry.total > 0 ? Math.round((entry.correct / entry.total) * 100) : 0
      const errorRate = entry.total > 0 ? entry.wrong / entry.total : 0
      return { ...entry, accuracy, errorRate }
    })
    .sort((a, b) => b.errorRate - a.errorRate || b.wrong - a.wrong)

  const topicErrorRate = new Map<string, number>()
  for (const stat of coreTopicStats) {
    if (stat.wrong > 0) topicErrorRate.set(stat.topic.id, stat.errorRate)
  }

  const missedQuestionCounts = new Map<string, number>()
  const matchedMissedQuestionIds: string[] = []
  const repeatedMissedLabels: { label: string; count: number; questionId: string | null }[] = []

  for (const [label, count] of missedLabelCounts) {
    const qId = questionIdByTitle.get(label) ?? null
    if (qId) {
      missedQuestionCounts.set(qId, count)
      matchedMissedQuestionIds.push(qId)
    }
    if (count >= 2) {
      repeatedMissedLabels.push({ label, count, questionId: qId })
    }
  }
  repeatedMissedLabels.sort((a, b) => b.count - a.count)

  return {
    sessions: sessionSummaries,
    totalRecords,
    totalCorrect,
    overallAccuracy: totalRecords > 0 ? Math.round((totalCorrect / totalRecords) * 100) : 0,
    avgScore45,
    recent3AvgScore45,
    bestScore45,
    safeTarget45: 34,
    subjectDiagnostics,
    coreTopicStats,
    matchedMissedQuestionIds,
    repeatedMissedLabels,
    externalProfile: {
      topicErrorRate,
      missedQuestionCounts,
    },
  }
}
