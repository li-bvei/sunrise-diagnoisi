<script setup lang="ts">
import { computed } from 'vue'
import type { ManagedExamId } from '@/types/exam'
import { useTakkenDisplay, type TakkenDisplayMode } from '@/utils/takkenI18n'

const props = defineProps<{
  examId: ManagedExamId
}>()

const { displayMode, setDisplayMode, t } = useTakkenDisplay()

const MODES = computed<{ value: TakkenDisplayMode; label: string }[]>(() => [
  { value: 'ja', label: '日本語' },
  { value: 'bilingual', label: t('中日双语', '日中併記') },
  { value: 'zh', label: '中文' },
])

const basePath = computed(() => `/exam/${props.examId}`)
</script>

<template>
  <div class="exam-top-switcher-wrap">
    <div class="exam-switcher-pills" role="navigation" :aria-label="t('切换考试科目', '資格試験切替')">
      <RouterLink to="/" class="exam-pill">{{ t('考证大厅', '試験ホーム') }}</RouterLink>
      <RouterLink to="/tools/takken" class="exam-pill">{{ t('宅建士', '宅建士') }}</RouterLink>
      <RouterLink to="/exam/fe" class="exam-pill" :class="{ active: examId === 'fe' }">{{ t('基本情报 FE', '基本情報 FE') }}</RouterLink>
      <RouterLink to="/exam/boki" class="exam-pill" :class="{ active: examId === 'boki' }">{{ t('日商簿记', '日商簿記') }}</RouterLink>
    </div>
  </div>
  <div class="takken-subnav-wrap">
    <nav class="takken-subnav" :aria-label="t('考试学习导航', '学習ナビ')">
      <RouterLink :to="basePath" class="takken-subnav-link" exact-active-class="router-link-active">{{ t('今日学习', '今日の学習') }}</RouterLink>
      <RouterLink v-if="examId === 'boki'" to="/exam/boki/journal" class="takken-subnav-link">{{ t('分录特训', '仕訳特訓') }}</RouterLink>
      <RouterLink :to="`${basePath}/map`" class="takken-subnav-link">{{ t('考点地图', '論点マップ') }}</RouterLink>
      <RouterLink :to="`${basePath}/mock`" class="takken-subnav-link">{{ t('模拟考', '模擬試験') }}</RouterLink>
      <RouterLink :to="`${basePath}/notes`" class="takken-subnav-link">{{ t('知识梳理', '論点まとめ') }}</RouterLink>
    </nav>

    <div class="tk-lang-switch" role="group" :aria-label="t('刷题语言模式', '表示言語モード')">
      <button
        v-for="item in MODES"
        :key="item.value"
        type="button"
        :class="{ active: displayMode === item.value }"
        :aria-pressed="displayMode === item.value"
        @click="setDisplayMode(item.value)"
      >
        {{ item.label }}
      </button>
    </div>
  </div>
</template>
