import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { build } from 'esbuild'
import { chineseOnly, japaneseOnly } from './helpers/languageScan.mjs'

const bundled = await build({
  stdin: {
    contents: `
      export * from './src/utils/takkenQuestionModel.ts'
      export * from './src/utils/takkenCards.ts'
      export * from './src/utils/takkenAudit.ts'
      export * from './src/utils/takkenStorage.ts'
      export { getCoreTopicById } from './src/utils/takkenKnowledge.ts'
      export { TAKKEN_AUDIT_NOTES } from './src/data/takkenAuditNotes.ts'
    `,
    resolveDir: resolve('.'),
    sourcefile: 'takken-audit-test-entry.ts',
  },
  alias: { '@': resolve('src') },
  bundle: true,
  format: 'esm',
  platform: 'node',
  mainFields: ['module', 'main'],
  write: false,
})
const runtime = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`)
const { questions } = runtime.normalizeTakkenQuestions(JSON.parse(readFileSync(resolve('src/data/takken-questions.json'), 'utf8')))
const byId = new Map(questions.map((question) => [question.id, question]))
const cards = new Map(runtime.buildTakkenCards(questions).map((card) => [card.id, card]))
const bank = runtime.buildAuditBank(questions)
const nothing = { records: {}, attempts: {}, missedQuestionIds: new Set() }

/** Repeatable random numbers, so a failure can be reproduced. */
function seeded(seed) {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}
const shifts = Array.from({ length: 400 }, (_, seed) => runtime.buildAuditShift(bank, nothing, new Set(), seeded(seed + 1)))
const wrongIn = (item) => runtime.auditClauses(item).filter((clause) => !clause.lawful).length

test('a shift has six visitors on six topics, four clauses each, in the subject proportions', () => {
  for (const shift of shifts) {
    assert.equal(shift.length, runtime.AUDIT_CASE_COUNT)
    assert.equal(new Set(shift.map((item) => item.coreTopicId)).size, 6)
    assert.equal(shift.filter((item) => item.category === '法令上的限制').length, 1)
    assert.equal(shift.filter((item) => item.category === '税に関する法令').length, 1)
    assert.ok(shift.some((item) => item.sheets.length === 1), 'one 個数問題 at least')
    for (const item of shift) {
      const clauses = runtime.auditClauses(item)
      assert.equal(new Set(clauses.map((clause) => clause.id)).size, 4)
      assert.ok(clauses.every((clause) => clause.explain.length && clause.explain.every((part) => part.zh || part.ja)))
    }
  }
})

test('nothing in the premise tells how many clauses are wrong', () => {
  const sheets = [...bank.counts.map(({ sheet }) => sheet.premise), ...[...bank.pairs.values()].flat().map(({ premise }) => premise)]
  assert.ok(sheets.length > 400)
  for (const premise of sheets) {
    const text = `${premise.facts}${premise.basis}${premise.note}`
    assert.doesNotMatch(text, runtime.AUDIT_ANSWER_HINT)
    assert.doesNotMatch(text, /この問|記述のうち/)
  }
  // Four options of one question have one or three wrong, so three judged clauses would give the fourth away.
  for (const item of shifts.flat()) {
    if (item.sheets.length === 1) assert.match(byId.get(item.sheets[0].questionId).stem, /いくつあるか/)
    else assert.deepEqual(item.sheets.map((sheet) => sheet.clauses.length), [2, 2])
  }
  const spread = [0, 1, 2, 3, 4].map((n) => shifts.flat().filter((item) => wrongIn(item) === n).length / (shifts.length * 6))
  assert.ok(spread[0] > 0.08 && spread[4] > 0.03 && spread.every((share) => share < 0.4), spread.join(' '))
})

test('every clause keeps the official answer', () => {
  for (const item of shifts.flat()) {
    for (const clause of runtime.auditClauses(item)) {
      if (!clause.cardId) continue
      const card = cards.get(clause.cardId)
      assert.equal(clause.text, card.statement)
      assert.equal(clause.lawful, card.answer)
    }
  }
  const words = { なし: 0, 一つ: 1, 二つ: 2, 三つ: 3, 四つ: 4 }
  assert.ok(bank.counts.length >= 50)
  for (const { question, sheet } of bank.counts) {
    const asksWrong = /(?:誤っている|違反する)もの/.test(question.stem)
    const official = words[question.options.find((option) => option.id === question.correctOptionId).text.trim()]
    assert.equal(sheet.clauses.filter((clause) => clause.lawful !== asksWrong).length, official, question.id)
    const stem = question.stem.replace(/\s+/g, ' ')
    for (const clause of sheet.clauses) {
      assert.ok(stem.includes(clause.text), `${question.id}: ${clause.text}`)
      assert.doesNotMatch(clause.explain[0].zh + clause.explain[0].ja, /答案|答え|正解は|综上/, question.id)
    }
  }
})

test('missing a violation and rejecting a lawful clause cost the same', () => {
  const item = shifts.flat().find((entry) => wrongIn(entry) === 2)
  const clauses = runtime.auditClauses(item)
  const marksWith = (flipped) => Object.fromEntries(clauses.map((clause) => [clause.id, flipped.includes(clause) ? !clause.lawful : clause.lawful]))
  const lawful = clauses.filter((clause) => clause.lawful)
  const wrong = clauses.filter((clause) => !clause.lawful)

  const perfect = runtime.judgeAudit(item, marksWith([]), { spent: 1 })
  assert.deepEqual([perfect.right, perfect.reward, perfect.losesCredit], [4, 60000, false])
  const missed = runtime.judgeAudit(item, marksWith([wrong[0]]))
  const falseAlarm = runtime.judgeAudit(item, marksWith([lawful[0]]))
  assert.equal(missed.results[wrong[0].id], 'missed')
  assert.equal(falseAlarm.results[lawful[0].id], 'falseAlarm')
  for (const judged of [missed, falseAlarm]) assert.deepEqual([judged.right, judged.reward, judged.losesCredit], [3, 30000, false])
  const passAll = runtime.judgeAudit(item, Object.fromEntries(clauses.map((clause) => [clause.id, true])))
  assert.deepEqual([passAll.right, passAll.reward, passAll.losesCredit], [2, 0, true])
  assert.deepEqual([24, 23, 19, 15, 14].map((right) => runtime.auditRank(right, 24)), ['S', 'A', 'B', 'B', 'C'])
})

test('stakes, streaks and unused probes change the reward, never the verdict', () => {
  const item = shifts.flat().find((entry) => wrongIn(entry) === 2)
  const clauses = runtime.auditClauses(item)
  const all = Object.fromEntries(clauses.map((clause) => [clause.id, clause.lawful]))
  const oneOff = { ...all, [clauses[0].id]: !clauses[0].lawful }
  const reward = (marks, play) => runtime.judgeAudit(item, marks, play).reward

  assert.equal(reward(all, { spent: 1 }), 60000)
  assert.equal(reward(all, { spent: 0 }), 90000)
  assert.equal(reward(all, { spent: 1, combo: 2 }), 80000)
  assert.equal(reward(all, { spent: 1, combo: 9 }), 90000)
  assert.equal(reward(all, { spent: 1, combo: 1, staked: true }), 140000)
  assert.equal(runtime.judgeAudit(item, all, { spent: 1 }).ironEye, false)
  assert.equal(runtime.judgeAudit(item, oneOff, { spent: 0 }).ironEye, false)

  const safe = runtime.judgeAudit(item, oneOff, { combo: 3 })
  assert.deepEqual([safe.reward, safe.losesCredit], [30000, false])
  const staked = runtime.judgeAudit(item, oneOff, { staked: true })
  assert.deepEqual([staked.reward, staked.losesCredit, staked.right], [0, true, 3])
})

test('the visitor reacts to what was judged', () => {
  const ending = (wrong, marksOf) => {
    const item = shifts.flat().find((entry) => wrongIn(entry) === wrong)
    return runtime.judgeAudit(item, Object.fromEntries(runtime.auditClauses(item).map((clause) => [clause.id, marksOf(clause)]))).ending
  }
  assert.equal(ending(2, (clause) => clause.lawful), 'busted')
  assert.equal(ending(0, () => true), 'cleared')
  assert.equal(ending(0, () => false), 'offended')
  assert.equal(ending(2, () => true), 'escaped')
})

test('a nervous answer is a hint, not proof, and dearer probes tell more', () => {
  const seen = { wrong: [0, 0], lawful: [0, 0] }
  shifts.flat().forEach((item, seed) => {
    const tells = runtime.drawTells(item, seeded(seed + 1))
    for (const clause of runtime.auditClauses(item)) {
      const group = seen[clause.lawful ? 'lawful' : 'wrong']
      group[0] += tells[clause.id] ? 1 : 0
      group[1] += 1
    }
  })
  const wrongShare = seen.wrong[0] / seen.wrong[1]
  const lawfulShare = seen.lawful[0] / seen.lawful[1]
  assert.ok(wrongShare > 0.7 && wrongShare < 0.9, String(wrongShare))
  assert.ok(lawfulShare > 0.15 && lawfulShare < 0.35, String(lawfulShare))
  const { ask, registry, uv } = runtime.AUDIT_PROBE_COST
  assert.ok(ask < registry && registry < uv && uv === runtime.AUDIT_PROBE_POINTS)
})

test('the next shift uses other questions, and missed ones come first', () => {
  const used = new Set(shifts[0].flatMap((item) => item.sheets.map((sheet) => sheet.questionId)))
  const next = runtime.buildAuditShift(bank, nothing, used, seeded(9))
  assert.ok(next.every((item) => used.has(item.sheets[0].questionId) === false))

  const source = [...bank.pairs.get('kenri-shakuchi')][0]
  const missedQuestionIds = new Set([source.question.id])
  const records = Object.fromEntries(source.cards.map((card) => [card.id, runtime.applyTakkenAnswer(undefined, false, new Date('2026-01-01T00:00:00Z'))]))
  const share = (priority) => shifts.filter((_, seed) => runtime.buildAuditShift(bank, priority, new Set(), seeded(seed + 1))
    .some((item) => item.sheets.some((sheet) => sheet.questionId === source.question.id))).length / shifts.length
  assert.ok(share({ records, attempts: {}, missedQuestionIds }) > 0.6)
  assert.ok(share(nothing) < 0.3)
})

/* ---------- 申报短卡: buildDeclarationAuditShift ---------- */

const desk = JSON.parse(readFileSync(resolve('src/data/takken-desk-cases.json'), 'utf8'))
const deskCases = new Map(desk.cases.map((item) => [item.id, item]))
const faultIds = new Set(desk.cases.filter((item) => item.isFake).map((item) => `${item.id}:${item.faultFieldId}`))
const deal = (options, seed) => runtime.buildDeclarationAuditShift({ ...options, random: seeded(seed * 7919) })
const SUBJECTS = ['kenri', 'hourei', 'gyouhou', 'zei']
const SCOPES = ['all', ...SUBJECTS, 'wanted']
const CLASSIC = desk.shifts.map((shift) => shift.id)
const mixed = Array.from({ length: 1200 }, (_, seed) => deal({ scope: 'all' }, seed + 1))
const everyWay = [
  ...SCOPES.map((scope) => ({ scope })),
  ...CLASSIC.flatMap((shiftId) => [{ shiftId }, { shiftId, mix: true }]),
]
const dealt = everyWay.map((options) => ({ options, shifts: Array.from({ length: 60 }, (_, seed) => deal(options, seed + 1)) }))
const allDealt = [...mixed, ...dealt.flatMap(({ shifts: list }) => list)]
/** Every card that can turn up, once each. */
const deckCards = [...new Map(allDealt.flat().flatMap((item) => item.cards).map((card) => [card.id, card])).values()]
const CARD_TEXT = {
  zh: ['tagZh', 'bigZh', 'subZh', 'lawRefZh', 'explainZh', 'uvHintZh', 'intercomReplyZh'],
  ja: ['tagJa', 'big', 'subJa', 'lawRefJa', 'explainJa', 'uvHintJa', 'intercomReplyJa'],
}
const shareOf = (list, test) => list.filter(test).length / list.length

test('every way of dealing gives six visitors with six faces and names, four cards each', () => {
  for (const { options, shifts: list } of dealt) {
    for (const shift of list) {
      const label = JSON.stringify(options)
      assert.equal(shift.length, 6, label)
      assert.equal(new Set(shift.map((item) => item.visitor.avatarStyle)).size, 6, label)
      assert.equal(new Set(shift.map((item) => item.visitor.nameZh)).size, 6, label)
      assert.equal(new Set(shift.map((item) => item.visitor.nameJa)).size, 6, label)
      const ids = shift.flatMap((item) => item.cards.map((card) => card.id))
      assert.equal(ids.length, 24, label)
      assert.equal(new Set(ids).size, 24, `${label}: a card turned up twice`)
      for (const item of shift) {
        assert.equal(item.violations, item.cards.filter((card) => !card.lawful).length)
        assert.ok(item.violations <= 3)
      }
    }
  }
})

test('the visitor, the ledgers and the UV secret stay those of the main case', () => {
  for (const item of allDealt.flat()) {
    const source = deskCases.get(item.id)
    for (const key of ['nameZh', 'nameJa', 'roleZh', 'roleJa', 'speechZh', 'speechJa']) assert.equal(item.visitor[key], source.visitor[key])
    assert.deepEqual(Object.keys(item.phoneChecks), ['110', '220', '330'])
    const secretCard = item.cards.find((card) => card.id === item.uvSecret.cardId)
    assert.ok(secretCard, `${item.id}: the UV secret is about a card that is not there`)
    assert.equal(secretCard.uvHintZh, item.uvSecret.textZh)
    if (source.isFake) assert.ok(item.cards.some((card) => card.id === `${item.id}:${source.faultFieldId}`), item.id)
    assert.equal(item.subject, source.coreTopicId.split('-')[0])
  }
  // Only the ten tax cases need borrowed portraits.
  for (const { options, shifts: list } of dealt) {
    if (options.scope === 'zei') continue
    for (const item of list.flat()) assert.equal(item.visitor.avatarStyle, deskCases.get(item.id).visitor.avatarStyle)
  }
})

test('visitors have 0, 1, 2 or 3 wrong cards at the intended rates', () => {
  const near = (shares, wanted, slack) => shares.forEach((share, n) => assert.ok(Math.abs(share - wanted[n]) < slack, `${n}: ${share}`))
  const spread = (list) => [0, 1, 2, 3].map((n) => shareOf(list.flat(), (item) => item.violations === n))
  near(spread(mixed), [0.2, 0.3, 0.3, 0.2], 0.04)
  for (const scope of SUBJECTS) {
    const shares = spread(Array.from({ length: 300 }, (_, seed) => deal({ scope }, seed + 1)))
    assert.ok(shares.every((share) => share > 0.07 && share < 0.55), `${scope}: ${shares}`)
  }
})

test('a full shift covers the four subjects, and a subject shift stays in its own', () => {
  const count = (shift, subject) => shift.filter((item) => item.subject === subject).length
  for (const shift of mixed) assert.deepEqual(SUBJECTS.map((subject) => count(shift, subject)), [2, 1, 2, 1])
  for (const { options, shifts: list } of dealt) {
    if (SUBJECTS.includes(options.scope)) for (const shift of list) assert.equal(count(shift, options.scope), 6)
  }
  for (const item of allDealt.flat()) {
    for (const card of item.cards) assert.equal(deskCases.get(card.sourceCaseId).coreTopicId.split('-')[0], item.subject)
  }
})

test('cards from other cases bring their own verdict, article and explanation, and can be lawful', () => {
  for (const item of mixed.flat()) {
    const foreign = item.cards.filter((card) => card.sourceCaseId !== item.id)
    assert.ok(foreign.length >= 1 && foreign.length <= 2)
    assert.equal(new Set(foreign.map((card) => card.sourceCaseId)).size, foreign.length)
    for (const card of foreign) {
      if (card.lawful) assert.equal(runtime.TAKKEN_AUDIT_NOTES[card.sourceCaseId][card.id.split(':')[1]].alone, true, card.id)
    }
  }
  for (const card of deckCards) {
    assert.equal(card.id.split(':')[0], card.sourceCaseId)
    assert.equal(card.lawful, !faultIds.has(card.id), card.id)
    assert.ok(runtime.getCoreTopicById(card.coreTopicId), `${card.id}: ${card.coreTopicId}`)
  }
  assert.equal(deckCards.filter((card) => !card.lawful).length, 71, 'every violation can turn up')
})

test('a card that moves to another visitor names nobody of its own case', () => {
  const names = desk.cases.flatMap(({ visitor }) => [visitor.nameZh, visitor.nameJa].map((name) => name.split(' ')[0])).filter((name) => name.length > 1)
  const moved = allDealt.flat().flatMap((item) => item.cards.filter((card) => card.sourceCaseId !== item.id))
  for (const card of moved) {
    for (const key of [...CARD_TEXT.zh, ...CARD_TEXT.ja]) {
      assert.ok([...names, '川口', '川上', '木村'].every((name) => !card[key].includes(name)), `${card.id}: ${card[key]}`)
    }
  }
})

test('two cards of one sheet are never about the same thing', () => {
  for (const item of allDealt.flat()) {
    for (const card of item.cards.filter((entry) => entry.sourceCaseId !== item.id)) {
      const others = item.cards.filter((entry) => entry !== card)
      assert.ok(others.every((entry) => entry.tagZh.slice(0, 4) !== card.tagZh.slice(0, 4)), `${item.id}: ${card.tagZh}`)
      if (item.subject !== 'zei' && card.lawful) assert.ok(others.every((entry) => entry.coreTopicId !== card.coreTopicId))
    }
  }
})

test('every card is complete, short, and shows the same figures in both languages', () => {
  const figures = (text) => (text.match(/\d+(?:[.,]\d+)*/g) ?? []).sort()
  for (const card of deckCards) {
    for (const key of ['id', 'icon', 'coreTopicId', 'sourceCaseId', ...CARD_TEXT.zh, ...CARD_TEXT.ja]) assert.ok(card[key]?.trim(), `${card.id}: ${key}`)
    assert.equal(typeof card.lawful, 'boolean')
    assert.equal(typeof card.intercomNervous, 'boolean')
    assert.ok(card.explainZh.length >= 12 && card.explainJa.length >= 12, card.id)
    assert.match(card.lawRefZh, /第\d+条|告示|别表第/, card.id)
    assert.match(card.lawRefJa, /第\d+条|告示|別表第/, card.id)
    assert.deepEqual(figures(card.big), figures(card.bigZh), card.id)
    assert.ok(card.bigZh.length <= 20 && card.big.length <= 22, `${card.id}: ${card.bigZh} / ${card.big}`)
    assert.ok(card.subZh.length <= 18 && card.subJa.length <= 20, `${card.id}: ${card.subZh} / ${card.subJa}`)
    assert.ok(card.tagZh.length <= 14 && card.tagJa.length <= 18, `${card.id}: ${card.tagZh} / ${card.tagJa}`)
  }
})

test('Chinese and Japanese are never mixed, and nothing sounds like an exam paper', () => {
  const texts = { zh: new Set(), ja: new Set() }
  for (const item of allDealt.flat()) {
    for (const card of item.cards) for (const lang of ['zh', 'ja']) for (const key of CARD_TEXT[lang]) texts[lang].add(card[key])
    for (const [lang, end] of [['zh', 'Zh'], ['ja', 'Ja']]) {
      for (const key of ['name', 'role', 'speech']) texts[lang].add(item.visitor[key + end])
      for (const line of Object.values(item.phoneChecks)) texts[lang].add(line[lang])
      for (const text of [item.uvSecret[`text${end}`], item[`radarHint${end}`], item[`verdictTitle${end}`]]) texts[lang].add(text)
    }
  }
  for (const text of texts.zh) assert.equal(japaneseOnly(text), '', text)
  for (const text of texts.ja) assert.equal(chineseOnly(text), '', text)
  // 「問題なし」 is everyday Japanese in the visitors' lines; on the cards the character does not appear at all.
  for (const card of deckCards) for (const key of CARD_TEXT.ja) assert.doesNotMatch(card[key], /問/, card.id)
  for (const text of [...texts.zh, ...texts.ja]) {
    assert.doesNotMatch(text, /令和|平成|問\d|この問|設問|问\d|真题|设问|考点|高频|必考|必背|口诀|頻出|過去問|措施法|undefined/, text)
  }
})

test('nothing on a card gives the verdict away', () => {
  for (const card of deckCards) {
    for (const key of ['tagZh', 'tagJa', 'bigZh', 'big', 'subZh', 'subJa']) {
      assert.doesNotMatch(card[key], /[☑☐✓✗]|自称|声称|自报|申告(?!登)|主張します|违规|违法|違反|違法|合法|適法/, `${card.id}: ${card[key]}`)
    }
  }
  // No piece of wording that turns up on several cards may belong to the wrong ones only.
  for (const keys of [['tagZh', 'bigZh', 'subZh'], ['tagJa', 'big', 'subJa']]) {
    const pieces = new Map()
    for (const card of deckCards) {
      const own = new Set(keys.flatMap((key) => [...card[key]].slice(1).map((letter, i) => [...card[key]][i] + letter)))
      for (const piece of own) pieces.set(piece, [...(pieces.get(piece) ?? []), card.lawful])
    }
    for (const [piece, verdicts] of pieces) assert.ok(verdicts.length < 5 || verdicts.includes(true), `「${piece}」 is on wrong cards only`)
  }
  const cards = mixed.flat().flatMap((item) => item.cards.map((card, position) => ({ card, position, foreign: card.sourceCaseId !== item.id })))
  const wrongShare = (test) => shareOf(cards.filter(test), ({ card }) => !card.lawful)
  for (const position of [0, 1, 2, 3]) assert.ok(Math.abs(wrongShare((entry) => entry.position === position) - 0.375) < 0.05)
  const foreign = wrongShare((entry) => entry.foreign)
  assert.ok(foreign > 0.35 && foreign < 0.6, `a card from another case is wrong ${foreign} of the time`)
  assert.ok(wrongShare((entry) => !entry.foreign) > 0.2)
})

test('the fact that decides a wrong card is written on it', () => {
  const hidden = Object.entries(runtime.TAKKEN_AUDIT_NOTES).flatMap(([caseId, slots]) => Object.entries(slots).filter(([, note]) => note.hidden).map(([slot, note]) => [`${caseId}:${slot}`, note]))
  assert.equal(hidden.length, 23)
  for (const [id, note] of hidden) {
    assert.ok(faultIds.has(id), id)
    assert.ok(note.sub, `${id} still hides its fact`)
  }
  // Every wrong card can leave its case, so each has a heading that says what it is about.
  for (const id of faultIds) assert.ok(runtime.TAKKEN_AUDIT_NOTES[id.split(':')[0]]?.[id.split(':')[1]], id)
  for (const [caseId, slots] of Object.entries(runtime.TAKKEN_AUDIT_NOTES)) {
    const known = new Set(deskCases.get(caseId).artifacts.flatMap((artifact) => artifact.slots.map((slot) => slot.id)))
    for (const [slot, note] of Object.entries(slots)) {
      assert.ok(known.has(slot), `${caseId}:${slot}`)
      if (note.alone && deskCases.get(caseId).isFake) assert.ok(note.why && note.law, `${caseId}:${slot} has no reason of its own`)
    }
  }
})

test('an answer is a hint, and neither its tone nor its wording is proof', () => {
  const cards = mixed.flat().flatMap((item) => item.cards)
  const nervous = (lawful) => shareOf(cards.filter((card) => card.lawful === lawful), (card) => card.intercomNervous)
  assert.ok(Math.abs(nervous(false) - 0.8) < 0.03 && Math.abs(nervous(true) - 0.25) < 0.03, `${nervous(false)} ${nervous(true)}`)
  const readsOut = (card) => card.intercomReplyZh.includes(`${card.tagZh}：`)
  const calm = cards.filter((card) => !card.intercomNervous)
  assert.ok(calm.every(readsOut) && calm.some((card) => !card.lawful))
  const freelyWorded = cards.filter((card) => !readsOut(card))
  const wrongShare = shareOf(freelyWorded, (card) => !card.lawful)
  assert.ok(wrongShare > 0.55 && wrongShare < 0.9, `a freely worded answer is about a wrong card ${wrongShare} of the time`)
  for (const card of freelyWorded.filter((entry) => !entry.lawful)) {
    assert.doesNotMatch(card.intercomReplyZh, /违法|违规|无效|我错了|对不起/, card.id)
    assert.doesNotMatch(card.intercomReplyJa, /違法|違反|無効|すみません|申し訳/, card.id)
  }
})

test('a UV lamp shows the secret of the case on its own card only', () => {
  for (const card of deckCards) {
    const { uvSecret } = deskCases.get(card.sourceCaseId)
    if (uvSecret.slotId === card.id.split(':')[1]) assert.doesNotMatch(card.uvHintZh, /没有涂改痕迹/, card.id)
    else assert.match(card.uvHintZh, /没有涂改痕迹/, card.id)
    if (!card.lawful) assert.doesNotMatch(card.uvHintZh, /没有涂改痕迹/, card.id)
  }
})

test('a classic shift keeps its visitors and their own cards unless mixing is asked for', () => {
  for (const { id, caseIds } of desk.shifts) {
    const classic = deal({ shiftId: id }, 5)
    assert.deepEqual(classic.map((item) => item.id), caseIds)
    for (const item of classic) {
      const source = deskCases.get(item.id)
      const own = source.artifacts.flatMap((artifact) => artifact.slots.map((slot) => `${item.id}:${slot.id}`))
      assert.deepEqual(item.cards.slice(0, own.length).map((card) => card.id), own)
      assert.equal(item.violations, source.isFake ? 1 : 0)
    }
    const several = Array.from({ length: 40 }, (_, seed) => deal({ shiftId: id, mix: true }, seed + 1))
    for (const shift of several) assert.deepEqual(shift.map((item) => item.id), caseIds)
    assert.ok(several.flat().some((item) => item.violations === 3) && several.flat().some((item) => item.violations === 2))
  }
  assert.throws(() => deal({ shiftId: 'shift-99' }, 1), RangeError)
})

test('a wanted shift brings the villains not caught yet, and one honest visitor', () => {
  const villains = desk.cases.filter((item) => item.isFake).map((item) => item.id)
  const free = ['desk-09', 'desk-17', 'desk-25', 'desk-32', 'desk-46', 'desk-58'].filter((id) => villains.includes(id))
  assert.equal(new Set(free.map((id) => deskCases.get(id).visitor.avatarStyle)).size, free.length)
  const capturedIds = villains.filter((id) => !free.includes(id))
  for (let seed = 1; seed <= 80; seed += 1) {
    const shift = deal({ scope: 'wanted', capturedIds, exclude: free }, seed)
    for (const id of free) assert.ok(shift.some((item) => item.id === id), id)
    assert.equal(shift.filter((item) => !deskCases.get(item.id).isFake).length, 1)
  }
  assert.equal(deal({ scope: 'wanted', capturedIds: villains }, 1).length, 6)
})

test('weak topics come up more often and the previous shift is left out', () => {
  const rate = (options) => shareOf(Array.from({ length: 300 }, (_, seed) => deal(options, seed + 1)).flat().flatMap((item) => item.cards), (card) => card.coreTopicId === 'kenri-tanpo')
  assert.ok(rate({ scope: 'kenri', weakTopicIds: ['kenri-tanpo'] }) > rate({ scope: 'kenri' }) * 1.3)
  for (const scope of ['all', 'kenri', 'gyouhou', 'wanted']) {
    const first = deal({ scope }, 3).map((item) => item.id)
    const next = deal({ scope, exclude: first }, 4).map((item) => item.id)
    assert.ok(next.every((id) => !first.includes(id)), scope)
  }
  assert.deepEqual(deal({}, 11), deal({ scope: 'all' }, 11))
})

test('a dealt visitor is scored by the same rules', () => {
  const item = mixed.flat().find((entry) => entry.violations === 2)
  const marks = Object.fromEntries(item.cards.map((card) => [card.id, card.lawful]))
  const wrong = item.cards.find((card) => !card.lawful)
  assert.deepEqual([runtime.judgeAudit(item, marks, { spent: 1 }).reward, runtime.judgeAudit(item, marks).reward], [60000, 90000])
  assert.equal(runtime.judgeAudit(item, marks, { spent: 1, combo: 9, staked: true }).reward, 180000)
  assert.equal(runtime.judgeAudit(item, marks).ending, 'busted')
  const missed = runtime.judgeAudit(item, { ...marks, [wrong.id]: true })
  assert.deepEqual([missed.right, missed.reward, missed.losesCredit, missed.ending, missed.results[wrong.id]], [3, 30000, false, 'escaped', 'missed'])
  const passedAll = runtime.judgeAudit(item, Object.fromEntries(item.cards.map((card) => [card.id, true])))
  assert.deepEqual([passedAll.right, passedAll.reward, passedAll.losesCredit], [2, 0, true])
  const honest = mixed.flat().find((entry) => entry.violations === 0)
  assert.equal(runtime.judgeAudit(honest, Object.fromEntries(honest.cards.map((card) => [card.id, true]))).ending, 'cleared')
})
