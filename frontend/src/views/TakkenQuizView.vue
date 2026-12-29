<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { CircleCheck, CircleClose, List, Star, StarFilled } from '@element-plus/icons-vue'
import TakkenSubnav from '@/components/takken/TakkenSubnav.vue'
import TakkenTagFilter from '@/components/takken/TakkenTagFilter.vue'
import TakkenQuestionPicker from '@/components/takken/TakkenQuestionPicker.vue'
import TakkenReviewFront from '@/components/takken/TakkenReviewFront.vue'
import TakkenExplainList from '@/components/takken/TakkenExplainList.vue'
import TakkenKnowledgeCapsule from '@/components/takken/TakkenKnowledgeCapsule.vue'
import ExamGameHud from '@/components/exam/ExamGameHud.vue'
import { useExamGame } from '@/utils/examGame'
import { TAKKEN_QUESTIONS, acceptedOptionIds, isAcceptedAnswer, splitTakkenExplain } from '@/utils/takkenQuestionModel'
import { takkenReviewCard, takkenReviewTable } from '@/utils/takkenReviewCards'
import { findTransferQuestions, resolveCoreTopic } from '@/utils/takkenKnowledge'
import { useTakkenDisplay } from '@/utils/takkenI18n'
import type { TakkenAttemptMap, TakkenMistakeNotes, TakkenPracticeMode, TakkenQuestion } from '@/types/takken'
import {
  appendTakkenDailyLog,
  applyTakkenAnswer,
  isDueToday,
  isMastered,
  isUnpracticed,
  loadTakkenAttempts,
  loadTakkenFavorites,
  loadTakkenMistakeNotes,
  needsReview,
  saveTakkenAttempts,
  saveTakkenFavorites,
  saveTakkenMistakeNotes,
} from '@/utils/takkenStorage'
import { takkenTagKey } from '@/data/takkenLabels'
import { classifyTakkenTag, type TakkenCategory } from '@/utils/takkenCategories'

const { displayMode, t, tagName, topicName, optionName } = useTakkenDisplay()
const examGame = useExamGame()

const questions = TAKKEN_QUESTIONS
const questionMap = new Map(questions.map((question) => [question.id, question]))
const allTags = questions.map((question) => question.tag)

const attempts = reactive<TakkenAttemptMap>(loadTakkenAttempts())
const favorites = ref<Set<string>>(loadTakkenFavorites())

function toggleFavorite(id: string) {
  const next = new Set(favorites.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  favorites.value = next
  saveTakkenFavorites(next)
}

const totalAttempts = computed(() => Object.values(attempts).reduce((sum, record) => sum + record.attempts, 0))
const totalCorrect = computed(() => Object.values(attempts).reduce((sum, record) => sum + record.correct, 0))
const accuracy = computed(() => (totalAttempts.value === 0 ? 0 : Math.round((totalCorrect.value / totalAttempts.value) * 100)))
const needsReviewCount = computed(() => questions.filter((question) => needsReview(attempts[question.id])).length)
const masteredCount = computed(() => questions.filter((question) => isMastered(attempts[question.id])).length)

function shuffle<T>(list: T[]): T[] {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    const a = copy[i]
    const b = copy[j]
    if (a === undefined || b === undefined) continue
    copy[i] = b
    copy[j] = a
  }
  return copy
}

const route = useRoute()
const initialCoreTopicParam = typeof route.query.coreTopic === 'string' ? route.query.coreTopic : null
const initialTag = typeof route.query.tag === 'string' ? route.query.tag : null
const initialCategoryParam = typeof route.query.category === 'string' ? (route.query.category as TakkenCategory) : null
const selectedCoreTopic = ref<string | null>(initialCoreTopicParam)
const selectedCategory = ref<TakkenCategory | null>(initialTag ? classifyTakkenTag(initialTag) : initialCategoryParam)
const selectedTag = ref<string | null>(initialTag)

