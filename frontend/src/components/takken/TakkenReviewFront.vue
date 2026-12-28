<script setup lang="ts">
import TakkenReviewTable from '@/components/takken/TakkenReviewTable.vue'
import type { TakkenReviewCard, TakkenReviewTable as ReviewTable } from '@/types/takken'
import { useTakkenDisplay } from '@/utils/takkenI18n'

defineProps<{ card: TakkenReviewCard; table?: ReviewTable }>()
const { t } = useTakkenDisplay()
</script>

<template>
  <div class="takken-review">
    <section v-if="card.variants">
      <h3>{{ t('变形题', '類題アレンジ') }}</h3>
      <ol>
        <li v-for="(variant, index) in card.variants" :key="index">{{ variant.q }}</li>
      </ol>
    </section>
    <section v-if="table">
      <h3>{{ t('自测：', 'セルフチェック：') }}{{ table.title }}</h3>
      <p class="takken-review-hint">{{ t('逐行说出“？”里的内容，翻面后核对。', '「？」の部分を頭の中で答えてから裏面で確認しましょう。') }}</p>
      <TakkenReviewTable :table="table" covered />
    </section>
    <section v-if="card.recall">
      <h3>{{ t('复述提示', '想起ヒント') }}</h3>
      <p>{{ card.recall }}</p>
    </section>
  </div>
</template>
