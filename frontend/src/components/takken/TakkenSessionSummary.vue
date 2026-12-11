<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import type { TakkenCard } from '@/utils/takkenCards'
import type { TakkenCardResult } from '@/types/takken'

const props = defineProps<{
  cards: TakkenCard[]
  results: (TakkenCardResult | undefined)[]
}>()

const emit = defineEmits<{ retry: [cards: TakkenCard[]]; again: []; home: [] }>()

const RING = 2 * Math.PI * 52
const TOPICS_SHOWN = 5

const solid = computed(() => props.results.filter((result) => result === 'ok').length)
const missed = computed(() => props.cards.filter((_, index) => props.results[index] !== 'ok'))
const percent = computed(() => (props.cards.length ? Math.round((solid.value / props.cards.length) * 100) : 0))

const weakTopics = computed(() => {
  const counts = new Map<string, number>()
  for (const card of missed.value) counts.set(card.topic, (counts.get(card.topic) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])
})

const headline = computed(() => {
  if (percent.value === 100) return '这一组全部拿下'
  if (percent.value >= 80) return '很稳，补上这几个点'
  if (percent.value >= 60) return '过半了，弱项很清楚'
  return '这些正是最该练的地方'
})

// The ring and the number fill together after the card has arrived.
const progress = ref(0)
let frame = 0
onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    progress.value = 1
    return
  }
  const start = performance.now() + 150
  const step = (now: number) => {
    const t = Math.min(1, Math.max(0, (now - start) / 900))
    progress.value = 1 - (1 - t) ** 3
    if (t < 1) frame = requestAnimationFrame(step)
  }
  frame = requestAnimationFrame(step)
})
onUnmounted(() => cancelAnimationFrame(frame))
</script>

<template>
  <section class="tk-card tk-summary" aria-live="polite">
    <div class="tk-score">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="52" class="tk-score-track" />
        <circle cx="60" cy="60" r="52" class="tk-score-bar" :stroke-dasharray="RING" :stroke-dashoffset="RING * (1 - (percent / 100) * progress)" />
      </svg>
      <div><strong>{{ Math.round(solid * progress) }}</strong><span>/ {{ cards.length }}</span></div>
    </div>
    <h2>{{ headline }}</h2>

    <ul v-if="weakTopics.length" class="tk-weak">
      <li v-for="([topic, count], index) in weakTopics.slice(0, TOPICS_SHOWN)" :key="topic" :style="{ '--i': index }">
        <span>{{ topic }}</span><span>{{ count }} 张没过</span>
      </li>
    </ul>
    <p v-if="weakTopics.length > TOPICS_SHOWN" class="tk-note">另外还有 {{ weakTopics.length - TOPICS_SHOWN }} 个考点没过</p>

    <div class="tk-summary-actions">
      <button v-if="missed.length" type="button" class="tk-primary" @click="emit('retry', missed)">把这 {{ missed.length }} 张再练一遍</button>
      <button type="button" :class="missed.length ? 'tk-ghost' : 'tk-primary'" @click="emit('again')">再来一组</button>
      <button type="button" class="tk-ghost" @click="emit('home')">返回</button>
    </div>
  </section>
</template>
