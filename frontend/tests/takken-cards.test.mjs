import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { build } from 'esbuild'

const bundled = await build({
  stdin: {
    contents: `
      export * from './src/utils/takkenCards.ts'
      export * from './src/utils/takkenSession.ts'
      export * from './src/utils/takkenStorage.ts'
      export * from './src/utils/takkenQuestionModel.ts'
      export * from './src/utils/takkenCategories.ts'
    `,
    resolveDir: resolve('.'),
    sourcefile: 'takken-cards-test-entry.ts',
  },
  alias: { '@': resolve('src') },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const runtime = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`)

const bank = runtime.normalizeTakkenQuestions(JSON.parse(readFileSync(resolve('src/data/takken-questions.json'), 'utf8'))).questions
const allCards = runtime.buildTakkenCards(bank)
const cardsOf = (id) => allCards.filter((card) => card.questionId === id)

function question(overrides = {}) {
  return runtime.normalizeTakkenQuestion({
    id: 'q1',
    tag: '权利关系・测试',
    title: '令和1年 問1',
    stem: '次の記述のうち、正しいものはどれか。',
    options: ['これは一番目の長い記述である。', 'これは二番目の長い記述である。', 'これは三番目の長い記述である。', 'これは四番目の長い記述である。'],
    correct: 1,
    explain: '①错。甲。日：誤り。甲。②对（答案）。乙。日：正しい（答え）。乙。③错。丙。日：誤り。丙。④错。丁。日：誤り。丁。',
    takeaway: '要点',
    ...overrides,
  }, [])
}

test('「正しいものはどれか」: only the keyed option is a true statement', () => {
  const cards = runtime.buildTakkenCards([question()])
  assert.deepEqual(cards.map((card) => card.answer), [false, true, false, false])
  assert.deepEqual(cards.map((card) => card.id), ['q1#1', 'q1#2', 'q1#3', 'q1#4'])
})

test('「誤っているものはどれか」: only the keyed option is a false statement', () => {
  const cards = runtime.buildTakkenCards([question({
    stem: '次の記述のうち、誤っているものはどれか。',
    explain: '①对。甲。②错（答案）。乙。③对。丙。④对。丁。',
  })])
  assert.deepEqual(cards.map((card) => card.answer), [true, false, true, true])
})

test('「違反するものはどれか」 becomes a 違反しない／違反する judgement', () => {
  const cards = runtime.buildTakkenCards([question({ stem: '次のうち、宅建業法に違反するものはどれか。', explain: '整题解析。' })])
  assert.ok(cards.every((card) => card.kind === 'violation'))
  assert.deepEqual(cards.map((card) => card.answer), [true, false, true, true])
})

test('count, combination and short-option questions are not split', () => {
  assert.equal(runtime.buildTakkenCards([question({ stem: '次の記述のうち、正しいものはいくつあるか。' })]).length, 0)
  assert.equal(runtime.buildTakkenCards([question({ stem: '正しいものの組合せはどれか。' })]).length, 0)
  assert.equal(runtime.buildTakkenCards([question({ options: ['ア、イ', 'ア、ウ', 'イ、ウ', 'ア、イ、ウ'] })]).length, 0)
})

test('a card is dropped when the explanation contradicts the answer key', () => {
  const cards = runtime.buildTakkenCards([question({ explain: '①错。甲。②对。乙。③错。丙。④对。丁。' })])
  assert.deepEqual(cards.map((card) => card.position), [1, 2, 3])
})

test('each card gets its own explanation, including numbered sub-points, without the 「②对（答案）」 lead-in', () => {
  const cards = runtime.buildTakkenCards([question({
    explain: '总述。①错。甲。②对（答案）。两条途径：①第一条；②第二条。③错。丙。④错。丁。',
  })])
  const second = cards[1].explain.map((part) => part.zh).join('')
  assert.equal(second, '两条途径：①第一条；②第二条。')
  assert.equal(cards[0].explain[0].zh, '甲。')
  assert.equal(cards[1].wholeExplain, false)
})

test('an explanation that is not split per option is shown whole and flagged', () => {
  const [card] = runtime.buildTakkenCards([question({ explain: '只有一段总的解析。' })])
  assert.equal(card.wholeExplain, true)
  assert.equal(card.explain[0].zh, '只有一段总的解析。')
})

test('the bank yields several hundred cards, each with an explanation and a known subject', () => {
  assert.ok(allCards.length > 500, `only ${allCards.length} cards`)
  assert.equal(new Set(allCards.map((card) => card.id)).size, allCards.length)
  assert.deepEqual(allCards.filter((card) => !card.explain.length || !card.explain[0].zh).map((card) => card.id), [])
  assert.deepEqual(bank.filter((item) => runtime.classifyTakkenTag(item.tag) === '其他').map((item) => item.tag), [])
})

test('answer keys fixed against past-exam sources stay fixed in the cards', () => {
  const truthOf = (id) => cardsOf(id).map((card) => card.answer)
  assert.deepEqual(truthOf('h24-19'), [false, false, true, false])
  assert.deepEqual(truthOf('r02s-20'), [false, false, true, false])
  assert.deepEqual(truthOf('h29-23'), [true, false, false, false])
  assert.equal(cardsOf('r02-10-42').length, 0, 'the two-official-answers question must not be drilled')
})

test('a session has the requested size, no repeats, and at most two cards per question', () => {
  const plan = runtime.buildTakkenSession(allCards, {}, {}, 30)
  assert.equal(plan.cards.length, 30)
  assert.equal(new Set(plan.cards.map((card) => card.id)).size, 30)
  const perQuestion = {}
  for (const card of plan.cards) perQuestion[card.questionId] = (perQuestion[card.questionId] ?? 0) + 1
  assert.ok(Math.max(...Object.values(perQuestion)) <= 2)
  assert.equal(plan.review + plan.weak + plan.fresh, 30)
  assert.equal(plan.review, 0)
})

test('due cards come back first but leave room for new ones', () => {
  const answeredLongAgo = new Date('2026-01-01T00:00:00Z')
  const records = {}
  for (const card of allCards.slice(0, 80)) records[card.id] = runtime.applyTakkenAnswer(undefined, false, answeredLongAgo)
  const plan = runtime.buildTakkenSession(allCards, records, {}, 30, new Date('2026-02-01T00:00:00Z'))
  assert.equal(plan.review, 18)
  assert.equal(plan.weak + plan.fresh, 12)
})

test('questions the user got wrong before are prioritised among new cards', () => {
  const target = allCards[200].questionId
  const questionRecords = { [target]: runtime.applyTakkenAnswer(undefined, false) }
  const plan = runtime.buildTakkenSession(allCards, {}, questionRecords, 10, new Date(), () => 0.5)
  assert.ok(plan.cards.some((card) => card.questionId === target))
  assert.ok(plan.weak >= 1)
})

test('weak spots take at most half of the new cards', () => {
  const questionRecords = {}
  for (const card of allCards) questionRecords[card.questionId] ??= runtime.applyTakkenAnswer(undefined, false)
  for (const id of Object.keys(questionRecords).slice(60)) delete questionRecords[id]
  const plan = runtime.buildTakkenSession(allCards, {}, questionRecords, 30)
  assert.equal(plan.weak, 15)
  assert.equal(plan.fresh, 15)
})

test('daily progress counts today and the unbroken run of days', () => {
  const at = (day) => ({ result: 'correct', at: new Date(2026, 4, day, 12).toISOString() })
  const records = { a: { history: [at(7), at(8), at(10), at(10)] }, b: { history: [at(9)] } }
  assert.deepEqual(runtime.takkenDailyProgress(records, new Date(2026, 4, 10, 20)), { answeredToday: 2, streakDays: 4 })
  assert.deepEqual(runtime.takkenDailyProgress(records, new Date(2026, 4, 11, 9)), { answeredToday: 0, streakDays: 4 })
  assert.deepEqual(runtime.takkenDailyProgress(records, new Date(2026, 4, 13, 9)), { answeredToday: 0, streakDays: 0 })
})
