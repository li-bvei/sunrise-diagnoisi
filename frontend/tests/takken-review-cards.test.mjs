import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const read = (name) => JSON.parse(readFileSync(new URL(`../src/data/${name}`, import.meta.url), 'utf8'))
const questions = read('takken-questions.json')
const { tables, cards } = read('takken-review-cards.json')
const filled = (value) => typeof value === 'string' && value.trim() !== ''

test('every question in the bank has exactly one recall card', () => {
  assert.deepEqual(Object.keys(cards).sort(), questions.map((question) => question.id).sort())
})

test('each card carries the fields its type needs and nothing else', () => {
  const allowed = ['type', 'topic', 'importance', 'table', 'question', 'variants', 'recall', 'answer', 'confusions', 'notes']
  for (const [id, card] of Object.entries(cards)) {
    assert.deepEqual(Object.keys(card).filter((key) => !allowed.includes(key)), [], id)
    assert.ok(filled(card.topic) && filled(card.question) && filled(card.answer), id)
    assert.ok(['高', '中', '低'].includes(card.importance), id)
    assert.equal(card.type === 'case', Array.isArray(card.variants), id)
    if (card.type === 'case') {
      assert.ok(card.variants.length >= 2 && card.variants.length <= 3, id)
      assert.ok(card.variants.every((variant) => filled(variant.q) && filled(variant.a)), id)
    }
    assert.equal(card.type === 'table', card.table !== undefined, id)
    if (card.table) assert.ok(tables[card.table], `${id} -> ${card.table}`)
    assert.equal(card.type === 'core', card.recall === undefined, id)
    if (card.confusions !== undefined) assert.ok(Array.isArray(card.confusions) && card.confusions.every(filled), id)
    for (const note of card.notes ?? []) assert.ok(['更正', '需核对'].includes(note.kind) && filled(note.text), id)
  }
})

test('comparison tables are rectangular, complete and all in use', () => {
  const used = new Set(Object.values(cards).map((card) => card.table))
  for (const [id, table] of Object.entries(tables)) {
    assert.ok(used.has(id), `${id} is not used by any card`)
    assert.ok(filled(table.title) && filled(table.law) && table.headers.length >= 2, id)
    for (const row of table.rows) assert.ok(row.length === table.headers.length && row.every(filled), `${id}: ${row[0]}`)
  }
})

test('cards never guess why the user got a question wrong', () => {
  assert.doesNotMatch(JSON.stringify({ tables, cards }), /错因|你(错|混淆|误|忽略|没)/)
})
