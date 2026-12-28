<script setup lang="ts">
import { ref, watch } from 'vue'
import type { TakkenExplainPart } from '@/utils/takkenQuestionModel'
import { MISSING_JA, useTakkenDisplay } from '@/utils/takkenI18n'

const props = defineProps<{
  parts: TakkenExplainPart[]
  resetKey?: string
}>()

const { displayMode, t } = useTakkenDisplay()
const peekOther = ref(false)

watch(() => props.resetKey, () => {
  peekOther.value = false
})
</script>

<template>
  <div class="tk-explain-list" :class="`mode-${displayMode}`">
    <div v-if="displayMode === 'ja' || displayMode === 'zh'" class="tk-explain-peek-row">
      <button type="button" class="tk-mini-btn" @click="peekOther = !peekOther">
        {{ peekOther ? t('隐藏日文解析', '中国語訳を隠す') : t('查看日文解析', '中国語訳を見る') }}
      </button>
    </div>

    <div v-for="(part, index) in parts" :key="index" class="tk-part">
      <!-- Japanese only; Chinese only when explicitly asked for -->
      <template v-if="displayMode === 'ja'">
        <p class="tk-part-primary" lang="ja">{{ part.ja || MISSING_JA }}</p>
        <p v-if="peekOther && part.zh" class="tk-part-secondary">{{ part.zh }}</p>
      </template>

      <!-- Bilingual mode: clearly separated 日 / 中 lines -->
      <template v-else-if="displayMode === 'bilingual'">
        <p v-if="part.ja" class="tk-part-line" lang="ja">
          <span class="tk-lang-tag ja">日</span>
          <span>{{ part.ja }}</span>
        </p>
        <p v-if="part.zh" class="tk-part-line">
          <span class="tk-lang-tag zh">中</span>
          <span>{{ part.zh }}</span>
        </p>
      </template>

      <!-- Pure Chinese mode: clean Chinese primary; Japanese only when explicitly peeked -->
      <template v-else>
        <p class="tk-part-primary">{{ part.zh }}</p>
        <p v-if="peekOther && part.ja" class="tk-part-secondary" lang="ja">{{ part.ja }}</p>
      </template>
    </div>
  </div>
</template>
