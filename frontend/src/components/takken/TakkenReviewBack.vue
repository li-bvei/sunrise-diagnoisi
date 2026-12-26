<script setup lang="ts">
import TakkenReviewTable from '@/components/takken/TakkenReviewTable.vue'
import type { TakkenMistakeNote, TakkenReviewCard, TakkenReviewTable as ReviewTable } from '@/types/takken'

defineProps<{
  card: TakkenReviewCard
  table?: ReviewTable
  choice: number
  correct: boolean
  note?: TakkenMistakeNote
  nextReview: string
}>()

const emit = defineEmits<{ reason: [value: string] }>()
</script>

<template>
  <div class="takken-review">
    <section>
      <h3>正解与一句话规则</h3>
      <p>{{ card.answer }}</p>
      <p v-for="(item, index) in card.notes ?? []" :key="index" class="takken-review-note">
        <b>{{ item.kind }}</b>{{ item.text }}
      </p>
    </section>
    <section>
      <h3>我的答案和错因</h3>
      <p>
        本次选肢{{ choice }}（{{ correct ? '答对' : '答错' }}）<template v-if="correct && note?.wrongChoice">；上次答错时选肢{{ note.wrongChoice }}</template>
      </p>
      <textarea
        class="takken-reason"
        rows="2"
        aria-label="错因"
        placeholder="错因：待填写（漏看了哪个要件或关键词？）"
        :value="note?.reason ?? ''"
        @input="emit('reason', ($event.target as HTMLTextAreaElement).value)"
      ></textarea>
    </section>
    <section v-if="card.variants">
      <h3>变形题答案及理由</h3>
      <ol>
        <li v-for="(variant, index) in card.variants" :key="index">
          <span class="takken-review-q">{{ variant.q }}</span>
          {{ variant.a }}
        </li>
      </ol>
    </section>
    <section v-if="table">
      <h3>{{ table.title }}</h3>
      <TakkenReviewTable :table="table" :covered="false" />
      <p class="takken-review-hint">依据：{{ table.law }}</p>
    </section>
    <section v-if="card.confusions">
      <h3>易混考点</h3>
      <ul>
        <li v-for="(item, index) in card.confusions" :key="index">{{ item }}</li>
      </ul>
    </section>
    <p class="takken-review-meta">
      <span>重要度：<b>{{ card.importance }}</b></span>
      <span>下次复习日：<b>{{ nextReview }}</b></span>
    </p>
  </div>
</template>