const filteredQuestions = computed(() => {
  return questions.filter((question) => {
    if (selectedCoreTopic.value) return resolveCoreTopic(question.tag, question.title, question.stem).id === selectedCoreTopic.value
    if (selectedTag.value) return takkenTagKey(question.tag) === takkenTagKey(selectedTag.value)
    if (selectedCategory.value) return classifyTakkenTag(question.tag) === selectedCategory.value
    return true
  })
})

function buildOrder(targetMode: TakkenPracticeMode): string[] {
  const pool = filteredQuestions.value
  if (targetMode === 'wrong') return pool.filter((question) => needsReview(attempts[question.id])).map((question) => question.id)
  if (targetMode === 'random') return shuffle(pool.map((question) => question.id))
  if (targetMode === 'unpracticed') return pool.filter((question) => isUnpracticed(attempts[question.id])).map((question) => question.id)
  if (targetMode === 'favorites') return pool.filter((question) => favorites.value.has(question.id)).map((question) => question.id)
  if (targetMode === 'dueToday') return pool.filter((question) => isDueToday(attempts[question.id])).map((question) => question.id)
  return pool.map((question) => question.id)
}

const VALID_MODES: TakkenPracticeMode[] = ['all', 'wrong', 'random', 'unpracticed', 'favorites', 'dueToday']
const initialMode: TakkenPracticeMode = typeof route.query.mode === 'string' && (VALID_MODES as string[]).includes(route.query.mode)
  ? (route.query.mode as TakkenPracticeMode)
  : 'all'

const mode = ref<TakkenPracticeMode>(initialMode)
const orderIds = ref<string[]>(buildOrder(initialMode))
const currentIndex = ref(0)

const initialQuestionId = typeof route.query.question === 'string' ? route.query.question : null
if (initialQuestionId) {
  const indexInOrder = orderIds.value.indexOf(initialQuestionId)
  if (indexInOrder >= 0) {
    currentIndex.value = indexInOrder
  } else if (questionMap.has(initialQuestionId)) {
    mode.value = 'all'
    orderIds.value = questions.map((question) => question.id)
    currentIndex.value = orderIds.value.indexOf(initialQuestionId)
  }
}

function clearSessionAnswers() {
  for (const key of Object.keys(sessionAnswers)) delete sessionAnswers[key]
}

function setMode(target: TakkenPracticeMode) {
  mode.value = target
  orderIds.value = buildOrder(target)
  currentIndex.value = 0
  clearSessionAnswers()
}

watch([selectedCategory, selectedTag], () => {
  selectedCoreTopic.value = null
  orderIds.value = buildOrder(mode.value)
  currentIndex.value = 0
  clearSessionAnswers()
})

const orderedQuestions = computed<TakkenQuestion[]>(() => {
  const list: TakkenQuestion[] = []
  for (const id of orderIds.value) {
    const question = questionMap.get(id)
    if (question) list.push(question)
  }
  return list
})
const currentQuestion = computed<TakkenQuestion | undefined>(() => orderedQuestions.value[currentIndex.value])
const currentCoreTopic = computed(() =>
  currentQuestion.value ? resolveCoreTopic(currentQuestion.value.tag, currentQuestion.value.title, currentQuestion.value.stem) : null,
)
const progressLabel = computed(() => (orderedQuestions.value.length === 0 ? '' : `${currentIndex.value + 1} / ${orderedQuestions.value.length}`))

const displayOptions = computed(() => currentQuestion.value?.options ?? [])
const explainParts = computed(() => splitTakkenExplain(currentQuestion.value?.explain ?? ''))
const OPTION_MARKS = '①②③④'

const sessionAnswers = reactive<Record<string, string>>({})
const selectedOptionId = computed<string | undefined>(() => {
  const question = currentQuestion.value
  return question ? sessionAnswers[question.id] : undefined
})
const hasAnswered = computed(() => selectedOptionId.value !== undefined)
const isCorrect = computed(() => {
  const question = currentQuestion.value
  if (!question || selectedOptionId.value === undefined) return false
  return isAcceptedAnswer(question, selectedOptionId.value)
})
function letterForOptionId(optionId: string | undefined): string | null {
  if (!optionId) return null
  const index = displayOptions.value.findIndex((option) => option.id === optionId)
  return index >= 0 ? OPTION_MARKS.charAt(index) : null
}
const selectedLetter = computed(() => letterForOptionId(selectedOptionId.value))
const acceptedIds = computed(() => (currentQuestion.value ? acceptedOptionIds(currentQuestion.value) : []))
const correctLetter = computed(() =>
  displayOptions.value.filter((option) => acceptedIds.value.includes(option.id)).map((option) => letterForOptionId(option.id)).join(t(' 或 ', ' 又は ')),
)

