import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { build } from 'esbuild'
import { chineseOnly, japaneseOnly } from './helpers/languageScan.mjs'

const bundled = await build({
  stdin: {
    contents: `
      export * from './src/utils/takkenProfile.ts'
      export * from './src/utils/takkenCsvImport.ts'
      export * from './src/utils/takkenQuestionModel.ts'
      export * from './src/utils/takkenCards.ts'
      export * from './src/utils/takkenSession.ts'
      export * from './src/utils/takkenDeskMeta.ts'
      export * from './src/utils/takkenDeskBankAdapter.ts'
      export * from './src/utils/takkenDeskImpostorForm.ts'
      export * from './src/utils/takkenKnowledge.ts'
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

test('takken desk game v8 has disjoint 6-case shifts (at least 5), Night EX weak-spot matcher, radar hints, breach bosses, zero intra-shift avatar repeats, and clean bilingual text', () => {
  const desk = JSON.parse(readFileSync(resolve('src/data/takken-desk-cases.json'), 'utf8'))
  assert.ok(desk.shifts.length >= 5, `expected >=5 shifts, got ${desk.shifts.length}`)
  assert.equal(desk.intercomDimensions.length, 5)
  assert.equal(desk.cases.length, desk.shifts.length * 6)
  assert.deepEqual(desk.shifts.map((s) => s.dayNumber), desk.shifts.map((_, i) => i + 1))
  const fakeCount = desk.cases.filter((c) => c.isFake).length
  const legalCount = desk.cases.filter((c) => !c.isFake).length
  const breachCount = desk.cases.filter((c) => c.breachRisk).length
  assert.ok(fakeCount >= 14 && legalCount >= 8, `expected balanced mix, got fake=${fakeCount} legal=${legalCount}`)
  assert.ok(breachCount >= 8, `expected >=8 breach bosses, got ${breachCount}`)

  const caseById = new Map(desk.cases.map((c) => [c.id, c]))
  const seenAcrossShifts = new Set()
  for (const s of desk.shifts) {
    assert.ok(s.patience >= 2 && s.patience <= 4, `shift ${s.id} invalid patience`)
    assert.equal(s.caseIds.length, 6, `shift ${s.id} should reference 6 cases`)
    const shiftAvatars = new Set()
    for (const id of s.caseIds) {
      const c = caseById.get(id)
      assert.ok(c, `shift ${s.id} references unknown case ${id}`)
      assert.ok(!seenAcrossShifts.has(id), `case ${id} duplicated across shifts`)
      seenAcrossShifts.add(id)
      assert.ok(!shiftAvatars.has(c.visitor.avatarStyle), `shift ${s.id} repeats avatarStyle ${c.visitor.avatarStyle}`)
      shiftAvatars.add(c.visitor.avatarStyle)
    }
    assert.equal(chineseOnly(s.titleJa), '', `simplified Chinese in shift titleJa (${s.id})`)
    assert.equal(chineseOnly(s.briefJa), '', `simplified Chinese in shift briefJa (${s.id})`)
    assert.equal(japaneseOnly(s.titleZh), '', `Japanese in shift titleZh (${s.id})`)
    assert.equal(japaneseOnly(s.briefZh), '', `Japanese in shift briefZh (${s.id})`)
  }

  // Night 01 + Night 02 combined must have 12 completely unique portraits!
  const first12Avatars = new Set(desk.cases.slice(0, 12).map((c) => c.visitor.avatarStyle))
  assert.equal(first12Avatars.size, 12, `expected 12 unique portraits across Night 01 & 02, got ${first12Avatars.size}`)

  // Night EX dynamic weak-spot squad returns 6 unique-avatar cases
  const ex = runtime.pickNightExCaseIds(desk.cases, 6)
  assert.equal(ex.caseIds.length, 6)
  assert.equal(new Set(ex.caseIds.map((id) => caseById.get(id).visitor.avatarStyle)).size, 6)

  const dimIds = desk.intercomDimensions.map((d) => d.id)
  for (const c of desk.cases) {
    assert.ok(c.artifacts.length >= 2, `case ${c.id} should have at least 2 draggable artifacts`)
    assert.ok(c.radarHintZh && c.radarHintJa, `case ${c.id} missing radar hints`)
    assert.equal(typeof c.breachRisk, 'boolean', `case ${c.id} missing breachRisk`)
    for (const a of c.artifacts) {
      for (const slot of a.slots) {
        assert.equal(slot.accent, undefined, `case ${c.id} slot ${slot.id} should not have spoiler accent`)
      }
    }
    let keyClueCount = 0
    for (const dimId of dimIds) {
      const exDim = c.intercomByDim?.[dimId]
      assert.ok(exDim, `case ${c.id} missing intercom dimension ${dimId}`)
      assert.equal(typeof exDim.isKeyClue, 'boolean', `case ${c.id} dim ${dimId} missing boolean isKeyClue`)
      if (exDim.isKeyClue) keyClueCount += 1
    }
    assert.ok(keyClueCount >= 1, `case ${c.id} must have at least 1 key clue dimension`)
    assert.ok(c.phoneChecks['110'] && c.phoneChecks['220'] && c.phoneChecks['330'], `case ${c.id} missing phone hotlines`)
    const fieldIds = new Set(c.artifacts.flatMap((a) => a.slots.map((s) => s.id)))
    assert.ok(fieldIds.has(c.uvSecret.slotId), `case ${c.id} uvSecret slotId not found`)
    if (c.isFake) {
      assert.ok(c.faultFieldId && fieldIds.has(c.faultFieldId), `fake case ${c.id} missing valid faultFieldId`)
      assert.equal(c.convictionOptions.length, 4, `fake case ${c.id} must have 4 convictionOptions`)
      assert.ok(
        c.convictionOptions.some((o) => o.id === c.correctConvictionId),
        `fake case ${c.id} correctConvictionId not found`,
      )
    } else {
      assert.equal(c.faultFieldId, null, `legal case ${c.id} should have faultFieldId: null`)
    }
    for (const [ja, zh] of [
      [c.visitor.speechJa, c.visitor.speechZh],
      [c.explainJa, c.explainZh],
      [c.verdictTitleJa, c.verdictTitleZh],
      [c.uvSecret.textJa, c.uvSecret.textZh],
      [c.radarHintJa, c.radarHintZh],
      ...Object.values(c.intercomByDim).flatMap((q) => [[q.askJa, q.askZh], [q.replyJa, q.replyZh]]),
      ...Object.values(c.phoneChecks).map((p) => [p.ja, p.zh]),
      ...c.convictionOptions.map((o) => [o.ja, o.zh]),
      ...c.artifacts.flatMap((a) => [
        [a.titleJa, a.titleZh],
        ...a.slots.flatMap((s) => [[s.tagJa, s.tagZh], [s.subJa, s.subZh]]),
      ]),
    ]) {
      assert.equal(chineseOnly(ja), '', `simplified Chinese in desk ja (${c.id}): ${ja}`)
      assert.equal(japaneseOnly(zh), '', `Japanese in desk zh (${c.id}): ${zh}`)
    }
  }
})

test('every desk headline exists in both languages with the same figures', () => {
  const desk = JSON.parse(readFileSync(resolve('src/data/takken-desk-cases.json'), 'utf8'))
  for (const c of desk.cases) {
    for (const s of c.artifacts.flatMap((a) => a.slots)) {
      assert.ok(s.big && s.bigZh, `${c.id} ${s.id} misses a headline`)
      assert.equal(japaneseOnly(s.bigZh), '', `Japanese in ${c.id} ${s.id} bigZh: ${s.bigZh}`)
      assert.equal(chineseOnly(s.big), '', `simplified Chinese in ${c.id} ${s.id} big: ${s.big}`)
      const figures = (text) => (text.match(/\d[\d,.]*/g) ?? []).sort()
      assert.deepEqual(figures(s.bigZh), figures(s.big), `${c.id} ${s.id}: ${s.big} became ${s.bigZh}`)
    }
  }
})

test('desk cases from shift 5 on follow the writing rules: short slots, known topics, no exam wording', () => {
  const desk = JSON.parse(readFileSync(resolve('src/data/takken-desk-cases.json'), 'utf8'))
  const topicIds = new Set(runtime.TAKKEN_CORE_TOPICS.map((topic) => topic.id))
  const shiftOf = new Map(desk.shifts.flatMap((s) => s.caseIds.map((id) => [id, s.id])))
  const recent = desk.cases.filter((c) => Number(c.id.replace('desk-', '')) >= 25)
  assert.ok(recent.length >= 6)
  for (const s of desk.shifts.filter((shift) => shift.dayNumber >= 5)) {
    const cases = s.caseIds.map((id) => desk.cases.find((c) => c.id === id))
    assert.equal(cases.filter((c) => c.isFake).length, 5, `${s.id} should have 5 impostors and 1 legal visitor`)
    const breaches = cases.filter((c) => c.breachRisk)
    assert.ok(breaches.length >= 2 && breaches.length <= 3, `${s.id} should have 2 or 3 breach risks`)
    assert.ok(breaches.every((c) => c.isFake), `${s.id} has a legal visitor who breaches`)
  }
  assert.equal(new Set(recent.map((c) => c.visitor.nameJa)).size, recent.length, 'a visitor name is used twice')
  for (const c of recent) {
    assert.equal(c.shiftId, shiftOf.get(c.id), `${c.id} is listed under another shift`)
    assert.ok(topicIds.has(c.coreTopicId), `${c.id} has unknown topic ${c.coreTopicId}`)
    assert.doesNotMatch(JSON.stringify(c), /令和|平成|問\d|真题|设问/, `${c.id} contains exam wording`)
    const slots = c.artifacts.flatMap((a) => a.slots)
    assert.deepEqual(slots.map((s) => s.id), ['f1', 'f2', 'f3', 'f4'])
    for (const s of slots) {
      assert.ok(s.big.length <= 14 && s.bigZh.length <= 14, `${c.id} ${s.id} big is too long`)
      assert.ok(s.subZh.length <= 18 && s.subJa.length <= 18, `${c.id} ${s.id} sub is too long`)
    }
    assert.equal(c.convictionOptions.length, c.isFake ? 4 : 0)
    for (const o of c.convictionOptions) {
      assert.ok(o.zh.length <= 34 && o.ja.length <= 34, `${c.id} ${o.id} is too long`)
    }
    if (c.isFake) assert.ok(Object.values(c.intercomByDim).some((d) => d.isKeyClue && d.triggersStress), `${c.id} never slips`)
    else assert.ok(Object.values(c.intercomByDim).every((d) => !d.triggersStress), `${c.id} is legal but looks nervous`)
  }
})

test('takken desk live 528-question database adapter builds valid 6-visitor shifts across all 6 modes with zero avatar repeats', () => {
  assert.equal(runtime.DESK_BANK_MODES.length, 6)
  for (const mode of runtime.DESK_BANK_MODES) {
    assert.equal(chineseOnly(mode.titleJa), '', `simplified Chinese in mode titleJa (${mode.id})`)
    assert.equal(chineseOnly(mode.descJa), '', `simplified Chinese in mode descJa (${mode.id})`)
    assert.equal(japaneseOnly(mode.titleZh), '', `Japanese in mode titleZh (${mode.id})`)
    assert.equal(japaneseOnly(mode.descZh), '', `Japanese in mode descZh (${mode.id})`)

    const list = runtime.buildDatabaseShiftCases({
      mode: mode.id,
      questions,
      attempts: {},
      count: 6,
    })
    assert.equal(list.length, 6, `mode ${mode.id} should produce 6 cases`)
    const avatars = new Set(list.map((c) => c.visitor.avatarStyle))
    const qIds = new Set(list.map((c) => c.sourceQuestionId))
    assert.equal(avatars.size, 6, `mode ${mode.id} repeated an avatar`)
    assert.equal(qIds.size, 6, `mode ${mode.id} repeated a sourceQuestionId`)
    assert.ok(list.some((c) => c.isFake && c.breachRisk), `mode ${mode.id} should include >=1 breach boss`)
    assert.ok(list.some((c) => !c.isFake), `mode ${mode.id} should include 1 clean legitimate visitor`)

    // Verify subject-specific modes strictly pull questions from their exact subject!
    const expectedCat =
      mode.id === 'bank-kenri' ? '权利关系'
        : mode.id === 'bank-hourei' ? '法令上的限制'
          : mode.id === 'bank-gyouhou' ? '宅地建物取引业法等'
            : mode.id === 'bank-zei' ? '税に関する法令'
              : null
    if (expectedCat) {
      const qById = new Map(questions.map((q) => [q.id, q]))
      for (const c of list) {
        const src = qById.get(c.sourceQuestionId)
        assert.ok(src && runtime.resolveCoreTopic(src.tag).category === expectedCat, `mode ${mode.id} pulled wrong category for ${c.sourceQuestionId}`)
      }
    }

    for (const c of list) {
      assert.equal(c.artifacts.length, 2)
      const slots = c.artifacts.flatMap((a) => a.slots)
      assert.equal(slots.length, 4)
      for (const s of slots) assert.ok(s.subJa.length >= 12, `short clause in ${c.id}`)
      if (c.isFake) {
        assert.ok(c.faultFieldId && slots.some((s) => s.id === c.faultFieldId))
        assert.equal(c.convictionOptions.length, 4)
        assert.ok(c.convictionOptions.some((o) => o.id === c.correctConvictionId))
      } else {
        assert.equal(c.faultFieldId, null)
      }
    }
  }
})

test('number badges on generated documents are translated for Chinese and keep the whole figure', () => {
  const badges = new Map()
  const allowed = /^[\d,.０-９]+(?:年以内|年以上|年未满|年|个月以内|个月以上|个月|日以内|日|周以内|周|％|%|成|分之\d+|万日元|亿日元|㎡|m|人|名)$/
  for (let round = 0; round < 40; round += 1) {
    for (const mode of runtime.DESK_BANK_MODES) {
      for (const c of runtime.buildDatabaseShiftCases({ mode: mode.id, questions, attempts: {}, count: 6 })) {
        for (const s of c.artifacts.flatMap((a) => a.slots)) {
          assert.equal(japaneseOnly(s.subZh), '', `raw Japanese leaked into Chinese slot subZh: ${s.subZh}`)
          assert.ok(s.bigZh && japaneseOnly(s.bigZh) === '', `Japanese in Chinese headline: ${s.bigZh}`)
          const zh = s.subZh.match(/涉及「(.+?)」/)?.[1]
          if (!zh) continue
          const ja = s.big.split(' · ')[0]
          badges.set(ja, zh)
          assert.match(zh, allowed, `${ja} became ${zh}`)
          assert.deepEqual(zh.match(/[\d,.]+/g), ja.match(/[\d,.]+/g), `${ja} became ${zh}`)
          const raw = s.rawJa.replace(/\s+/g, '').replace(/m[2²]/g, '㎡')
          const at = raw.indexOf(ja)
          assert.ok(at >= 0, `${ja} is not in the clause`)
          if (/分の\d+$/.test(ja)) assert.doesNotMatch(raw.slice(at + ja.length), /^\d/, `${ja} was cut short`)
        }
        for (const text of [c.radarHintZh, c.uvSecret.textZh, c.explainZh, c.phoneChecks['330'].zh, ...c.convictionOptions.map((o) => o.zh)]) {
          assert.doesNotMatch(text, /[\d万億亿]円/, `yen left in Japanese: ${text}`)
        }
      }
    }
  }
  assert.ok([...badges.values()].some((zh) => zh.endsWith('万日元')))
})

test('random hidden wanted impostors generator & wanted hunt shift produce 12 distinct redacted targets and unlockable 6-case hunts', () => {
  const seeds = runtime.generateRandomWantedImpostors(questions, 12)
  assert.equal(seeds.length, 12)
  assert.equal(new Set(seeds.map((s) => s.id)).size, 12)
  assert.equal(new Set(seeds.map((s) => s.questionId)).size, 12)
  assert.equal(new Set(seeds.map((s) => s.avatarStyle)).size, 12)
  for (const s of seeds) {
    assert.equal(chineseOnly(s.codenameJa), '', `simplified Chinese in codenameJa (${s.id})`)
    assert.equal(chineseOnly(s.roleJa), '', `simplified Chinese in roleJa (${s.id})`)
    assert.equal(japaneseOnly(s.codenameZh), '', `Japanese in codenameZh (${s.id})`)
    assert.equal(japaneseOnly(s.roleZh), '', `Japanese in roleZh (${s.id})`)
  }

  const hunt = runtime.buildWantedShiftCases({
    wantedPool: seeds,
    capturedIds: [],
    questions,
    count: 6,
  })
  assert.equal(hunt.length, 6)
  assert.equal(new Set(hunt.map((c) => c.visitor.avatarStyle)).size, 6)
  const wantedCases = hunt.filter((c) => c.wantedId)
  assert.equal(wantedCases.length, 5, 'wanted hunt should include 5 hidden wanted impostors + 1 clean visitor')
  assert.ok(hunt.some((c) => !c.isFake), 'wanted hunt should include 1 clean legitimate decoy')
  assert.ok(wantedCases.every((c) => seeds.some((s) => s.id === c.id)), 'wanted hunt cases must match seed ids for gallery unlock')

  // Verify dynamic adaptive difficulty scales smoothly from LV.1 to LV.4
  assert.equal(runtime.getAdaptiveDifficulty(10).level, 1)
  assert.equal(runtime.getAdaptiveDifficulty(40).level, 2)
  assert.equal(runtime.getAdaptiveDifficulty(65).level, 3)
  assert.equal(runtime.getAdaptiveDifficulty(90).level, 4)
  assert.equal(runtime.getAdaptiveDifficulty(90).pokerFace, true)

  // Verify 《最后一部电梯》 6 uncanny anomaly archetypes are cleanly bilingual & deterministic
  assert.equal(runtime.IMPOSTOR_ANOMALIES.length, 6)
  for (const a of runtime.IMPOSTOR_ANOMALIES) {
    assert.equal(chineseOnly(a.label.ja), '', `simplified Chinese in anomaly label.ja (${a.type})`)
    assert.equal(chineseOnly(a.tell.ja), '', `simplified Chinese in anomaly tell.ja (${a.type})`)
    assert.equal(japaneseOnly(a.label.zh), '', `Japanese in anomaly label.zh (${a.type})`)
    assert.equal(japaneseOnly(a.tell.zh), '', `Japanese in anomaly tell.zh (${a.type})`)
  }
  const pickedA = runtime.pickImpostorAnomaly('wanted-test-seed-1')
  const pickedB = runtime.pickImpostorAnomaly('wanted-test-seed-1')
  assert.equal(pickedA.type, pickedB.type)

  // Verify DB-generated cases stay 100% in-character (no 4th-wall exam year/number in speech or serials)
  const dbShift = runtime.buildDatabaseShiftCases({
    mode: 'bank-smart',
    questions,
    attempts: {},
    count: 6,
  })
  assert.equal(dbShift.length, 6)
  for (const item of dbShift) {
    assert.ok(!/令和|平成|問\d+/.test(item.visitor.speechZh), `4th-wall exam title leaked into speechZh: ${item.visitor.speechZh}`)
    assert.ok(!/令和|平成|問\d+/.test(item.visitor.speechJa), `4th-wall exam title leaked into speechJa: ${item.visitor.speechJa}`)
    for (const art of item.artifacts) {
      assert.ok(!/令和|平成|問\d+/.test(art.serial), `4th-wall exam title leaked into serial: ${art.serial}`)
      for (const sl of art.slots) {
        assert.equal(japaneseOnly(sl.subZh), '', `raw Japanese leaked into Chinese slot subZh: ${sl.subZh}`)
      }
    }
  }
})
