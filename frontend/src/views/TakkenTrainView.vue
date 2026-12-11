<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref } from 'vue'
import TakkenSubnav from '@/components/takken/TakkenSubnav.vue'
import TakkenJudgeCard from '@/components/takken/TakkenJudgeCard.vue'
import TakkenSessionSummary from '@/components/takken/TakkenSessionSummary.vue'
import { TAKKEN_QUESTIONS } from '@/utils/takkenQuestionModel'
import { buildTakkenCards, type TakkenCard } from '@/utils/takkenCards'
import { buildTakkenSession, takkenDailyProgress } from '@/utils/takkenSession'
import { applyTakkenAnswer, isMastered, loadTakkenAttempts, loadTakkenCardRecords, saveTakkenCardRecords } from '@/utils/takkenStorage'
import { TAKKEN_CATEGORY_ORDER } from '@/utils/takkenCategories'
import type { TakkenAttemptMap, TakkenAttemptRecord, TakkenCardResult } from '@/types/takken'

const cards = buildTakkenCards(TAKKEN_QUESTIONS)
const records = reactive<TakkenAttemptMap>(loadTakkenCardRecords())
const questionRecords = loadTakkenAttempts()

const SIZES = [10, 30, 50]
const size = ref(30)
// Rebuilt when the size changes or a session has added records.
const plan = computed(() => buildTakkenSession(cards, records, questionRecords, size.value))
const planSize = computed(() => plan.value.cards.length)
const mix = computed(() => [
  { key: 'review', label: '到期复习', count: plan.value.review },
  { key: 'weak', label: '弱项突破', count: plan.value.weak },
  { key: 'fresh', label: '新卡', count: plan.value.fresh },
])

const daily = computed(() => takkenDailyProgress(records))
const masteredCount = computed(() => cards.filter((card) => isMastered(records[card.id])).length)
const mastery = computed(() => TAKKEN_CATEGORY_ORDER.map((category) => {
  const own = cards.filter((card) => card.category === category)
  const mastered = own.filter((card) => isMastered(records[card.id])).length
  return { category, total: own.length, mastered, ratio: own.length ? mastered / own.length : 0 }
}).filter((entry) => entry.total > 0))

type Stage = 'home' | 'run' | 'summary'
const stage = ref<Stage>('home')
const queue = ref<TakkenCard[]>([])
const index = ref(0)
const round = ref(0)
const choice = ref<boolean | null>(null)
const results = ref<(TakkenCardResult | undefined)[]>([])
/** Re-drilling just-missed cards doesn't count: getting one right a minute later isn't mastery. */
const practiceOnly = ref(false)
let recordBeforeAnswer: TakkenAttemptRecord | undefined

const current = computed(() => queue.value[index.value])
const result = computed(() => results.value[index.value])

