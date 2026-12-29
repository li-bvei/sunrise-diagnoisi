<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ExamComparisonTable, ExamCoreTopic, ExamVariantItem } from '@/types/exam'
import type { TakkenMistakeNote } from '@/types/takken'
import { REASON_PRESETS_BILINGUAL, useTakkenDisplay } from '@/utils/takkenI18n'

const props = defineProps<{
  itemKey: string
  topic?: ExamCoreTopic
  explainZh: string
  explainJa: string
  takeawayZh: string
  takeawayJa: string
  confusionsZh?: string[]
  confusionsJa?: string[]
  variants?: ExamVariantItem[]
  table?: ExamComparisonTable
  emphasize?: boolean
  note?: TakkenMistakeNote
  nextReview?: string
  transferCount?: number
  transferInjected?: boolean
}>()

const emit = defineEmits<{
  reason: [reason: string]
  injectTransfer: []
}>()

const { displayMode, t, both } = useTakkenDisplay()

const tableCovered = ref(true)
const revealedVariants = ref<Set<number>>(new Set())

watch(() => props.itemKey, () => {
  tableCovered.value = true
  revealedVariants.value = new Set()
})

function toggleVariant(idx: number) {
  const next = new Set(revealedVariants.value)
  if (next.has(idx)) next.delete(idx)
  else next.add(idx)
  revealedVariants.value = next
}

const confusionsList = computed(() => {
  if (displayMode.value === 'ja') return (props.confusionsJa ?? []).map((ja) => ({ ja, zh: '' }))
  if (displayMode.value === 'zh') return (props.confusionsZh ?? []).map((zh) => ({ ja: '', zh }))
  const len = Math.max(props.confusionsJa?.length ?? 0, props.confusionsZh?.length ?? 0)
  return Array.from({ length: len }, (_, i) => ({
    ja: props.confusionsJa?.[i] ?? '',
    zh: props.confusionsZh?.[i] ?? '',
  }))
})

const showExplainJa = computed(() => displayMode.value === 'ja' || displayMode.value === 'bilingual')
const showExplainZh = computed(() => displayMode.value === 'zh' || displayMode.value === 'bilingual')
</script>

<template>
  <section class="tk-capsule" :class="{ emphasized: emphasize }">
    <div v-if="topic" class="tk-capsule-head">
      <div class="tk-capsule-topic">
        <span class="tk-capsule-badge">{{ t('核心考点精讲', '重要論点ポイント') }}</span>
        <strong>{{ both({ zh: topic.name, ja: topic.nameJa }) }}</strong>
      </div>
      <span v-if="nextReview" class="tk-capsule-due">
        {{ t(`下次复习：${nextReview}`, `次回予定：${nextReview}`) }}
      </span>
    </div>

    <div class="tk-capsule-answer">
      <span class="tk-capsule-label">{{ t('核心法则', 'コア原則') }}</span>
      <p v-if="showExplainJa" class="tk-capsule-text-ja" lang="ja">{{ takeawayJa }}</p>
      <p v-if="showExplainZh" class="tk-capsule-text-zh">{{ takeawayZh }}</p>
    </div>

    <div class="exam-explain-block">
      <span class="tk-capsule-label">{{ t('逐项解析', '詳細解説') }}</span>
      <p v-if="showExplainJa" class="exam-explain-ja" lang="ja">{{ explainJa }}</p>
      <p v-if="showExplainZh" class="exam-explain-zh">{{ explainZh }}</p>
    </div>

    <div v-if="confusionsList.length" class="tk-capsule-confusions">
      <span class="tk-capsule-label">{{ t('高频易错陷阱', 'ひっかけ注意') }}</span>
      <ul>
        <li v-for="(item, idx) in confusionsList" :key="idx">
          <span v-if="item.ja" lang="ja">{{ item.ja }}</span>
          <span v-if="item.ja && item.zh" class="exam-sep"> — </span>
          <span v-if="item.zh">{{ item.zh }}</span>
        </li>
      </ul>
    </div>

    <div v-if="table" class="tk-capsule-table-wrap">
      <div class="tk-capsule-table-head">
        <strong>{{ both({ zh: table.title, ja: table.titleJa }) }}</strong>
        <button type="button" class="tk-mini-btn" @click="tableCovered = !tableCovered">
          {{ tableCovered ? t('显示结论列', '結論を表示') : t('遮挡自测', '隠してテスト') }}
        </button>
      </div>
      <div class="tk-table-scroll">
        <table class="tk-compare-table">
          <thead>
            <tr>
              <th v-for="(col, colIdx) in table.headers" :key="colIdx">{{ both(col) }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, rowIdx) in table.rows" :key="rowIdx">
              <td
                v-for="(cell, colIdx) in row"
                :key="colIdx"
                :class="{ covered: tableCovered && colIdx === row.length - 1 }"
                @click="tableCovered = false"
              >
                {{ both(cell) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="table.refNote" class="tk-table-ref">{{ both(table.refNote) }}</p>
    </div>

    <div v-if="variants?.length" class="tk-capsule-variants">
      <span class="tk-capsule-label">{{ t('举一反三 · 变式快问（点击看答案）', '類題チェック（タップで解答表示）') }}</span>
      <div class="tk-variant-list">
        <button
          v-for="(variant, idx) in variants"
          :key="idx"
          type="button"
          class="tk-variant-item"
          :class="{ open: revealedVariants.has(idx) }"
          @click="toggleVariant(idx)"
        >
          <span class="tk-variant-q">
            <template v-if="showExplainJa"><span lang="ja">{{ variant.qJa }}</span></template>
            <template v-if="showExplainJa && showExplainZh"><br></template>
            <template v-if="showExplainZh">{{ variant.qZh }}</template>
          </span>
          <span v-if="revealedVariants.has(idx)" class="tk-variant-a">
            <template v-if="showExplainJa"><span lang="ja">{{ variant.aJa }}</span></template>
            <template v-if="showExplainJa && showExplainZh"><br></template>
            <template v-if="showExplainZh">{{ variant.aZh }}</template>
          </span>
        </button>
      </div>
    </div>

    <div v-if="emphasize" class="tk-capsule-reasons">
      <span class="tk-capsule-label">{{ t('标记错因（下次针对提醒）', 'ミス要因を記録') }}</span>
      <div class="tk-reason-pills">
        <button
          v-for="preset in REASON_PRESETS_BILINGUAL"
          :key="preset.zh"
          type="button"
          class="tk-reason-pill"
          :class="{ active: note?.reason === preset.zh }"
          @click="emit('reason', note?.reason === preset.zh ? '' : preset.zh)"
        >
          {{ t(preset.zh, preset.ja) }}
        </button>
      </div>
    </div>

    <div v-if="(transferCount ?? 0) > 0" class="tk-capsule-transfer">
      <button
        type="button"
        class="tk-transfer-btn"
        :disabled="transferInjected"
        @click="emit('injectTransfer')"
      >
        {{
          transferInjected
            ? t('已加入同考点举一反三题，点「下一题」立刻练', '同論点の類題を追加済。「次へ」で演習できます')
            : t(`当场举一反三：插队加练 ${transferCount} 道同考点题`, `類題特訓：同論点の別問題を ${transferCount} 問追加`)
        }}
      </button>
    </div>
  </section>
</template>