const previousAttemptSummary = computed(() => {
  const question = currentQuestion.value
  if (!question || hasAnswered.value) return null
  const record = attempts[question.id]
  if (!record || record.attempts === 0) return null
  return record
})

const reviewCard = computed(() => (currentQuestion.value ? takkenReviewCard(currentQuestion.value.id) : undefined))
const reviewTable = computed(() => takkenReviewTable(reviewCard.value))
const transferQuestions = computed(() =>
  currentQuestion.value
    ? findTransferQuestions(currentQuestion.value, questions, attempts, takkenReviewCard, 3)
    : [],
)
const mistakeNotes = reactive<TakkenMistakeNotes>(loadTakkenMistakeNotes())

const pickedOptionId = ref<string | null>(null)
watch(() => currentQuestion.value?.id, () => { pickedOptionId.value = null })

function optionNumber(optionId: string | undefined | null): number {
  return displayOptions.value.findIndex((option) => option.id === optionId) + 1
}

function flipCard() {
  const question = currentQuestion.value
  const optionId = pickedOptionId.value
  if (!question || !optionId || hasAnswered.value) return
  const correct = isAcceptedAnswer(question, optionId)
  if (!correct) {
    mistakeNotes[question.id] = { ...mistakeNotes[question.id], wrongChoice: optionNumber(optionId) }
    saveTakkenMistakeNotes(mistakeNotes)
  }
  sessionAnswers[question.id] = optionId
  const wasReviewOrTransfer = needsReview(attempts[question.id]) || isDueToday(attempts[question.id])
  examGame.recordAnswer({ examId: 'takken', correct, wasReviewOrTransfer })
  attempts[question.id] = applyTakkenAnswer(attempts[question.id], correct)
  saveTakkenAttempts(attempts)
  const core = resolveCoreTopic(question.tag, question.title, question.stem)
  appendTakkenDailyLog({
    itemId: question.id,
    questionId: question.id,
    coreTopicId: core.id,
    kind: 'question',
    result: correct ? 'correct' : 'wrong',
    at: new Date().toISOString(),
  })
}

function saveReason(reason: string) {
  const question = currentQuestion.value
  if (!question) return
  mistakeNotes[question.id] = { ...mistakeNotes[question.id], reason }
  saveTakkenMistakeNotes(mistakeNotes)
}

const nextReviewLabel = computed(() => {
  const due = currentQuestion.value ? attempts[currentQuestion.value.id]?.nextReviewAt : null
  return due ? new Date(due).toLocaleDateString('sv-SE') : t('待填写', '未設定')
})

function retryCurrentQuestion() {
  const question = currentQuestion.value
  if (!question) return
  delete sessionAnswers[question.id]
  pickedOptionId.value = null
}

function optionState(optionId: string): string {
  const question = currentQuestion.value
  if (!question) return ''
  if (!hasAnswered.value) return optionId === pickedOptionId.value ? 'picked' : ''
  if (acceptedIds.value.includes(optionId)) return 'correct'
  if (optionId === selectedOptionId.value) return 'wrong'
  return 'dim'
}

const isLastQuestion = computed(() => currentIndex.value >= orderedQuestions.value.length - 1)
const nextButtonLabel = computed(() => {
  if (isLastQuestion.value) return t('已是最后一题', '最後の問題です')
  return hasAnswered.value ? t('下一题', '次の問題') : t('跳过', 'スキップ')
})

const cardRef = ref<HTMLElement | null>(null)
function focusCard() {
  nextTick(() => {
    cardRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    cardRef.value?.focus({ preventScroll: true })
  })
}

