<script setup lang="ts">
import { computed } from 'vue'
import type { TakkenBilingualText } from '@/types/takken'
import { MISSING_JA, topicText, useTakkenDisplay } from '@/utils/takkenI18n'

const props = defineProps<{ content: TakkenBilingualText }>()
const { displayMode } = useTakkenDisplay()
const text = computed(() => topicText(props.content))
</script>

<template>
  <span class="tk-bilingual">
    <span v-if="displayMode === 'ja'" class="tk-ja-main" lang="ja">{{ text.ja || MISSING_JA }}</span>
    <span v-else-if="displayMode === 'zh'" class="tk-zh-main">{{ text.zh }}</span>
    <template v-else>
      <span v-if="text.ja" class="tk-ja-main" lang="ja">{{ text.ja }}</span>
      <span v-if="text.zh !== text.ja" :class="text.ja ? 'tk-zh' : 'tk-zh-main'">{{ text.zh }}</span>
    </template>
  </span>
</template>
