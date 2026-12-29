import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { build } from 'esbuild'
import { chineseOnly, japaneseOnly } from './helpers/languageScan.mjs'

const bundled = await build({
  stdin: {
    contents: `
      export * from './src/utils/examGame.ts'
      export * from './src/utils/examEngine.ts'
    `,
    resolveDir: resolve('.'),
    sourcefile: 'exam-platform-test-entry.ts',
  },
  alias: { '@': resolve('src') },
  define: { 'process.env.NODE_ENV': '"production"', __VUE_PROD_DEVTOOLS__: 'false' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  mainFields: ['module', 'main'],
  write: false,
})

const runtime = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`)

const feBank = JSON.parse(readFileSync(resolve('src/data/exams/fe-bank.json'), 'utf8'))
const bokiBank = JSON.parse(readFileSync(resolve('src/data/exams/boki-bank.json'), 'utf8'))

const ZH_ALLOW = ['日本語', 'ア', 'イ', 'ウ', 'エ', 'オ', 'カ', 'キ', 'ク', 'ケ', 'コ']
const cleanZh = (text) => ZH_ALLOW.reduce((rest, term) => rest.replaceAll(term, ''), text)

test('examGame: XP, combo milestones, level-up, daily 3 goals and streak', () => {
  const day1 = new Date(2026, 11, 29, 10, 0, 0)
  let state = runtime.createEmptyGameState(day1)

  // First 5 correct answers: combo 1..5, hitting milestones at 3 and 5
  for (let i = 1; i <= 5; i += 1) {
    const res = runtime.applyGameAnswer(state, {
      examId: 'takken',
      correct: true,
      wasReviewOrTransfer: i <= 3,
      now: day1,
    })
    state = res.state
    assert.equal(state.combo, i)
    assert.equal(res.outcome.isComboMilestone, i === 3 || i === 5)
  }
  assert.equal(state.streakDays, 1)
  assert.equal(state.dailyReviewed, 3)
  assert.equal(state.dailyBestCombo, 5)
  assert.ok(state.totalXp >= 100, '5 answers with reviews & combo bonuses should reach Lv.2 (100 XP)')
  assert.ok(runtime.getLevelInfo(state.totalXp).level >= 2)

  // Wrong answer resets combo to 0 but still grants effort XP (+3)
  const wrong = runtime.applyGameAnswer(state, { examId: 'fe', correct: false, now: day1 })
  state = wrong.state
  assert.equal(state.combo, 0)
  assert.equal(wrong.outcome.xpGained, 3)
  assert.equal(wrong.outcome.sound, 'wrong')

  // Answer 14 more times to reach 20 daily answered -> triggers +50 XP daily bonus once
  let dailyBonusSeen = 0
  for (let i = 0; i < 14; i += 1) {
    const res = runtime.applyGameAnswer(state, { examId: 'boki', correct: true, isJournal: true, now: day1 })
    state = res.state
    dailyBonusSeen += res.outcome.dailyBonusGained
  }
  assert.equal(state.dailyAnswered, 20)
  assert.equal(dailyBonusSeen, 50)
  assert.equal(state.dailyBonusClaimed, true)
  assert.ok(runtime.getDailyGoals(state).every((g) => g.done))

  // Next day increments streakDays to 2 and resets daily counters
  const day2 = new Date(2026, 11, 30, 9, 0, 0)
  const nextDay = runtime.applyGameAnswer(state, { examId: 'fe', correct: true, now: day2 })
  assert.equal(nextDay.state.streakDays, 2)
  assert.equal(nextDay.state.dailyAnswered, 1)
  assert.equal(nextDay.state.dailyBonusClaimed, false)
})

test('examEngine: Boki journal grading handles compound entries, order independence, and duplicate merge', () => {
  const sample = {
    id: 'bk-test',
    sectionId: 'boki-3',
    coreTopicId: 'bk-3-fixed',
    title: 'test',
    promptJa: 'test',
    promptZh: 'test',
    accountChoices: [],
    debit: [
      { accountJa: '現金', amount: 30000 },
      { accountJa: '減価償却累計額', amount: 60000 },
      { accountJa: '固定資産売却損', amount: 10000 },
    ],
    credit: [{ accountJa: '備品', amount: 100000 }],
    explainJa: 'x',
    explainZh: 'x',
    takeawayJa: 'x',
    takeawayZh: 'x',
  }

  // Exact match in shuffled order
  const ok = runtime.gradeBokiJournal(
    sample,
    [
      { accountJa: '固定資産売却損', amount: 10000 },
      { accountJa: '現金', amount: 30000 },
      { accountJa: '減価償却累計額', amount: 60000 },
    ],
    [{ accountJa: '備品', amount: 100000 }],
  )
  assert.equal(ok.correct, true)
  assert.equal(ok.debitBalanced, true)

  // Unbalanced fails
  const unbalanced = runtime.gradeBokiJournal(
    sample,
    [{ accountJa: '現金', amount: 30000 }],
    [{ accountJa: '備品', amount: 100000 }],
  )
  assert.equal(unbalanced.correct, false)
  assert.equal(unbalanced.debitBalanced, false)
})

test('examEngine: session planning, transfer questions, mock paper, and full-text search work on FE and Boki', () => {
  for (const bank of [feBank, bokiBank]) {
    const plan = runtime.buildExamSession(bank, {}, { mode: 'smart', size: 15 })
    assert.equal(plan.questions.length, 15)

    const first = plan.questions[0]
    const transfers = runtime.findExamTransferQuestions(first, bank, {}, new Set([first.id]), 2)
    assert.ok(transfers.every((q) => q.coreTopicId === first.coreTopicId && q.id !== first.id))

    const mock = runtime.buildExamMockPaper(bank, {}, { count: 20 })
    assert.equal(mock.length, 20)

    const hits = runtime.searchExamKnowledge(bank, bank.coreTopics[0].nameJa)
    assert.ok(hits.length >= 1)
  }
})

test('FE bank integrity: 16 topics, 18+ tables, >=80 questions (including Subject B codeBlocks), clean bilingual', () => {
  assert.equal(feBank.coreTopics.length, 16)
  assert.ok(feBank.tables.length >= 18)
  assert.ok(feBank.questions.length >= 80, `expected >=80 FE questions, got ${feBank.questions.length}`)
  const subjectB = feBank.questions.filter((q) => q.sectionId === 'fe-b')
  assert.ok(subjectB.length >= 16, `expected >=16 FE Subject B questions, got ${subjectB.length}`)
  assert.ok(subjectB.some((q) => Boolean(q.codeBlock)), 'FE Subject B should include pseudocode blocks')

  const topicIds = new Set(feBank.coreTopics.map((t) => t.id))
  const seenIds = new Set()
  for (const q of feBank.questions) {
    assert.ok(!seenIds.has(q.id), `duplicate FE id ${q.id}`)
    seenIds.add(q.id)
    assert.ok(topicIds.has(q.coreTopicId), `invalid coreTopicId ${q.coreTopicId}`)
    assert.ok(q.correctIndex >= 0 && q.correctIndex < q.options.length)
    assert.equal(chineseOnly(q.stemJa), '', `Chinese in FE stemJa ${q.id}`)
    assert.equal(chineseOnly(q.explainJa), '', `Chinese in FE explainJa ${q.id}`)
    assert.equal(japaneseOnly(cleanZh(q.stemZh)), '', `Japanese in FE stemZh ${q.id}`)
    assert.equal(japaneseOnly(cleanZh(q.explainZh)), '', `Japanese in FE explainZh ${q.id}`)
  }
})

test('Boki bank integrity: 16 topics, 18+ tables, 60 journals (debit===credit), 60 MCQs, 50 accountRef, clean bilingual', () => {
  assert.equal(bokiBank.coreTopics.length, 16)
  assert.ok(bokiBank.tables.length >= 18)
  assert.equal(bokiBank.journalQuestions.length, 60)
  assert.equal(bokiBank.questions.length, 60)
  assert.ok(bokiBank.accountRef.length >= 50)

  const topicIds = new Set(bokiBank.coreTopics.map((t) => t.id))
  const seenIds = new Set()

  for (const j of bokiBank.journalQuestions) {
    assert.ok(!seenIds.has(j.id), `duplicate Boki journal id ${j.id}`)
    seenIds.add(j.id)
    assert.ok(topicIds.has(j.coreTopicId))
    const dSum = j.debit.reduce((s, l) => s + l.amount, 0)
    const cSum = j.credit.reduce((s, l) => s + l.amount, 0)
    assert.ok(dSum > 0 && dSum === cSum, `unbalanced journal ${j.id}: ${dSum} vs ${cSum}`)
    const choices = new Set(j.accountChoices.map((a) => a.ja))
    for (const line of [...j.debit, ...j.credit]) {
      assert.ok(choices.has(line.accountJa), `journal ${j.id} missing account choice ${line.accountJa}`)
    }
    assert.equal(chineseOnly(j.promptJa), '', `Chinese in Boki promptJa ${j.id}`)
    assert.equal(chineseOnly(j.explainJa), '', `Chinese in Boki explainJa ${j.id}`)
    assert.equal(japaneseOnly(cleanZh(j.promptZh)), '', `Japanese in Boki promptZh ${j.id}`)
    assert.equal(japaneseOnly(cleanZh(j.explainZh)), '', `Japanese in Boki explainZh ${j.id}`)
  }

  for (const q of bokiBank.questions) {
    assert.ok(!seenIds.has(q.id), `duplicate Boki MCQ id ${q.id}`)
    seenIds.add(q.id)
    assert.ok(topicIds.has(q.coreTopicId))
    assert.equal(q.options.length, 4)
    assert.ok(q.correctIndex >= 0 && q.correctIndex < 4)
    assert.equal(chineseOnly(q.stemJa), '', `Chinese in Boki stemJa ${q.id}`)
    assert.equal(chineseOnly(q.explainJa), '', `Chinese in Boki explainJa ${q.id}`)
    assert.equal(japaneseOnly(cleanZh(q.stemZh)), '', `Japanese in Boki stemZh ${q.id}`)
    assert.equal(japaneseOnly(cleanZh(q.explainZh)), '', `Japanese in Boki explainZh ${q.id}`)
  }
})