const topRef = ref<HTMLElement | null>(null)
function scrollToTop() {
  void nextTick(() => {
    const top = topRef.value?.getBoundingClientRect().top ?? 0
    if (top < 0) topRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
}

function run(list: TakkenCard[], practice = false) {
  if (!list.length) return
  queue.value = list
  results.value = new Array(list.length).fill(undefined)
  index.value = 0
  choice.value = null
  practiceOnly.value = practice
  round.value += 1
  stage.value = 'run'
  scrollToTop()
}

function answer(value: boolean) {
  const card = current.value
  if (!card || result.value) return
  const correct = value === card.answer
  choice.value = value
  results.value[index.value] = correct ? 'ok' : 'wrong'
  if (practiceOnly.value) return
  recordBeforeAnswer = records[card.id]
  records[card.id] = applyTakkenAnswer(recordBeforeAnswer, correct)
  saveTakkenCardRecords(records)
}

/** A lucky guess is scheduled exactly like a wrong answer. */
function markGuess() {
  const card = current.value
  if (!card || result.value !== 'ok') return
  results.value[index.value] = 'guess'
  if (practiceOnly.value) return
  records[card.id] = applyTakkenAnswer(recordBeforeAnswer, false)
  saveTakkenCardRecords(records)
}

function next() {
  if (!result.value) return
  if (index.value + 1 >= queue.value.length) {
    stage.value = 'summary'
  } else {
    index.value += 1
    choice.value = null
  }
  scrollToTop()
}

function startToday() {
  run(plan.value.cards)
}

function onKeydown(event: KeyboardEvent) {
  if (stage.value !== 'run' || event.metaKey || event.ctrlKey || event.altKey) return
  const onControl = event.target instanceof HTMLElement && !!event.target.closest('button, summary, a, input')
  if (event.key === 'ArrowLeft' || event.key === '1') answer(true)
  else if (event.key === 'ArrowRight' || event.key === '2') answer(false)
  else if (event.key === 'g') markGuess()
  else if ((event.key === 'Enter' || event.key === ' ') && !onControl && result.value) {
    event.preventDefault()
    next()
  }
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="page-surface tk-page">
    <section class="section">
      <div ref="topRef" class="container takken-shell tk-shell">
        <Transition name="tk-stage" mode="out-in">
          <div v-if="stage === 'home'" key="home">
            <TakkenSubnav />

            <div v-if="!cards.length" class="takken-empty">
              <h3>还没有可训练的卡片</h3>
              <p>题库没有加载成功，请刷新页面重试。</p>
            </div>

            <template v-else>
              <section class="tk-card tk-today">
                <span class="eyebrow">宅建 · 今日训练</span>
                <h1>{{ planSize }} 张判断卡，约 {{ Math.max(1, Math.round(planSize / 2)) }} 分钟</h1>

                <div class="tk-mix" aria-hidden="true">
                  <i v-for="part in mix" :key="part.key" :class="part.key" :style="{ flexGrow: part.count }"></i>
                </div>
                <ul class="tk-mix-legend">
                  <li v-for="part in mix" :key="part.key" :class="part.key"><span></span>{{ part.label }} {{ part.count }}</li>
                </ul>

                <div class="tk-start-row">
                  <div class="tk-sizes" role="group" aria-label="本次张数" :style="{ '--active': SIZES.indexOf(size) }">
                    <span class="tk-sizes-thumb" aria-hidden="true"></span>
                    <button v-for="option in SIZES" :key="option" type="button" :class="{ active: size === option }" :aria-pressed="size === option" @click="size = option">{{ option }} 张</button>
                  </div>
                  <button type="button" class="tk-primary tk-start" @click="startToday">开始训练</button>
                </div>
              </section>

              <div class="tk-metrics">
                <div><strong>{{ daily.answeredToday }}</strong><span>今天已练</span></div>
                <div><strong>{{ daily.streakDays }}</strong><span>连续天数</span></div>
                <div><strong>{{ masteredCount }}<small> / {{ cards.length }}</small></strong><span>已掌握卡片</span></div>
              </div>

              <section class="tk-card tk-mastery">
                <h2>各科目掌握度</h2>
                <div v-for="(entry, order) in mastery" :key="entry.category" class="tk-mastery-row">
                  <span>{{ entry.category }}</span>
                  <div class="tk-meter"><i :style="{ '--ratio': entry.ratio, '--i': order }"></i></div>
                  <span class="tk-mastery-count">{{ entry.mastered }} / {{ entry.total }}</span>
                </div>
                <p class="tk-note">连续答对 2 次算掌握。个数题、组合题不能拆成卡片，在「整题练习」里做。</p>
              </section>
            </template>
          </div>

          <div v-else-if="stage === 'run' && current" :key="`run-${round}`">
            <div class="tk-run-head">
              <button type="button" class="tk-ghost" @click="stage = 'home'">退出</button>
              <span role="status">{{ index + 1 }} / {{ queue.length }}<template v-if="practiceOnly"> · 重练</template></span>
            </div>
            <div class="tk-progress" aria-hidden="true">
              <span v-for="(card, order) in queue" :key="card.id" :class="[results[order], { current: order === index }]"></span>
            </div>
            <Transition name="tk-swap" mode="out-in">
              <TakkenJudgeCard
                :key="current.id"
                :card="current"
                :choice="choice"
                :result="result"
                :is-last="index + 1 === queue.length"
                @answer="answer"
                @guess="markGuess"
                @next="next"
              />
            </Transition>
            <p class="tk-keys">键盘：← 正しい · → 誤り · 回车下一张</p>
          </div>

          <div v-else key="summary">
            <TakkenSessionSummary :cards="queue" :results="results" @retry="run($event, true)" @again="startToday" @home="stage = 'home'" />
          </div>
        </Transition>
      </div>
    </section>
  </div>
</template>
