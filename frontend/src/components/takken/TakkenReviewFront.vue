<script setup lang="ts">
import TakkenReviewTable from '@/components/takken/TakkenReviewTable.vue'
import type { TakkenReviewCard, TakkenReviewTable as ReviewTable } from '@/types/takken'

defineProps<{ card: TakkenReviewCard; table?: ReviewTable }>()
</script>

<template>
  <div class="takken-review">
    <section v-if="card.variants">
      <h3>变形题</h3>
      <ol>
        <li v-for="(variant, index) in card.variants" :key="index">{{ variant.q }}</li>
      </ol>
    </section>
    <section v-if="table">
      <h3>自测：{{ table.title }}</h3>
      <p class="takken-review-hint">逐行说出“？”里的内容，翻面后核对。</p>
      <TakkenReviewTable :table="table" covered />
    </section>
    <section v-if="card.recall">
      <h3>复述提示</h3>
      <p>{{ card.recall }}</p>
    </section>
  </div>
</template>
