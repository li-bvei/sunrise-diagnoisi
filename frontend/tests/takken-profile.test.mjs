import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { build } from 'esbuild'

const bundled = await build({
  stdin: {
    contents: `
      export * from './src/utils/takkenProfile.ts'
      export * from './src/utils/takkenCsvImport.ts'
      export * from './src/utils/takkenQuestionModel.ts'
      export * from './src/utils/takkenCards.ts'
      export * from './src/utils/takkenSession.ts'
    `,
    resolveDir: resolve('.'),
    sourcefile: 'takken-profile-test-entry.ts',
  },
  alias: { '@': resolve('src') },
  bundle: true,
  format: 'esm',
  platform: 'node',
  mainFields: ['module', 'main'],
  write: false,
})

const runtime = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`)
const rawQuestions = JSON.parse(readFileSync(resolve('src/data/takken-questions.json'), 'utf8'))
const questions = runtime.normalizeTakkenQuestions(rawQuestions).questions
const cards = runtime.buildTakkenCards(questions)

test('countdown defaults to next 3rd Sunday of October and computes positive daysLeft', () => {
  assert.equal(runtime.thirdSundayOfOctober(2026), '2026-10-18')
  assert.equal(runtime.thirdSundayOfOctober(2027), '2027-10-17')
  // On 2026-12-29, next Takken exam is 2027-10-17
  assert.equal(runtime.defaultNextTakkenExamDate(new Date(2026, 11, 29)), '2027-10-17')
  // On 2027-09-15, next Takken exam is still 2027-10-17 (32 days -> sprint phase)
  const sprint = runtime.getTakkenCountdown(300, new Date(2027, 8, 15))
  assert.equal(sprint.examDate, '2027-10-17')
  assert.equal(sprint.daysLeft, 32)
  assert.equal(sprint.phase, 'sprint')
})

test('parseTakkenCsv parses ○, ×, and - (unanswered as wrong)', () => {
  const csv = [
    'No.,学習日,時刻,出典,正誤,分野,細目',
    '1,2026/09/27,15:45,"=HYPERLINK(""https://example.com"",""令和2年10月 問16"")",-,法令上の制限,都市計画法',
    '2,2026/09/27,15:45,"令和7年 問15",○,法令上の制限,都市計画法',
    '3,2026/09/27,15:45,"令和元年 問17",×,法令上の制限,建築基準法',
  ].join('\n')
  const parsed = runtime.parseTakkenCsv(csv)
  assert.equal(parsed.length, 3)
  assert.equal(parsed[0].label, '令和2年10月 問16')
  assert.equal(parsed[0].correct, false)
  assert.equal(parsed[1].correct, true)
  assert.equal(parsed[2].correct, false)
})

test('6 preloaded baseline mock sessions compute accurate diagnostics and boost weak topics in session builder', () => {
  const sessions = runtime.getBaselineMockSessions()
  assert.equal(sessions.length, 6)
  assert.equal(sessions.reduce((s, x) => s + x.records.length, 0), 270)

  const profile = runtime.buildTakkenMockProfile(questions, sessions)
  assert.deepEqual(profile.sessions.map((s) => s.score), [25, 27, 32, 34, 32, 29])
  assert.equal(profile.avgScore45, 29.8)
  assert.equal(profile.recent3AvgScore45, 31.7)
  assert.equal(profile.bestScore45, 34)
  assert.ok(profile.matchedMissedQuestionIds.length >= 70, `expected >=70 matched missed questions, got ${profile.matchedMissedQuestionIds.length}`)
  assert.ok(profile.repeatedMissedLabels.some((r) => r.questionId === 'r03-10-29'))
  assert.ok(profile.repeatedMissedLabels.some((r) => r.questionId === 'r05-32'))

  // Session builder with externalProfile pulls weak spots automatically AND covers all 4 subjects
  const plan = runtime.buildTakkenSession(cards, {}, {}, 30, new Date(), () => 0.1, profile.externalProfile)
  assert.equal(plan.cards.length, 30)
  assert.ok(plan.weak >= 10, `expected external profile to surface weak cards, got weak=${plan.weak}`)
  const catsWithProfile = new Set(plan.cards.map((c) => c.category))
  assert.equal(catsWithProfile.size, 4, `expected all 4 subjects in session, got ${[...catsWithProfile].join(',')}`)

  // Even without externalProfile, a fresh 30-card session must cover all 4 subjects (never 30/30 宅建业法)
  const freshPlan = runtime.buildTakkenSession(cards, {}, {}, 30)
  const catsFresh = new Set(freshPlan.cards.map((c) => c.category))
  assert.equal(catsFresh.size, 4, `expected all 4 subjects in fresh session, got ${[...catsFresh].join(',')}`)
})
