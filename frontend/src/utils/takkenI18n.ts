import { computed } from 'vue'
import { TAKKEN_CATEGORY_NAMES, TAKKEN_HEADING_JA, TAKKEN_HEADING_ZH, TAKKEN_NOTE_KIND_JA, TAKKEN_SOURCE_JA, takkenTagNames, type TakkenLabel } from '@/data/takkenLabels'
import { TAKKEN_TOPIC_JA } from '@/data/takkenTopicJa'
import { useSettingsStore, type TakkenDisplayMode } from '@/stores/settings'
import type { TakkenBilingualText } from '@/types/takken'
import type { TakkenCategory } from '@/utils/takkenCategories'
import { resolveCoreTopic, type TakkenCoreTopic } from '@/utils/takkenKnowledge'

export type { TakkenDisplayMode }

export const REASON_PRESETS_BILINGUAL: TakkenLabel[] = [
  { zh: '漏看例外/但书', ja: '例外・ただし書の見落とし' },
  { zh: '记混数字/期限', ja: '数字・期限の混同' },
  { zh: '主体/对象搞错', ja: '主体・対象者の取り違え' },
  { zh: '法条未记牢', ja: '条文・ルールの記憶不足' },
  { zh: '日语理解偏差', ja: '日本語表現の読み違え' },
  { zh: '蒙对/不确定', ja: '勘で正解・根拠があいまい' },
]

/** Shown in Japanese mode where the bank has no Japanese, instead of slipping Chinese into the page. */
export const MISSING_JA = '（日本語訳は未登録です）'

/** A reference-note text with its Japanese filled in from the front-end map when the bank has none. */
export function topicText(content: TakkenBilingualText): TakkenLabel {
  return { zh: content.zh, ja: content.ja || TAKKEN_TOPIC_JA[content.zh] || '' }
}

const MOCK_LABELS: { zh: RegExp; ja: RegExp; names: (era: string, count: string) => TakkenLabel }[] = [
  {
    zh: /^(.*) 官方全真模拟（(\d+)题）$/,
    ja: /^(.*) 本試験模試（(\d+)問）$/,
    names: (era, count) => ({ zh: `${era} 官方全真模拟（${count}题）`, ja: `${era} 本試験模試（${count}問）` }),
  },
  {
    zh: /^(智能弱项)模拟考（(\d+)题）$/,
    ja: /^(弱点集中)模試（(\d+)問）$/,
    names: (_, count) => ({ zh: `智能弱项模拟考（${count}题）`, ja: `弱点集中模試（${count}問）` }),
  },
  {
    zh: /^(官方考纲权重)模拟考（(\d+)题）$/,
    ja: /^(出題比率スマート)模試（(\d+)問）$/,
    names: (_, count) => ({ zh: `官方考纲权重模拟考（${count}题）`, ja: `出題比率スマート模試（${count}問）` }),
  },
]

/** Saved mock exams keep the title they were taken under, in whichever language was on that day. */
export function mockExamNames(saved: string): TakkenLabel {
  for (const { zh, ja, names } of MOCK_LABELS) {
    const match = zh.exec(saved) ?? ja.exec(saved)
    if (match) return names(match[1]!, match[2]!)
  }
  return { zh: saved, ja: saved }
}

/**
 * Language of the whole takken suite, derived from the site-wide setting:
 * - `zh` / `ja`: one language only. The original exam questions stay Japanese, and content that exists
 *   only in Chinese (review cards, 口诀) stays folded or hidden in `ja`.
 * - `bilingual`: study content (subjects, topics, notes, explanations) shows both languages in full;
 *   buttons, counters and hints follow the header language.
 */
export function useTakkenDisplay() {
  const settings = useSettingsStore()
  const displayMode = computed(() => settings.takkenDisplayMode)
  const isJaUi = computed(() => settings.locale === 'ja-JP')

  /** Interface copy. */
  function t(zh: string, ja: string): string {
    return isJaUi.value ? ja : zh
  }

  /** Study content on one line; both languages in bilingual mode. */
  function both({ zh, ja }: TakkenLabel): string {
    if (displayMode.value === 'zh') return zh
    if (displayMode.value === 'ja') return ja || MISSING_JA
    return !ja || ja === zh ? zh : `${ja} / ${zh}`
  }

  function tagName(rawTag: string): string {
    const names = takkenTagNames(rawTag)
    if (names) return both(names)
    // A tag this build has never seen: its core topic is at least named in both languages.
    const core = resolveCoreTopic(rawTag)
    return both({ zh: core.name, ja: core.nameJa })
  }

  return {
    displayMode,
    setDisplayMode: settings.setTakkenDisplayMode,
    isJaUi,
    t,
    both,
    tagName,
    categoryLabel: (category: TakkenCategory) => both(TAKKEN_CATEGORY_NAMES[category] ?? { zh: category, ja: category }),
    topicName: (topic: TakkenCoreTopic) => both({ zh: topic.name, ja: topic.nameJa }),
    topicSummary: (topic: TakkenCoreTopic): TakkenLabel => ({ zh: topic.summary, ja: topic.summaryJa }),
    content: (text: TakkenBilingualText) => both(topicText(text)),
    heading: (heading: string) => both({ zh: TAKKEN_HEADING_ZH[heading] ?? heading, ja: TAKKEN_HEADING_JA[heading] ?? '' }),
    source: (source: string) => both({ zh: source, ja: TAKKEN_SOURCE_JA[source] ?? source }),
    noteKind: (kind: string) => both({ zh: kind, ja: TAKKEN_NOTE_KIND_JA[kind] ?? kind }),
    optionName: (position: number) => t(`选项${position}`, `肢${position}`),
  }
}