function goPrev() {
  if (currentIndex.value > 0) {
    currentIndex.value -= 1
    focusCard()
  }
}
function goNext() {
  if (currentIndex.value < orderedQuestions.value.length - 1) {
    currentIndex.value += 1
    focusCard()
  }
}

const pickerVisible = ref(false)
function selectFromPicker(questionId: string) {
  const inFiltered = filteredQuestions.value.some((question) => question.id === questionId)
  const pool = inFiltered ? filteredQuestions.value : questions
  orderIds.value = pool.map((question) => question.id)
  const index = orderIds.value.indexOf(questionId)
  currentIndex.value = index >= 0 ? index : 0
  focusCard()
}

const dueTodayCount = computed(() => questions.filter((question) => isDueToday(attempts[question.id])).length)
const heroCtaLabel = computed(() => {
  if (dueTodayCount.value > 0) return t(`先复习今日到期题（${dueTodayCount.value}）`, `本日の復習期限から始める（${dueTodayCount.value}）`)
  if (totalAttempts.value === 0) return t('开始刷题', '演習を始める')
  return t('继续刷题', '演習を続ける')
})
function heroCtaAction() {
  if (dueTodayCount.value > 0 && mode.value !== 'dueToday') setMode('dueToday')
  focusCard()
}
</script>

