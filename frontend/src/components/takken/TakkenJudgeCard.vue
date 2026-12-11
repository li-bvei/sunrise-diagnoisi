<script setup lang="ts">
import { computed } from 'vue'
import { ArrowRight, Check, Close } from '@element-plus/icons-vue'
import { cardNeedsStem, type TakkenCard } from '@/utils/takkenCards'
import type { TakkenCardResult } from '@/types/takken'

const props = defineProps<{
  card: TakkenCard
  choice: boolean | null
  result?: TakkenCardResult
  isLast: boolean
}>()

const emit = defineEmits<{ answer: [choice: boolean]; guess: []; next: [] }>()

const labels = computed(() => (props.card.kind === 'violation' ? ['違反しない', '違反する'] : ['正しい', '誤り']))
const answerLabel = computed(() => labels.value[props.card.answer ? 0 : 1])

function choiceState(value: boolean): string {
  if (!props.result) return ''
  if (value === props.card.answer) return 'good'
  return value === props.choice ? 'bad' : 'fade'
}
</script>

<template>
  <article class="tk-card" :class="{ 'is-right': result && result !== 'wrong', 'is-wrong': result === 'wrong' }">
    <header class="tk-card-head">
      <span class="tk-chip">{{ card.topic }}</span>
      <span class="tk-source">{{ card.title }}</span>
      <span v-if="card.timesReported >= 2" class="tk-hot">反复出错</span>
    </header>

    <details class="tk-stem" :open="cardNeedsStem(card)">
      <summary>原题题干</summary>
      <p lang="ja">{{ card.stem }}</p>
    </details>

    <p class="tk-statement" lang="ja">{{ card.statement }}</p>

    <div class="tk-choices">
      <button type="button" class="tk-choice" :class="choiceState(true)" :aria-disabled="!!result" @click="emit('answer', true)">
        <span class="tk-ring-mark" aria-hidden="true"></span><span lang="ja">{{ labels[0] }}</span>
      </button>
      <button type="button" class="tk-choice" :class="choiceState(false)" :aria-disabled="!!result" @click="emit('answer', false)">
        <el-icon aria-hidden="true"><Close /></el-icon><span lang="ja">{{ labels[1] }}</span>
      </button>
    </div>

    <div class="tk-fold" :class="{ open: !!result }">
      <div>
        <div v-if="result" class="tk-explain" aria-live="polite">
          <p class="tk-verdict">
            <el-icon aria-hidden="true"><Close v-if="result === 'wrong'" /><Check v-else /></el-icon>
            {{ result === 'wrong' ? '记住这个点' : '答对了' }}
            <span>正确判断：<b lang="ja">{{ answerLabel }}</b></span>
          </p>
          <p v-if="card.wholeExplain" class="tk-note">下面是整题解析，这张卡是原题的第 {{ card.position }} 个选项。</p>
          <div v-for="(part, index) in card.explain" :key="index" class="tk-part">
            <p>{{ part.zh }}</p>
            <p v-if="part.ja" class="tk-ja" lang="ja">{{ part.ja }}</p>
          </div>
          <details v-if="card.takeaway" class="tk-takeaway">
            <summary>本题记忆要点</summary>
            <p>{{ card.takeaway }}</p>
          </details>
          <div class="tk-actions">
            <button v-if="result === 'ok'" type="button" class="tk-ghost" @click="emit('guess')">其实是蒙的</button>
            <span v-else-if="result === 'guess'" class="tk-note">按没掌握记录，明天再练</span>
            <button type="button" class="tk-primary" @click="emit('next')">
              {{ isLast ? '看结果' : '下一张' }}<el-icon aria-hidden="true"><ArrowRight /></el-icon>
            </button>
          </div>
        </div>
      </div>
    </div>
  </article>
</template>
