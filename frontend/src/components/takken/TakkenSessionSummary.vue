<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import TakkenBilingualText from '@/components/takken/TakkenBilingualText.vue'
import type { TakkenCard } from '@/utils/takkenCards'
import type { TakkenCardResult, TakkenMistakeNotes, TakkenQuestion } from '@/types/takken'
import { buildAiReviewPrompt, resolveCoreTopic, type TakkenCoreTopic } from '@/utils/takkenKnowledge'
import { takkenReviewCard } from '@/utils/takkenReviewCards'
import { useTakkenDisplay } from '@/utils/takkenI18n'

const props = defineProps<{
  cards: TakkenCard[]
  results: (TakkenCardResult | undefined)[]
  questionMap: Map<string, TakkenQuestion>
  mistakeNotes: TakkenMistakeNotes
}>()

const emit = defineEmits<{
  retry: [cards: TakkenCard[]]
  transferDrill: [coreTopicIds: string[]]
  again: []
  home: []
}>()

const { displayMode, isJaUi, t, topicName, topicSummary } = useTakkenDisplay()

const RING = 2 * Math.PI * 52
const TOPICS_SHOWN = 6

const solid = computed(() => props.results.filter((result) => result === 'ok').length)
const missed = computed(() => props.cards.filter((_, index) => props.results[index] !== 'ok'))
const percent = computed(() => (props.cards.length ? Math.round((solid.value / props.cards.length) * 100) : 0))

const weakCoreTopics = computed(() => {
  const map = new Map<string, { topic: TakkenCoreTopic; count: number; takeaways: string[] }>()
  for (const card of missed.value) {
    const core = resolveCoreTopic(`${card.category}・${card.topic}`, card.title, card.stem)
    let entry = map.get(core.id)
    if (!entry) {
      entry = { topic: core, count: 0, takeaways: [] }
      map.set(core.id, entry)
    }
    entry.count += 1
    if (card.takeaway && !entry.takeaways.includes(card.takeaway) && entry.takeaways.length < 2) {
      entry.takeaways.push(card.takeaway)
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count)
})

const headline = computed(() => {
  if (percent.value === 100) return t('这一组全部拿下', '全問クリア！完璧です')
  if (percent.value >= 80) return t('很稳，错题已排入明天强化', '高水準！ミスした肢は明日復習へ')
  if (percent.value >= 60) return t('薄弱考点已定位，趁热举一反三', '弱点論点を特定、類題で定着させよう')
  return t('错题已入强化队列，先吃透这几个考点', 'まずは以下の弱点論点を集中復習しよう')
})

async function copyAiPrompt() {
  const missedQuestions = missed.value
    .map((card) => props.questionMap.get(card.questionId))
    .filter((q): q is TakkenQuestion => !!q)
  const prompt = buildAiReviewPrompt(missedQuestions, props.mistakeNotes, takkenReviewCard, isJaUi.value)
  if (!prompt) return
  try {
    await navigator.clipboard.writeText(prompt)
    ElMessage.success(t('已复制今日错题复盘 Prompt，可直接粘贴给 AI 深度追问', '復習用プロンプトをコピーしました（AIに貼り付けて質問できます）'))
  } catch {
    ElMessage.error(t('复制失败，请检查浏览器剪贴板权限', 'コピーに失敗しました'))
  }
}

const progress = ref(0)
let frame = 0
onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    progress.value = 1
    return
  }
  const start = performance.now() + 150
  const step = (now: number) => {
    const tVal = Math.min(1, Math.max(0, (now - start) / 900))
    progress.value = 1 - (1 - tVal) ** 3
    if (tVal < 1) frame = requestAnimationFrame(step)
  }
  frame = requestAnimationFrame(step)
})
onUnmounted(() => cancelAnimationFrame(frame))
</script>

<template>
  <section class="tk-card tk-summary" aria-live="polite">
    <div class="tk-score">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="52" class="tk-score-track" />
        <circle cx="60" cy="60" r="52" class="tk-score-bar" :stroke-dasharray="RING" :stroke-dashoffset="RING * (1 - (percent / 100) * progress)" />
      </svg>
      <div><strong>{{ Math.round(solid * progress) }}</strong><span>/ {{ cards.length }}</span></div>
    </div>
    <h2>{{ headline }}</h2>
    <p v-if="missed.length" class="tk-note">
      {{ t(`本次未过的 ${missed.length} 张卡已自动排入「明天到期复习」，后续按 1 → 3 → 7 → 15 → 30 天动态巩固。`, `ミスした ${missed.length} 枚を明日の復習に追加しました（1→3→7→15→30日間隔で定着）。`) }}
    </p>

    <ul v-if="weakCoreTopics.length" class="tk-weak tk-weak-rich">
      <li v-for="(item, index) in weakCoreTopics.slice(0, TOPICS_SHOWN)" :key="item.topic.id" :style="{ '--i': index }">
        <div class="tk-weak-head">
          <strong>{{ topicName(item.topic) }}</strong>
          <span class="tk-weak-count">{{ t(`${item.count} 张未过`, `${item.count} 枚ミス`) }}</span>
        </div>
        <p class="tk-weak-desc"><TakkenBilingualText :content="topicSummary(item.topic)" /></p>
        <template v-if="displayMode !== 'ja'">
          <p v-for="tip in item.takeaways" :key="tip" class="tk-weak-tip">{{ t('口诀', '要点') }}：{{ tip }}</p>
        </template>
      </li>
    </ul>
    <p v-if="weakCoreTopics.length > TOPICS_SHOWN" class="tk-note">
      {{ t(`另外还有 ${weakCoreTopics.length - TOPICS_SHOWN} 个考点需要加强`, `ほか ${weakCoreTopics.length - TOPICS_SHOWN} 論点も要復習`) }}
    </p>

    <div class="tk-summary-actions">
      <button
        v-if="weakCoreTopics.length"
        type="button"
        class="tk-primary"
        @click="emit('transferDrill', weakCoreTopics.map((item) => item.topic.id))"
      >
        {{ t('举一反三：加练这些考点的同类新卡', '類題ドリル：同論点の別肢を追加演習') }}
      </button>
      <button v-if="missed.length" type="button" class="tk-ghost" @click="emit('retry', missed)">
        {{ t(`把这 ${missed.length} 张原卡再刷一遍`, `この ${missed.length} 枚をもう一度`) }}
      </button>
      <button v-if="missed.length" type="button" class="tk-ghost" @click="copyAiPrompt">
        {{ t('复制错题给 AI 深度追问', 'AI復習プロンプトをコピー') }}
      </button>
      <button type="button" :class="missed.length ? 'tk-ghost' : 'tk-primary'" @click="emit('again')">
        {{ t('再来一组', 'もう1セット') }}
      </button>
      <button type="button" class="tk-ghost" @click="emit('home')">
        {{ t('返回', '戻る') }}
      </button>
    </div>
  </section>
</template>
