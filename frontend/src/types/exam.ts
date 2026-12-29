export type ExamId = 'takken' | 'fe' | 'boki'
export type ManagedExamId = 'fe' | 'boki'

export interface BilingualText {
  zh: string
  ja: string
}

export interface ExamSectionMeta {
  id: string
  label: BilingualText
  shortLabel: BilingualText
  examWeight: number
  description: BilingualText
}

export interface ExamCoreTopic {
  id: string
  sectionId: string
  name: string
  nameJa: string
  examWeight: number
  summary: string
  summaryJa: string
  keywords: string[]
}

export interface ExamComparisonTable {
  id: string
  coreTopicId: string
  title: string
  titleJa: string
  headers: BilingualText[]
  rows: BilingualText[][]
  refNote?: BilingualText
}

export interface ExamVariantItem {
  qZh: string
  qJa: string
  aZh: string
  aJa: string
}

export interface ExamQuestionOption {
  label: string
  textJa: string
  textZh: string
}

export interface ExamQuestion {
  id: string
  examId: ManagedExamId
  sectionId: string
  coreTopicId: string
  title: string
  source: string
  stemJa: string
  stemZh: string
  codeBlock?: string
  options: ExamQuestionOption[]
  correctIndex: number
  explainZh: string
  explainJa: string
  takeawayZh: string
  takeawayJa: string
  confusionsZh?: string[]
  confusionsJa?: string[]
  variants?: ExamVariantItem[]
  tableId?: string
}

export type BokiElement = 'asset' | 'liability' | 'equity' | 'revenue' | 'expense'

export interface BokiAccountChoice {
  ja: string
  zh: string
  element: BokiElement
}

export interface BokiJournalLine {
  accountJa: string
  amount: number
}

export interface BokiJournalQuestion {
  id: string
  sectionId: 'boki-3' | 'boki-2-comm' | 'boki-2-ind'
  coreTopicId: string
  title: string
  promptJa: string
  promptZh: string
  accountChoices: BokiAccountChoice[]
  debit: BokiJournalLine[]
  credit: BokiJournalLine[]
  explainJa: string
  explainZh: string
  takeawayJa: string
  takeawayZh: string
  variants?: ExamVariantItem[]
  tableId?: string
}

export interface BokiAccountReference {
  ja: string
  zh: string
  element: BokiElement
  level: '3' | '2'
  noteZh: string
  noteJa: string
}

export interface ExamBankData {
  examId: ManagedExamId
  version: string
  sections: ExamSectionMeta[]
  coreTopics: ExamCoreTopic[]
  tables: ExamComparisonTable[]
  questions: ExamQuestion[]
  journalQuestions?: BokiJournalQuestion[]
  accountRef?: BokiAccountReference[]
}

export interface ExamMockRecord {
  id: string
  examId: ManagedExamId
  presetId: string
  labelZh: string
  labelJa: string
  takenAt: string
  durationSec: number
  total: number
  score: number
  passingRatio: number
  bySection: Record<string, { correct: number; total: number }>
  wrongQuestionIds: string[]
}

export interface ExamTopicStat {
  topic: ExamCoreTopic
  section: ExamSectionMeta | undefined
  questionCount: number
  journalCount: number
  totalUnits: number
  practicedUnits: number
  masteredUnits: number
  needsReviewUnits: number
  dueTodayUnits: number
  masteryRatio: number
  urgencyScore: number
}

export interface BokiJournalGrade {
  correct: boolean
  debitBalanced: boolean
  expectedTotal: number
  userDebitTotal: number
  userCreditTotal: number
  debitMatches: boolean
  creditMatches: boolean
}
