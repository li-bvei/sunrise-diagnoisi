import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { build } from 'esbuild'
import { chineseOnly } from './helpers/languageScan.mjs'

const bundled = await build({
  stdin: {
    contents: `
      export * from './src/utils/takkenKnowledge.ts'
      export * from './src/utils/takkenSummary.ts'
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

test('land price publication and appraisal questions belong to 不动产价格评定, not to 国税', () => {
  const appraisal = questions.filter((q) => /^税.*(地价公示|地価公示|鉴定评价|鑑定評価)/.test(q.tag))
  assert.ok(appraisal.length >= 7)
  for (const q of appraisal) {
    assert.equal(runtime.resolveCoreTopic(q.tag, q.title, q.stem).id, 'zei-hyoutei', q.id)
  }
  // Tag-only lookups (language labels, weak-point list) must agree, and an unnamed tax tag stays with 国税.
  assert.equal(runtime.resolveCoreTopic('税に関する法令・登录免许税').id, 'zei-kokuzei')
  assert.equal(runtime.resolveCoreTopic('税に関する法令').id, 'zei-kokuzei')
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

test('buildCoreTopicDossiers and searchTakkenKnowledge index all 25 topics, tables, notes, and questions', () => {
  const dossiers = runtime.buildCoreTopicDossiers(questions, cards, topics, reviewFile.cards, reviewFile.tables, {}, {})
  assert.equal(dossiers.length, 25)
  assert.ok(dossiers.every((d) => d.questions.length > 0))
  const byCat = runtime.buildTablesByCategory(dossiers)
  assert.equal(byCat.length, 4)
  assert.ok(byCat.reduce((sum, g) => sum + g.tables.length, 0) > 50)

  const hits35 = runtime.searchTakkenKnowledge('35条', dossiers, topics, questions, reviewFile.cards)
  assert.ok(hits35.coreTopics.length >= 1)
  assert.ok(hits35.tables.length >= 1)
  assert.ok(hits35.notes.length >= 1)
  assert.ok(hits35.questions.length >= 1)

  const multiToken = runtime.searchTakkenKnowledge('借地 更新', dossiers, topics, questions, reviewFile.cards)
  assert.ok(multiToken.coreTopics.length + multiToken.tables.length + multiToken.notes.length + multiToken.questions.length > 0)
})

test('past papers run from the newest sitting to the oldest, Heisei after Reiwa', () => {
  const newestFirst = ['令和8年', '令和4年', '令和3年12月', '令和3年10月', '令和2年12月', '令和元年', '平成30年', '平成12年']
  const keys = newestFirst.map(runtime.eraSortOrder)
  assert.deepEqual(keys, [...keys].sort((a, b) => b - a))
  assert.equal(new Set(keys).size, keys.length)
  for (const dossier of runtime.buildCoreTopicDossiers(questions, cards, topics, reviewFile.cards, reviewFile.tables, {}, {})) {
    const order = dossier.questions.map(({ question }) => runtime.eraSortOrder(runtime.parseQuestionMeta(question.title).era))
    assert.deepEqual(order, [...order].sort((a, b) => b - a), dossier.topic.name)
  }
})

test('search snippets come in one language each', () => {
  const dossiers = runtime.buildCoreTopicDossiers(questions, cards, topics, reviewFile.cards, reviewFile.tables, {}, {})
  for (const word of ['8日', '35条', '抵当権', '時効', '農地', '登记']) {
    const { notes } = runtime.searchTakkenKnowledge(word, dossiers, topics, questions, reviewFile.cards)
    assert.ok(notes.length, word)
    for (const { topic, snippet } of notes) {
      assert.ok(snippet.zh && snippet.ja, topic.id)
      assert.equal(chineseOnly(snippet.ja.replaceAll('補塡', '')), '', `${topic.id}: ${snippet.ja}`)
      assert.doesNotMatch(snippet.ja, /告知后/)
    }
  }
})

test('pass marks are the published ones, and a sitting without one is not given one', () => {
  const marks = Object.fromEntries(runtime.listOfficialExamYears(questions).map(({ era, passingScore, passingScoreOf50 }) => [era, passingScore ?? `${passingScoreOf50}/50`]))
  assert.deepEqual(marks, {
    令和8年: 28, 令和7年: 28, 令和6年: 32, 令和5年: 31, 令和4年: 31, 令和3年12月: '34/50',
    令和3年10月: 29, 令和2年12月: 31, 令和2年10月: 33, 令和元年: 30,
  })
})

test('questions with two official answers accept both, every other question only one', () => {
  const accepted = Object.fromEntries(questions
    .map((q) => [q.id, q.options.flatMap((o, i) => (runtime.isAcceptedAnswer(q, o.id) ? [i + 1] : []))])
    .filter(([, positions]) => positions.length !== 1))
  assert.deepEqual(accepted, { 'r02-10-42': [1, 4], 'r03s-44': [2, 3], 'r08-27': [2, 3] })
  assert.equal(runtime.isAcceptedAnswer(questions[0], undefined), false)
  const prompt = runtime.buildAiReviewPrompt(questions.filter((q) => q.id === 'r08-27'), {}, () => undefined, false)
  assert.match(prompt, /官方正解：选项2 或 选项3/)
})

test('no page-footer text is left at the end of an option', () => {
  const cut = questions.filter(({ options }) => options.some(({ text }) => text.includes('。')) && options.some(({ text }) => !/[。）]$/.test(text.trim())))
  assert.deepEqual(cut.map(({ id }) => id), [])
})