<template>
  <div class="page-surface takken-page">
    <section class="page-hero compact takken-hero">
      <div class="container takken-hero-inner">
        <div class="takken-hero-text">
          <span class="eyebrow">{{ t('宅建整题练习', '宅建 過去問演習') }}</span>
          <h1>{{ t('宅地建物取引士 过去问练习', '宅地建物取引士 4肢択一演習') }}</h1>
        </div>
        <div class="takken-hero-actions">
          <el-button type="primary" size="large" @click="heroCtaAction">{{ heroCtaLabel }}</el-button>
          <span v-if="totalAttempts > 0" class="takken-hero-status">
            {{ t(`仍需复习 ${needsReviewCount} · 已掌握 ${masteredCount}`, `要復習 ${needsReviewCount} ・ 定着済 ${masteredCount}`) }}
          </span>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container takken-shell">
        <TakkenSubnav />
        <ExamGameHud exam-id="takken" compact />

        <div class="takken-stats">
          <div class="takken-stat"><strong>{{ totalAttempts }}</strong><span>{{ t('累计练习次数', '累計演習回数') }}</span></div>
          <div class="takken-stat"><strong>{{ totalAttempts === 0 ? '--' : `${accuracy}%` }}</strong><span>{{ t('正确率', '正答率') }}</span></div>
          <div class="takken-stat"><strong>{{ needsReviewCount }}</strong><span>{{ t('仍需复习', '要復習') }}</span></div>
          <div class="takken-stat"><strong>{{ masteredCount }}</strong><span>{{ t('已掌握', '定着済') }}</span></div>
        </div>

        <TakkenTagFilter
          :tags="allTags"
          :category="selectedCategory"
          :tag="selectedTag"
          @update:category="selectedCategory = $event"
          @update:tag="selectedTag = $event"
        />

        <div class="filter-bar takken-mode-bar">
          <div class="filter-pills takken-pills-wrap">
            <button type="button" :class="{ active: mode === 'all' }" @click="setMode('all')">{{ t('全部题目', '全問題') }}</button>
            <button type="button" :class="{ active: mode === 'wrong' }" @click="setMode('wrong')">{{ t('只练错题', '要復習のみ') }}</button>
            <button type="button" :class="{ active: mode === 'dueToday' }" @click="setMode('dueToday')">{{ t('今日到期复习', '本日の復習期限') }}</button>
            <button type="button" :class="{ active: mode === 'unpracticed' }" @click="setMode('unpracticed')">{{ t('未练习题', '未演習') }}</button>
            <button type="button" :class="{ active: mode === 'favorites' }" @click="setMode('favorites')">{{ t('已收藏题', 'お気に入り') }}</button>
            <button type="button" :class="{ active: mode === 'random' }" @click="setMode('random')">{{ t('随机顺序', 'ランダム') }}</button>
          </div>
          <button type="button" class="takken-picker-trigger" @click="pickerVisible = true">
            <el-icon><List /></el-icon>{{ t('选题', '一覧') }}
          </button>
        </div>
        <p v-if="progressLabel" class="takken-progress-label" role="status" aria-live="polite">{{ progressLabel }}</p>

        <div v-if="!currentQuestion" class="takken-empty">
          <el-icon :size="34"><CircleCheck /></el-icon>
          <h3>{{ filteredQuestions.length === 0 ? t('这个分类下还没有题目', 'この分類に問題がありません') : t('这个范围内暂时没有题目', 'この条件に該当する問題がありません') }}</h3>
          <p v-if="filteredQuestions.length > 0">{{ t('切换到其他筛选条件，或直接选一个新的练习范围：', '他のフィルターに切り替えるか、別の問題を選んでください：') }}</p>
          <p v-else>{{ t('试试切换到其他分类，或选择"全部类型"。', '他の科目に切り替えるか「全科目」を選んでください。') }}</p>
          <div v-if="filteredQuestions.length > 0" class="takken-empty-actions">
            <el-button size="default" @click="setMode('unpracticed')">{{ t('去做未练习题', '未演習問題へ') }}</el-button>
            <el-button size="default" @click="pickerVisible = true">{{ t('去选题', '問題一覧へ') }}</el-button>
            <el-button size="default" @click="setMode('all')">{{ t('查看全部题目', '全問題を見る') }}</el-button>
          </div>
        </div>

        <div v-else ref="cardRef" class="takken-card-anchor" tabindex="-1">
          <Transition name="tk-swap" mode="out-in">
            <div :key="currentQuestion.id" class="takken-card" :class="{ 'is-right': hasAnswered && isCorrect, 'is-wrong': hasAnswered && !isCorrect }">
              <div class="takken-card-head">
                <span class="takken-tag">{{ currentCoreTopic ? topicName(currentCoreTopic) : tagName(currentQuestion.tag) }}</span>
                <span class="takken-title">{{ currentQuestion.title }}</span>
                <span v-if="currentQuestion.timesReported >= 2" class="takken-priority-flag">
                  🔥 {{ t(`重点关注 · 已记录 ${currentQuestion.timesReported} 次`, `要注意ミス ・ ${currentQuestion.timesReported} 回`) }}
                </span>
                <button
                  type="button"
                  class="takken-favorite-toggle"
                  :aria-label="favorites.has(currentQuestion.id) ? t('取消收藏', 'お気に入り解除') : t('收藏本题', 'お気に入りに追加')"
                  @click="toggleFavorite(currentQuestion.id)"
                >
                  <el-icon :size="18"><StarFilled v-if="favorites.has(currentQuestion.id)" /><Star v-else /></el-icon>
                </button>
              </div>

              <details v-if="previousAttemptSummary" class="takken-prev-result">
                <summary>
                  {{
                    t(
                      `上次作答：${previousAttemptSummary.lastResult === 'correct' ? '答对' : '答错'} · 已练习 ${previousAttemptSummary.attempts} 次`,
                      `前回：${previousAttemptSummary.lastResult === 'correct' ? '正解' : '不正解'} ・ 演習 ${previousAttemptSummary.attempts} 回`,
                    )
                  }}
                </summary>
                <p>{{ t('本题当前状态为"仍需复习"，可以直接重新作答，不会影响之前的记录。', 'このまま再解答できます。過去の履歴は保持されます。') }}</p>
              </details>

              <!-- Chinese prompt summary is shown only outside pure Japanese mode -->
              <section v-if="reviewCard && displayMode !== 'ja'" class="takken-review takken-review-question">
                <h3>{{ t('题目导读', '論点ガイド') }}</h3>
                <p>{{ reviewCard.question }}</p>
              </section>

              <p class="takken-stem" lang="ja">{{ currentQuestion.stem }}</p>

              <div class="takken-options">
                <button
                  v-for="(option, displayIndex) in displayOptions"
                  :key="option.id"
                  type="button"
                  class="takken-option"
                  :class="optionState(option.id)"
                  :disabled="hasAnswered"
                  :aria-pressed="!hasAnswered && option.id === pickedOptionId"
                  @click="pickedOptionId = option.id"
                >
                  <span class="takken-option-mark">{{ displayIndex + 1 }}</span>
                  <span class="takken-option-body" lang="ja">
                    {{ option.text }}
                    <em v-if="hasAnswered && option.explainZh && displayMode !== 'ja'" class="takken-option-explain">{{ option.explainZh }}</em>
                  </span>
                  <span v-if="hasAnswered && acceptedIds.includes(option.id)" class="takken-option-flag correct">{{ t('正确答案', '正解') }}</span>
                  <span v-else-if="hasAnswered && option.id === selectedOptionId" class="takken-option-flag wrong">{{ t('你的选择', 'あなたの解答') }}</span>
                </button>
              </div>

              <template v-if="!hasAnswered">
                <TakkenReviewFront v-if="reviewCard && displayMode !== 'ja'" :card="reviewCard" :table="reviewTable" />
                <div class="takken-flip">
                  <button type="button" class="tk-primary" :disabled="!pickedOptionId" @click="flipCard">
                    {{ t('翻到背面', '解答を確認する') }}
                  </button>
                  <span v-if="!pickedOptionId" class="tk-note">{{ t('先选一个答案，再翻面核对', '選択肢を選んでから解答を確認してください') }}</span>
                </div>
              </template>

              <div v-else class="takken-feedback" :class="isCorrect ? 'correct' : 'wrong'" aria-live="polite">
                <div class="takken-feedback-title" :class="isCorrect ? 'correct' : 'wrong'">
                  <el-icon><CircleCheck v-if="isCorrect" /><CircleClose v-else /></el-icon>
                  {{ isCorrect ? t('答对了', '正解') : t('答错了', '不正解') }}
                </div>
                <div class="takken-feedback-summary">
                  <span>{{ t('你的答案', 'あなたの解答') }}：<strong>{{ selectedLetter }}</strong></span>
                  <span v-if="!isCorrect">{{ t('正确答案', '正解') }}：<strong>{{ correctLetter }}</strong></span>
                  <span v-if="isCorrect && mistakeNotes[currentQuestion.id]?.wrongChoice">
                    {{ t('上次误选', '前回誤答') }}：{{ optionName(mistakeNotes[currentQuestion.id]?.wrongChoice ?? 0) }}
                  </span>
                </div>

                <TakkenKnowledgeCapsule
                  :question="currentQuestion"
                  :emphasize="!isCorrect"
                  :note="mistakeNotes[currentQuestion.id]"
                  :next-review="nextReviewLabel"
                  :transfer-questions="transferQuestions"
                  @reason="saveReason"
                  @jump-question="selectFromPicker"
                />

                <details class="takken-original" :open="displayMode === 'ja' || !reviewCard">
                  <summary>{{ t('原解析和口诀', '詳細解説') }}</summary>
                  <TakkenExplainList :parts="explainParts" :reset-key="currentQuestion.id" />
                  <div v-if="displayMode !== 'ja'" class="takken-takeaway"><el-icon><Star /></el-icon><span>{{ currentQuestion.takeaway }}</span></div>
                </details>
                <button type="button" class="text-link takken-retry" @click="retryCurrentQuestion">{{ t('再练一次', 'もう一度解く') }}</button>
              </div>
            </div>
          </Transition>
        </div>
      </div>
    </section>

    <div v-if="orderedQuestions.length > 0" class="takken-bottom-nav">
      <div class="container takken-bottom-nav-inner">
        <el-button size="large" :disabled="currentIndex === 0" @click="goPrev">{{ t('上一题', '前の問題') }}</el-button>
        <el-button :type="hasAnswered ? 'primary' : 'default'" size="large" :disabled="isLastQuestion" @click="goNext">{{ nextButtonLabel }}</el-button>
      </div>
    </div>

    <TakkenQuestionPicker v-model="pickerVisible" :questions="filteredQuestions" :attempts="attempts" :favorites="favorites" @select="selectFromPicker" />
  </div>
</template>
