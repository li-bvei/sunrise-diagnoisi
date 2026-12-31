<script setup lang="ts">
import { computed } from 'vue'
import { useTakkenDisplay, type TakkenDisplayMode } from '@/utils/takkenI18n'

const { displayMode, setDisplayMode, t } = useTakkenDisplay()

const MODES = computed<{ value: TakkenDisplayMode; label: string }[]>(() => [
  { value: 'ja', label: '日本語' },
  { value: 'bilingual', label: t('中日双语', '日中併記') },
  { value: 'zh', label: '中文' },
])
</script>

<template>
  <div class="exam-top-switcher-wrap">
    <div class="exam-switcher-pills" role="navigation" :aria-label="t('切换考试科目', '資格試験切替')">
      <RouterLink to="/" class="exam-pill">{{ t('考证大厅', '試験ホーム') }}</RouterLink>
      <RouterLink to="/tools/takken" class="exam-pill active">{{ t('宅建士', '宅建士') }}</RouterLink>
      <RouterLink to="/exam/fe" class="exam-pill">{{ t('基本情报 FE', '基本情報 FE') }}</RouterLink>
      <RouterLink to="/exam/boki" class="exam-pill">{{ t('日商簿记', '日商簿記') }}</RouterLink>
    </div>
  </div>
  <div class="takken-subnav-wrap">
    <nav class="takken-subnav" :aria-label="t('宅建学习导航', '宅建学習ナビ')">
      <RouterLink to="/tools/takken" class="takken-subnav-link">{{ t('今日学习', '今日の学習') }}</RouterLink>
      <RouterLink to="/tools/takken-map" class="takken-subnav-link">{{ t('考点地图', '論点マップ') }}</RouterLink>
      <RouterLink to="/tools/takken-mock" class="takken-subnav-link">{{ t('45题模拟考', '45問模試') }}</RouterLink>
      <RouterLink to="/tools/takken-quiz" class="takken-subnav-link">{{ t('整题库', '過去問演習') }}</RouterLink>
      <RouterLink to="/tools/takken-notes" class="takken-subnav-link">{{ t('知识梳理', '論点まとめ') }}</RouterLink>
      <RouterLink to="/tools/takken-analysis" class="takken-subnav-link">{{ t('薄弱分析', '弱点分析') }}</RouterLink>
      <RouterLink to="/tools/takken-desk" class="takken-subnav-link takken-subnav-game">{{ t('签约检问所', '契約検問所') }}</RouterLink>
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
