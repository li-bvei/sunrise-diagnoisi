import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { build } from 'esbuild'

const bundled = await build({
  stdin: {
    contents: `
      export * from './src/utils/takkenKnowledge.ts'
      export * from './src/utils/takkenSession.ts'
      export * from './src/utils/takkenCards.ts'
      export * from './src/utils/takkenQuestionModel.ts'
      export * from './src/utils/takkenStorage.ts'
    `,
    resolveDir: resolve('.'),
    sourcefile: 'takken-knowledge-test-entry.ts',
  },
  alias: { '@': resolve('src') },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const runtime = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`)

const rawQuestions = JSON.parse(readFileSync(resolve('src/data/takken-questions.json'), 'utf8'))
const topics = JSON.parse(readFileSync(resolve('src/data/takken-topics.json'), 'utf8'))
const reviewFile = JSON.parse(readFileSync(resolve('src/data/takken-review-cards.json'), 'utf8'))
const questions = runtime.normalizeTakkenQuestions(rawQuestions).questions
const cards = runtime.buildTakkenCards(questions)

test('all 25 core topics (5-question exemption) have unique ids and every question resolves cleanly', () => {
  assert.equal(runtime.TAKKEN_CORE_TOPICS.length, 25)
  assert.equal(new Set(runtime.TAKKEN_CORE_TOPICS.map((t) => t.id)).size, 25)
  for (const q of questions) {
    const core = runtime.resolveCoreTopic(q.tag, q.title, q.stem)
    assert.ok(core && core.id, `failed to resolve core topic for ${q.id}`)
  }
})

test('findTransferQuestions returns distinct sibling questions from the same core topic', () => {
  const sample = questions.find((q) => q.tag.includes('建筑'))
  assert.ok(sample)
  const siblings = runtime.findTransferQuestions(sample, questions, {}, (id) => reviewFile.cards[id], 3)
  assert.ok(siblings.length > 0)
  assert.ok(siblings.every((s) => s.id !== sample.id))
})

test('findTransferCards never repeats the source question or already-queued cards', () => {
  const sample = cards[0]
  const core = runtime.resolveCoreTopic(`${sample.category}・${sample.topic}`, sample.title, sample.stem)
  const transfers = runtime.findTransferCards(sample.questionId, core.id, cards, {}, new Set([sample.id]), 2)
  assert.ok(transfers.every((c) => c.questionId !== sample.questionId && c.id !== sample.id))
})

test('computeCoreTopicStats fuses card and question records and estimates readiness', () => {
  const qRecs = { [questions[0].id]: runtime.applyTakkenAnswer(undefined, false) }
  const cRecs = { [cards[0].id]: runtime.applyTakkenAnswer(runtime.applyTakkenAnswer(undefined, true, new Date(2026, 0, 1)), true, new Date(2026, 0, 2)) }
  const stats = runtime.computeCoreTopicStats(questions, cards, qRecs, cRecs, topics)
  assert.equal(stats.length, 25)
  assert.ok(stats.some((s) => s.needsReviewUnits >= 1))
  assert.ok(stats.some((s) => s.masteredUnits >= 1))
  const readiness = runtime.estimateExamReadiness(stats)
  assert.equal(readiness.byCategory.length, 4)
  assert.ok(readiness.estimatedScore >= 0 && readiness.estimatedScore <= 45)
})

test('buildMockExamPaper builds weighted 45-question paper without duplicates', () => {
  const paper = runtime.buildMockExamPaper(questions, { type: 'weighted', focusWeak: false })
  assert.equal(paper.length, 45)
  assert.equal(new Set(paper.map((q) => q.id)).size, 45)
})

test('buildAiReviewPrompt outputs structured markdown with question and user reason', () => {
  const q = questions[0]
  const prompt = runtime.buildAiReviewPrompt([q], { [q.id]: { wrongChoice: 1, reason: '漏看但书' } }, (id) => reviewFile.cards[id])
  assert.ok(prompt.includes(q.title))
  assert.ok(prompt.includes('漏看但书'))
  assert.ok(prompt.includes('举一反三'))
})
