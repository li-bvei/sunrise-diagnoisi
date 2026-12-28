<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ArrowRight, Check, Close } from '@element-plus/icons-vue'
import TakkenExplainList from '@/components/takken/TakkenExplainList.vue'
import TakkenKnowledgeCapsule from '@/components/takken/TakkenKnowledgeCapsule.vue'
import { cardNeedsStem, type TakkenCard } from '@/utils/takkenCards'
import type { TakkenCardResult, TakkenMistakeNote, TakkenQuestion } from '@/types/takken'
import { resolveCoreTopic } from '@/utils/takkenKnowledge'
import { useTakkenDisplay } from '@/utils/takkenI18n'

const props = defineProps<{
  card: TakkenCard
  question?: TakkenQuestion
  choice: boolean | null
  result?: TakkenCardResult
  isLast: boolean
  isTransferCard?: boolean
  note?: TakkenMistakeNote
  nextReview?: string
  transferCardCount?: number
  transferInjected?: boolean
}>()

const emit = defineEmits<{
  answer: [choice: boolean]
  guess: []
  next: []
  reason: [value: string]
  injectTransfer: []
}>()

const { displayMode, both, t, topicName } = useTakkenDisplay()

const labels = computed(() => (props.card.kind === 'violation'
  ? [both({ zh: '不违反', ja: '違反しない' }), both({ zh: '违反', ja: '違反する' })]
  : [both({ zh: '正确', ja: '正しい' }), both({ zh: '错误', ja: '誤り' })]))
const answerLabel = computed(() => labels.value[props.card.answer ? 0 : 1])
const coreTopic = computed(() => resolveCoreTopic(`${props.card.category}・${props.card.topic}`, props.card.title, props.card.stem))

const showCapsuleOnCorrect = ref(false)
watch(() => props.card.id, () => { showCapsuleOnCorrect.value = false })

const capsuleVisible = computed(() => {
  if (!props.result || !props.question) return false
  return props.result === 'wrong' || props.result === 'guess' || showCapsuleOnCorrect.value
})

function choiceState(value: boolean): string {
  if (!props.result) return ''
  if (value === props.card.answer) return 'good'
  return value === props.choice ? 'bad' : 'fade'
}
</script>

<template>
  <article class="tk-card" :class="{ 'is-right': result && result !== 'wrong', 'is-wrong': result === 'wrong' }">
    <header class="tk-card-head">
      <span class="tk-chip">{{ topicName(coreTopic) }}</span>
      <span v-if="isTransferCard" class="tk-transfer-pill">{{ t('举一反三', '類題チェック') }}</span>
      <span class="tk-source">{{ card.title }}</span>
      <span v-if="card.timesReported >= 2" class="tk-hot">{{ t('反复出错', '要注意ミス') }}</span>
    </header>

    <details class="tk-stem" :open="cardNeedsStem(card)">
      <summary>{{ t('原题题干', '問題文（前提）') }}</summary>
      <p lang="ja">{{ card.stem }}</p>
    </details>

    <p class="tk-statement" lang="ja">{{ card.statement }}</p>

    <div class="tk-choices">
      <button type="button" class="tk-choice" :class="choiceState(true)" :aria-disabled="!!result" @click="emit('answer', true)">
        <span class="tk-ring-mark" aria-hidden="true"></span><span>{{ labels[0] }}</span>
      </button>
      <button type="button" class="tk-choice" :class="choiceState(false)" :aria-disabled="!!result" @click="emit('answer', false)">
        <el-icon aria-hidden="true"><Close /></el-icon><span>{{ labels[1] }}</span>
      </button>
    </div>

    <div class="tk-fold" :class="{ open: !!result }">
      <div>
        <div v-if="result" class="tk-explain" aria-live="polite">
          <p class="tk-verdict">
            <el-icon aria-hidden="true"><Close v-if="result === 'wrong'" /><Check v-else /></el-icon>
            {{
              result === 'wrong'
                ? t('答错了 · 已自动展开考点精讲', '不正解 · 要点解説を表示中')
                : result === 'guess'
                  ? t('标记为蒙对 · 明天强化复习', '勘で正解扱い · 明日再出題')
                  : t('答对了', '正解')
            }}
            <span>{{ t('正确判断', '正解') }}：<b>{{ answerLabel }}</b></span>
          </p>
          <p v-if="card.wholeExplain" class="tk-note">
            {{ t(`下面是整题解析，这张卡是原题的第 ${card.position} 个选项。`, `以下は問題全体の解説です（選択肢 ${card.position}）。`) }}
          </p>

          <TakkenExplainList :parts="card.explain" :reset-key="card.id" />

          <details v-if="card.takeaway && displayMode !== 'ja'" class="tk-takeaway" :open="result !== 'ok'">
            <summary>{{ t('本题记忆口诀', 'ひと言ポイント') }}</summary>
            <p>{{ card.takeaway }}</p>
          </details>

          <TakkenKnowledgeCapsule
            v-if="capsuleVisible && question"
            :question="question"
            :emphasize="result === 'wrong' || result === 'guess'"
            :note="note"
            :next-review="nextReview"
            :transfer-card-count="transferCardCount"
            :transfer-injected="transferInjected"
            @reason="emit('reason', $event)"
            @inject-transfer="emit('injectTransfer')"
          />

          <div class="tk-actions">
            <button v-if="result === 'ok'" type="button" class="tk-ghost" @click="emit('guess')">
              {{ t('其实是蒙的', '実は勘で選んだ') }}
            </button>
            <button
              v-if="result === 'ok' && question && !showCapsuleOnCorrect"
              type="button"
              class="tk-ghost"
              @click="showCapsuleOnCorrect = true"
            >
              {{ t('展开精讲与举一反三', '要点解説・類題を見る') }}
            </button>
            <span v-else-if="result === 'guess'" class="tk-note">{{ t('已按未掌握记录，明天再练', '未定着として明日復習に追加') }}</span>
            <button type="button" class="tk-primary" @click="emit('next')">
              {{ isLast ? t('查看复盘单', '結果を見る') : t('下一张', '次へ') }}<el-icon aria-hidden="true"><ArrowRight /></el-icon>
            </button>
          </div>
        </div>
      </div>
    </div>
  </article>
</template>
