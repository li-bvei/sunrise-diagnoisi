import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { build } from 'esbuild'
import { chineseOnly, collectStrings, japaneseOnly } from './helpers/languageScan.mjs'

const bundled = await build({
  stdin: {
    contents: `
      export { createPinia, setActivePinia } from 'pinia'
      export * from './src/stores/settings.ts'
      export * from './src/utils/takkenI18n.ts'
      export * from './src/data/takkenLabels.ts'
      export * from './src/utils/takkenQuestionModel.ts'
      export * from './src/utils/takkenKnowledge.ts'
    `,
    resolveDir: resolve('.'),
    sourcefile: 'language-test-entry.ts',
  },
  alias: { '@': resolve('src') },
  define: { 'import.meta.env.VITE_DEFAULT_LOCALE': 'undefined', 'process.env.NODE_ENV': '"production"', __VUE_PROD_DEVTOOLS__: 'false' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  mainFields: ['module', 'main'],
  write: false,
})
const runtime = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`)

const json = (path) => JSON.parse(readFileSync(resolve(path), 'utf8'))
const questions = json('src/data/takken-questions.json')
const topics = json('src/data/takken-topics.json')
const reviewCards = Object.values(json('src/data/takken-review-cards.json').cards)
const strings = collectStrings(resolve('src')).filter(({ file }) => !file.startsWith('data/universities/'))

/** Official Japanese names that stay as they are in Chinese copy. */
const JAPANESE_TERMS = [
  'クーリング・オフ', '子ども・子育て拠出金', '子育て',
  '1号イ、ロ、ハ', '1号イ、ロ', '（1号イ）', '（1号ロ）', '（1号ハ）', '高度専門職1号イ（高度学術研究活動）', '高度専門職1号ロ（高度専門・技術活動）', '高度専門職1号ハ（高度経営・管理活動）',
  '懲役', '登録講習修了者', '問1〜問45', '不動産適正取引推進機構', '日本語',
  'レインズ',
]
const withoutTerms = (text) => JAPANESE_TERMS.reduce((rest, term) => rest.replaceAll(term, ''), text)

function useLanguage(saved = {}) {
  const store = new Map(Object.entries(saved))
  globalThis.localStorage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) }
  globalThis.document = { documentElement: { lang: '' } }
  runtime.setActivePinia(runtime.createPinia())
  return { settings: runtime.useSettingsStore(), takken: runtime.useTakkenDisplay(), store }
}

test('Japanese copy contains no simplified Chinese', () => {
  const wrong = strings.filter(({ language, text }) => language === 'ja' && chineseOnly(text))
  assert.deepEqual(wrong.map(({ file, text }) => `${file}: ${chineseOnly(text)} in ${text}`), [])
})

test('Chinese copy contains no Japanese beyond the listed official terms', () => {
  const wrong = strings.filter(({ language, text }) => language === 'zh' && japaneseOnly(withoutTerms(text)))
  assert.deepEqual(wrong.map(({ file, text }) => `${file}: ${japaneseOnly(withoutTerms(text))} in ${text}`), [])
})

test('no page or component shows copy that exists in one language only', () => {
  const neutral = new Set([
    '中文', '日本語', '日', '中', // the language switch and the 日/中 marks name themselves
    '東京都', '大阪府', '年', '坪）', '/月', '物件', // written the same in both languages
    '万円', // pay download file name, fixed by the owner on 2026-09-26
    '其他', // a subject id, shown through categoryLabel
    ' 官方全真模拟（', '智能弱项模拟考（', '官方考纲权重模拟考（', '题）', // saved exam titles, shown through mockExamNames
  ])
  const wrong = strings.filter(({ file, language, text }) =>
    /^(views|components|layouts|router|App)/.test(file)
    && file !== 'components/takken/TakkenReviewBack.vue' // imported nowhere
    && !language && /\p{Script=Han}|[ぁ-ゖァ-ヺ]/u.test(text)
    && !/^\d+月$/.test(text) && !(file === 'App.vue') && !neutral.has(text))
  assert.deepEqual(wrong.map(({ file, text }) => `${file}: ${text}`), [])
})

test('every takken tag, heading, source and note mark has a name in both languages', () => {
  const pairs = [
    ...[...questions, ...topics].map(({ tag }) => [tag, runtime.takkenTagNames(tag)]),
    ...topics.flatMap(({ sections }) => sections.map(({ heading }) => [heading, { zh: runtime.TAKKEN_HEADING_ZH[heading] ?? heading, ja: runtime.TAKKEN_HEADING_JA[heading] }])),
    ...reviewCards.flatMap(({ notes = [] }) => notes.map(({ kind }) => [kind, { zh: kind, ja: runtime.TAKKEN_NOTE_KIND_JA[kind] }])),
    ...topics.map(({ source }) => [source, { zh: '', ja: runtime.TAKKEN_SOURCE_JA[source] ?? source }]),
    ...runtime.TAKKEN_CORE_TOPICS.flatMap((topic) => [[topic.name, { zh: topic.name, ja: topic.nameJa }], [topic.summary, { zh: topic.summary, ja: topic.summaryJa }]]),
  ]
  for (const [raw, names] of pairs) {
    assert.ok(names?.ja, `no Japanese for ${raw}`)
    assert.equal(chineseOnly(names.ja), '', `Chinese in the Japanese name of ${raw}: ${names.ja}`)
    assert.equal(japaneseOnly(withoutTerms(names.zh)), '', `Japanese in the Chinese name of ${raw}: ${names.zh}`)
  }
})

test('every reference note and explanation can be read in Japanese without Chinese', () => {
  const texts = []
  const collect = (value) => {
    if (Array.isArray(value)) value.forEach(collect)
    else if (value && typeof value === 'object') {
      if (typeof value.zh === 'string') { if (value.zh) texts.push([value.zh, runtime.topicText(value).ja]) }
      else Object.values(value).forEach(collect)
    }
  }
  collect(topics)
  for (const { id, explain } of questions) for (const part of runtime.splitTakkenExplain(explain)) texts.push([`${id} ${part.zh}`, part.ja])
  for (const [source, ja] of texts) {
    assert.ok(ja, `no Japanese for ${source}`)
    assert.equal(chineseOnly(ja.replaceAll('補塡', '')), '', `Chinese in ${ja}`)
  }
})

test('sub-points written as 中文；日：日本語 inside one item are sorted by language', () => {
  assert.deepEqual(runtime.splitTakkenExplain('①对。需要：①甲；日：①正しい。必要なのは①甲、②乙方案；日：②乙案、③丙方案。日：③丙案。'), [
    { zh: '①对。需要：①甲；②乙方案；③丙方案。', ja: '①正しい。必要なのは①甲、②乙案、③丙案。' },
  ])
})

test('the header and the takken switch share one language state', () => {
  const { settings, takken, store } = useLanguage()
  assert.equal(takken.displayMode.value, 'bilingual')
  // Chosen on any page, before a takken page was ever opened.
  settings.setLocale('ja-JP')
  assert.equal(takken.displayMode.value, 'ja')
  takken.setDisplayMode('zh')
  assert.equal(settings.locale, 'zh-CN')
  takken.setDisplayMode('bilingual')
  assert.equal(settings.locale, 'zh-CN')
  settings.setLocale('zh-CN')
  assert.equal(takken.displayMode.value, 'zh')
  takken.setDisplayMode('ja')
  assert.equal(settings.locale, 'ja-JP')
  assert.equal(useLanguage(Object.fromEntries(store)).takken.displayMode.value, 'ja')
})

test('a saved language is respected on the first takken visit', () => {
  assert.equal(useLanguage({ 'sunrise-diagnosis-locale': 'ja-JP' }).takken.displayMode.value, 'ja')
  assert.equal(useLanguage({ 'sunrise-diagnosis-locale': 'ja-JP', 'sunrise-diagnosis-takken-display-mode': 'bilingual' }).takken.displayMode.value, 'bilingual')
})

test('single-language modes show one language and bilingual mode shows both', () => {
  const { takken } = useLanguage()
  const topic = runtime.TAKKEN_CORE_TOPICS[0]
  assert.equal(takken.topicName(topic), `${topic.nameJa} / ${topic.name}`)
  assert.equal(takken.heading('易错陷阱'), 'ひっかけ注意 / 易错陷阱')
  takken.setDisplayMode('zh')
  assert.equal(takken.topicName(topic), topic.name)
  assert.equal(takken.categoryLabel('税に関する法令'), '税相关法令')
  takken.setDisplayMode('ja')
  assert.equal(takken.topicName(topic), topic.nameJa)
  assert.equal(takken.content({ zh: '只有中文的新笔记', ja: '' }), runtime.MISSING_JA)
})

test('mock exams saved in one language are listed in the current one', () => {
  const names = { zh: '令和6年 官方全真模拟（45题）', ja: '令和6年 本試験模試（45問）' }
  assert.deepEqual(runtime.mockExamNames(names.zh), names)
  assert.deepEqual(runtime.mockExamNames(names.ja), names)
  assert.equal(runtime.mockExamNames('弱点集中模試（45問）').zh, '智能弱项模拟考（45题）')
})

test('the AI review prompt is written in the language on screen', () => {
  const bank = runtime.normalizeTakkenQuestions(questions).questions
  const prompt = runtime.buildAiReviewPrompt([bank[0]], { [bank[0].id]: { wrongChoice: 1 } }, () => ({ answer: '中文规则' }), true)
  assert.equal(chineseOnly(prompt), '')
  assert.match(prompt, /自分の誤答：肢1/)
})
