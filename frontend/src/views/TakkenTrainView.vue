<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, shallowRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowRight } from '@element-plus/icons-vue'
import TakkenBilingualText from '@/components/takken/TakkenBilingualText.vue'
import TakkenSubnav from '@/components/takken/TakkenSubnav.vue'
import TakkenJudgeCard from '@/components/takken/TakkenJudgeCard.vue'
import TakkenSessionSummary from '@/components/takken/TakkenSessionSummary.vue'
import TakkenCountdownBanner from '@/components/takken/TakkenCountdownBanner.vue'
import ExamGameHud from '@/components/exam/ExamGameHud.vue'
import { useExamGame } from '@/utils/examGame'
import { buildTakkenMockProfile } from '@/utils/takkenProfile'
import { TAKKEN_QUESTIONS } from '@/utils/takkenQuestionModel'
import { TAKKEN_TOPICS } from '@/utils/takkenData'
import { buildTakkenCards, type TakkenCard } from '@/utils/takkenCards'
import {
  buildCoreTopicSession,
  buildReinforcementSession,
  buildTakkenSession,
  takkenUnifiedDailyProgress,
} from '@/utils/takkenSession'
import {
  appendTakkenDailyLog,
  applyTakkenAnswer,
  isDueToday,
  isMastered,
  isSameLocalDay,
  loadTakkenAttempts,
  loadTakkenCardRecords,
  loadTakkenDailyLog,
  loadTakkenMistakeNotes,
  needsReview,
  saveTakkenCardRecords,
  saveTakkenMistakeNotes,
} from '@/utils/takkenStorage'
import {
  buildAiReviewPrompt,
  computeCoreTopicStats,
  estimateExamReadiness,
  findTransferCards,
  getCoreTopicById,
  resolveCoreTopic,
} from '@/utils/takkenKnowledge'
import { takkenReviewCard } from '@/utils/takkenReviewCards'
import { useTakkenDisplay, type TakkenDisplayMode } from '@/utils/takkenI18n'
import type { TakkenAttemptMap, TakkenAttemptRecord, TakkenCardResult, TakkenDailyLogEntry, TakkenMistakeNotes } from '@/types/takken'

const route = useRoute()
const router = useRouter()
const { displayMode, isJaUi, setDisplayMode, t, both, categoryLabel, topicName, topicSummary } = useTakkenDisplay()
const examGame = useExamGame()

const LANG_MODES = computed<{ value: TakkenDisplayMode; label: string }[]>(() => [
  { value: 'ja', label: '日本語' },
  { value: 'bilingual', label: t('双语', '併記') },
  { value: 'zh', label: '中文' },
])

const questions = TAKKEN_QUESTIONS
const questionMap = new Map(questions.map((q) => [q.id, q]))
const cards = buildTakkenCards(questions)

const records = reactive<TakkenAttemptMap>(loadTakkenCardRecords())
const questionRecords = loadTakkenAttempts()
const mistakeNotes = reactive<TakkenMistakeNotes>(loadTakkenMistakeNotes())
const dailyLog = ref<TakkenDailyLogEntry[]>(loadTakkenDailyLog())

type DailyMode = 'smart' | 'reinforce'
const dailyMode = ref<DailyMode>(route.query.mode === 'reinforce' ? 'reinforce' : 'smart')
const SIZES = [15, 30, 50]
const size = ref(30)

const mockProfile = computed(() => buildTakkenMockProfile(questions))

const plan = computed(() => {
  if (dailyMode.value === 'reinforce') {
    return buildReinforcementSession(cards, records, questionRecords, size.value, new Date(), Math.random, mockProfile.value.externalProfile)
  }
  return buildTakkenSession(cards, records, questionRecords, size.value, new Date(), Math.random, mockProfile.value.externalProfile)
})
const planSize = computed(() => plan.value.cards.length)
const mix = computed(() => [
  { key: 'review', label: t('到期强化', '復習期限'), count: plan.value.review },
  { key: 'weak', label: t('薄弱狙击', '弱点強化'), count: plan.value.weak },
  { key: 'fresh', label: t('新题推进', '新規学習'), count: plan.value.fresh },
])

const daily = computed(() => takkenUnifiedDailyProgress(records, questionRecords))
const dueCardCount = computed(() => cards.filter((card) => isDueToday(records[card.id])).length)
const dueQuestionCount = computed(() => questions.filter((q) => isDueToday(questionRecords[q.id])).length)
const totalDueCount = computed(() => dueCardCount.value + dueQuestionCount.value)
const masteredCount = computed(() => cards.filter((card) => isMastered(records[card.id])).length)

const coreTopicStats = computed(() =>
  computeCoreTopicStats(questions, cards, questionRecords, records, TAKKEN_TOPICS, new Date(), mockProfile.value.externalProfile.topicErrorRate),
)
const readiness = computed(() => estimateExamReadiness(coreTopicStats.value))

const urgentTopics = computed(() =>
  [...coreTopicStats.value]
    .filter((stat) => stat.cardCount > 0)
    .sort((a, b) => b.urgencyScore - a.urgencyScore)
    .slice(0, 3),
)

const todayMissedQuestions = computed(() => {
  const seen = new Set<string>()
  const list = []
  for (const entry of dailyLog.value) {
    if (!isSameLocalDay(entry.at)) continue
    if (entry.result === 'correct') continue
    if (seen.has(entry.questionId)) continue
    const q = questionMap.get(entry.questionId)
    if (q) {
      seen.add(entry.questionId)
      list.push(q)
    }
  }
  return list
})

const todayMissedSummary = computed(() => {
  const map = new Map<string, { id: string; label: string; count: number }>()
  for (const q of todayMissedQuestions.value) {
    const core = resolveCoreTopic(q.tag, q.title, q.stem)
    const entry = map.get(core.id) ?? { id: core.id, label: topicName(core), count: 0 }
    entry.count += 1
    map.set(core.id, entry)
  }
  return [...map.values()].sort((a, b) => b.count - a.count)
})

type Stage = 'home' | 'run' | 'summary'
const stage = ref<Stage>('home')
/** A function, so the title follows a language switch in the middle of a session. */
const sessionLabel = shallowRef(() => t('今日学习', '今日の学習'))
const queue = ref<TakkenCard[]>([])
const index = ref(0)
const round = ref(0)
const choice = ref<boolean | null>(null)
const results = ref<(TakkenCardResult | undefined)[]>([])
const transferCardIds = ref<Set<string>>(new Set())
const injectedFromQuestion = ref<Set<string>>(new Set())
const practiceOnly = ref(false)
let recordBeforeAnswer: TakkenAttemptRecord | undefined

const current = computed(() => queue.value[index.value])
const currentQuestion = computed(() => (current.value ? questionMap.get(current.value.questionId) : undefined))
const result = computed(() => results.value[index.value])

const currentNextReview = computed(() => {
  const card = current.value
  if (!card) return undefined
  const due = records[card.id]?.nextReviewAt
  return due ? new Date(due).toLocaleDateString('sv-SE') : undefined
})

const currentTransferCandidates = computed(() => {
  const card = current.value
  if (!card) return []
  const core = resolveCoreTopic(`${card.category}・${card.topic}`, card.title, card.stem)
  const inQueue = new Set(queue.value.map((c) => c.id))
  return findTransferCards(card.questionId, core.id, cards, records, inQueue, 2)
})

const topRef = ref<HTMLElement | null>(null)
function scrollToTop() {
  void nextTick(() => {
    const top = topRef.value?.getBoundingClientRect().top ?? 0
    if (top < 0) topRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
}

function run(list: TakkenCard[], label: () => string, practice = false) {
  if (!list.length) return
  queue.value = [...list]
  results.value = new Array(list.length).fill(undefined)
  index.value = 0
  choice.value = null
  practiceOnly.value = practice
  sessionLabel.value = label
  transferCardIds.value = new Set()
  injectedFromQuestion.value = new Set()
  round.value += 1
  stage.value = 'run'
  scrollToTop()
}

function recordDailyEntry(card: TakkenCard, outcome: 'correct' | 'wrong' | 'guess') {
  const core = resolveCoreTopic(`${card.category}・${card.topic}`, card.title, card.stem)
  dailyLog.value = appendTakkenDailyLog({
    itemId: card.id,
    questionId: card.questionId,
    coreTopicId: core.id,
    kind: 'card',
    result: outcome,
    at: new Date().toISOString(),
  })
}

function answer(value: boolean) {
  const card = current.value
  if (!card || result.value) return
  const correct = value === card.answer
  choice.value = value
  results.value[index.value] = correct ? 'ok' : 'wrong'
  const wasReviewOrTransfer = transferCardIds.value.has(card.id) || needsReview(records[card.id]) || isDueToday(records[card.id])
  examGame.recordAnswer({ examId: 'takken', correct, wasReviewOrTransfer })
  if (practiceOnly.value) return
  recordBeforeAnswer = records[card.id]
  records[card.id] = applyTakkenAnswer(recordBeforeAnswer, correct)
  saveTakkenCardRecords(records)
  recordDailyEntry(card, correct ? 'correct' : 'wrong')
}

function markGuess() {
  const card = current.value
  if (!card || result.value !== 'ok') return
  results.value[index.value] = 'guess'
  if (practiceOnly.value) return
  records[card.id] = applyTakkenAnswer(recordBeforeAnswer, false)
  saveTakkenCardRecords(records)
  recordDailyEntry(card, 'guess')
}

function saveReason(reason: string) {
  const card = current.value
  if (!card) return
  mistakeNotes[card.questionId] = { ...mistakeNotes[card.questionId], reason }
  saveTakkenMistakeNotes(mistakeNotes)
}

function injectTransfer() {
  const card = current.value
  const transfers = currentTransferCandidates.value
  if (!card || !transfers.length || injectedFromQuestion.value.has(card.questionId)) return
  const insertAt = index.value + 1
  queue.value.splice(insertAt, 0, ...transfers)
  results.value.splice(insertAt, 0, ...new Array(transfers.length).fill(undefined))
  for (const tr of transfers) transferCardIds.value.add(tr.id)
  injectedFromQuestion.value.add(card.questionId)
  ElMessage.success(t(`已插队 ${transfers.length} 张同考点举一反三卡，点击「下一张」立刻验证`, `同論点の類題肢を ${transfers.length} 枚追加しました。「次へ」で演習できます`))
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
  const reinforcing = dailyMode.value === 'reinforce'
  run(plan.value.cards, () => reinforcing
    ? t('错题强化 · 举一反三', '弱点強化・類題ドリル')
    : t('今日智能闭环', '今日のスマート学習'))
}

function startCoreTopic(coreTopicId: string) {
  const core = getCoreTopicById(coreTopicId)
  const topicPlan = buildCoreTopicSession(coreTopicId, cards, records, questionRecords, 20)
  if (!topicPlan.cards.length) {
    ElMessage.info(t('该考点的题目以个数题/组合题为主，已为你跳转到整题库', 'この論点は個数問題中心のため過去問演習へ移動します'))
    void router.push({ path: '/tools/takken-quiz', query: { coreTopic: coreTopicId } })
    return
  }
  run(topicPlan.cards, () => `${t('专项突破', '論点集中')} · ${core ? topicName(core) : ''}`)
}

function startTransferForTopics(coreTopicIds: string[]) {
  const set = new Set(coreTopicIds)
  const pool = cards
    .filter((card) => {
      const core = resolveCoreTopic(`${card.category}・${card.topic}`, card.title, card.stem)
      return set.has(core.id) && !queue.value.some((q) => q.id === card.id)
    })
    .sort((a, b) => {
      const aWeak = needsReview(records[a.id]) ? 0 : !records[a.id] ? 1 : 2
      const bWeak = needsReview(records[b.id]) ? 0 : !records[b.id] ? 1 : 2
      return aWeak - bWeak
    })
    .slice(0, 15)
  if (!pool.length) {
    ElMessage.info(t('这些考点暂时没有更多未练的新卡了，建议去「45题模拟考」做综合检验', '該当論点の新規カードはありません。「45問模試」で総合チェックをおすすめします'))
    return
  }
  run(pool, () => t('举一反三 · 同考点强化', '類題ドリル・同論点強化'))
}

function startMockMistakesDrill() {
  const missedSet = new Set(mockProfile.value.matchedMissedQuestionIds)
  const pool = cards
    .filter((c) => missedSet.has(c.questionId))
    .sort((a, b) => {
      const aCount = mockProfile.value.externalProfile.missedQuestionCounts.get(a.questionId) ?? 0
      const bCount = mockProfile.value.externalProfile.missedQuestionCounts.get(b.questionId) ?? 0
      if (bCount !== aCount) return bCount - aCount
      return (records[a.id]?.mastered ? 1 : 0) - (records[b.id]?.mastered ? 1 : 0)
    })
    .slice(0, size.value)
  if (!pool.length) {
    ElMessage.info(t('暂无可匹配的模考错题卡', '該当する模試ミス肢が見つかりません'))
    return
  }
  run(pool, () => t('模考历史错题专攻', '模試ミス集中特訓'))
}

function reinforceTodayMistakes() {
  const missedQIds = new Set(todayMissedQuestions.value.map((q) => q.id))
  const missedCoreIds = new Set(todayMissedSummary.value.map((m) => m.id))
  const exactCards = cards.filter((c) => missedQIds.has(c.questionId))
  const siblingCards = cards
    .filter((c) => !missedQIds.has(c.questionId) && missedCoreIds.has(resolveCoreTopic(`${c.category}・${c.topic}`, c.title, c.stem).id))
    .slice(0, 12)
  const combined = [...exactCards.slice(0, 15), ...siblingCards].slice(0, 25)
  if (!combined.length) return
  run(combined, () => t('今日错题 + 举一反三强化', '今日のミス＋類題強化'))
}

async function copyTodayAiPrompt() {
  const prompt = buildAiReviewPrompt(todayMissedQuestions.value, mistakeNotes, takkenReviewCard, isJaUi.value)
  if (!prompt) return
  try {
    await navigator.clipboard.writeText(prompt)
    ElMessage.success(t('已复制今日错题复盘 Prompt，可粘贴到任意 AI 对话深度讲解', '今日の復習プロンプトをコピーしました'))
  } catch {
    ElMessage.error(t('复制失败，请检查剪贴板权限', 'コピーに失敗しました'))
  }
}

onMounted(() => {
  const coreParam = typeof route.query.coreTopic === 'string' ? route.query.coreTopic : null
  if (coreParam && getCoreTopicById(coreParam)) {
    startCoreTopic(coreParam)
  }
  window.addEventListener('keydown', onKeydown)
})

function onKeydown(event: KeyboardEvent) {
  if (stage.value !== 'run' || event.metaKey || event.ctrlKey || event.altKey) return
  const onControl = event.target instanceof HTMLElement && !!event.target.closest('button, summary, a, input, textarea')
  if (onControl) return
  if (event.key === 'ArrowLeft' || event.key === '1') answer(true)
  else if (event.key === 'ArrowRight' || event.key === '2') answer(false)
  else if (event.key === 'g') markGuess()
  else if ((event.key === 'Enter' || event.key === ' ') && result.value) {
    event.preventDefault()
    next()
  }
}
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
              <h3>{{ t('还没有可训练的卡片', '演習カードを読み込めませんでした') }}</h3>
              <p>{{ t('题库没有加载成功，请刷新页面重试。', 'ページを再読み込みしてください。') }}</p>
            </div>

            <template v-else>
              <TakkenCountdownBanner :unmastered-cards="cards.length - masteredCount" />
              <ExamGameHud exam-id="takken" />
              <section v-if="mockProfile.sessions.length" class="tk-card tk-profile-strip">
                <div class="tk-profile-strip-info">
                  <span class="eyebrow">{{ t('个人模考学习画像已联动', '模試成績プロファイル連携中') }}</span>
                  <p>
                    {{
                      t(
                        `已分析你 ${mockProfile.sessions.length} 次模考（共 ${mockProfile.totalRecords} 题，均分 ${mockProfile.avgScore45}/45，近 3 次 ${mockProfile.recent3AvgScore45}/45）。每日推题已自动加权你的薄弱考点，并命中题库内 ${mockProfile.matchedMissedQuestionIds.length} 道真实模考错题。`,
                        `模試 ${mockProfile.sessions.length} 回（計 ${mockProfile.totalRecords} 問・平均 ${mockProfile.avgScore45}/45・直近3回 ${mockProfile.recent3AvgScore45}/45）を反映中。弱点論点と一致する ${mockProfile.matchedMissedQuestionIds.length} 問のミスを優先出題します。`,
                      )
                    }}
                  </p>
                </div>
                <div class="tk-profile-strip-actions">
                  <button type="button" class="tk-primary tk-sm" @click="startMockMistakesDrill">
                    {{ t(`专刷模考 ${mockProfile.matchedMissedQuestionIds.length} 道错题`, `模試ミス ${mockProfile.matchedMissedQuestionIds.length} 問を特訓`) }}
                  </button>
                  <RouterLink to="/tools/takken-analysis" class="tk-ghost tk-sm">
                    {{ t('查看提分诊断', '弱点診断を見る') }}
                  </RouterLink>
                </div>
              </section>
              <section class="tk-card tk-today">
                <div class="tk-today-top">
                  <span class="eyebrow">{{ t('宅建 · 每日智能学习闭环（5问免除版）', '宅建 · 毎日スマート演習（5問免除対応）') }}</span>
                  <span class="tk-bank-pill">{{ t(`题库 ${questions.length} 题 · ${cards.length} 判断卡`, `収録 ${questions.length} 問・${cards.length} 肢カード`) }}</span>
                </div>
                <h1>{{ t(`${planSize} 张判断卡，约 ${Math.max(1, Math.round(planSize / 2))} 分钟`, `${planSize} 枚の肢別カード（目安 約 ${Math.max(1, Math.round(planSize / 2))} 分）`) }}</h1>
                <p class="tk-lead">
                  {{ t('答错自动弹出核心法则、遮挡对比表与考点精讲，支持当场插队加练同考点举一反三卡，隔天按 1→3→7→15→30 天动态巩固；可随时切换「日本語 / 中日双语 / 中文」。', '不正解時は原則・比較表・要点ノートを即表示。同論点の別年度肢をその場で追加演習でき、1→3→7→15→30日間隔で定着します。上部の切替で日本語特訓／日中対訳を即時切替可能。') }}
                </p>

                <div class="tk-mode-switch" role="group" :aria-label="t('训练模式', '演習モード')">
                  <button type="button" :class="{ active: dailyMode === 'smart' }" @click="dailyMode = 'smart'">
                    {{ t('智能每日闭环（推荐）', 'スマート毎日演習（おすすめ）') }}
                  </button>
                  <button type="button" :class="{ active: dailyMode === 'reinforce' }" @click="dailyMode = 'reinforce'">
                    {{ t('错题强化 + 举一反三', '弱点集中＋類題強化') }}
                  </button>
                </div>

                <div class="tk-mix" aria-hidden="true">
                  <i v-for="part in mix" :key="part.key" :class="part.key" :style="{ flexGrow: part.count }"></i>
                </div>
                <ul class="tk-mix-legend">
                  <li v-for="part in mix" :key="part.key" :class="part.key"><span></span>{{ part.label }} {{ part.count }}</li>
                </ul>

                <div class="tk-start-row">
                  <div class="tk-sizes" role="group" :aria-label="t('本次张数', '出題枚数')" :style="{ '--active': SIZES.indexOf(size) }">
                    <span class="tk-sizes-thumb" aria-hidden="true"></span>
                    <button v-for="option in SIZES" :key="option" type="button" :class="{ active: size === option }" :aria-pressed="size === option" @click="size = option">
                      {{ t(`${option} 张`, `${option} 枚`) }}
                    </button>
                  </div>
                  <button type="button" class="tk-primary tk-start" @click="startToday">{{ t('开始今日训练', '今日の演習を開始') }}</button>
                </div>
              </section>

              <div class="tk-metrics tk-metrics-4">
                <div><strong>{{ daily.answeredToday }}</strong><span>{{ t('今日已练', '今日の演習数') }}</span></div>
                <div><strong>{{ totalDueCount }}</strong><span>{{ t('今日到期', '本日の復習期限') }}</span></div>
                <div><strong>{{ daily.streakDays }}</strong><span>{{ t('连续天数', '連続学習日') }}</span></div>
                <div><strong>{{ readiness.estimatedScore }}<small> / 45</small></strong><span>{{ t('预计掌握分', '推定定着点') }}</span></div>
              </div>

              <section v-if="todayMissedQuestions.length" class="tk-card tk-digest">
                <div class="tk-digest-head">
                  <div>
                    <span class="eyebrow">{{ t('今日错题复盘单', '本日のミス復習リスト') }}</span>
                    <h2>{{ t(`今天有 ${todayMissedQuestions.length} 道真题涉及未掌握点`, `本日 ${todayMissedQuestions.length} 問で要復習論点あり`) }}</h2>
                  </div>
                  <div class="tk-digest-actions">
                    <button type="button" class="tk-primary tk-sm" @click="reinforceTodayMistakes">{{ t('一键强化今日错题', '今日のミスを即強化') }}</button>
                    <button type="button" class="tk-ghost tk-sm" @click="copyTodayAiPrompt">{{ t('复制给 AI 深度讲', 'AI質問用にコピー') }}</button>
                  </div>
                </div>
                <div class="tk-digest-tags">
                  <button
                    v-for="item in todayMissedSummary"
                    :key="item.id"
                    type="button"
                    class="tk-digest-pill"
                    @click="startCoreTopic(item.id)"
                  >
                    <span>{{ item.label }}</span>
                    <b>{{ t(`${item.count} 题 · 专项练`, `${item.count} 問・集中`) }}</b>
                  </button>
                </div>
              </section>

              <section class="tk-card tk-urgent">
                <div class="tk-section-head">
                  <h2>{{ t('现在最该先补的 3 个核心考点', '今すぐ補強すべき重要論点 TOP 3') }}</h2>
                  <RouterLink to="/tools/takken-map" class="text-link">
                    {{ t('查看全部 25 个考点', '全 25 論点マップを見る') }}<el-icon><ArrowRight /></el-icon>
                  </RouterLink>
                </div>
                <div class="tk-urgent-list">
                  <div v-for="stat in urgentTopics" :key="stat.topic.id" class="tk-urgent-row">
                    <div class="tk-urgent-info">
                      <div class="tk-urgent-title">
                        <strong>{{ topicName(stat.topic) }}</strong>
                        <span class="tk-urgent-cat">{{ categoryLabel(stat.topic.category) }} · {{ t(`约占 ${stat.topic.examWeight} 题`, `出題目安 ${stat.topic.examWeight} 問`) }}</span>
                      </div>
                      <p><TakkenBilingualText :content="topicSummary(stat.topic)" /></p>
                      <div class="tk-urgent-meta">
                        <span v-if="stat.needsReviewUnits > 0" class="takken-weak-badge">{{ t(`待强化 ${stat.needsReviewUnits}`, `要復習 ${stat.needsReviewUnits}`) }}</span>
                        <span v-if="stat.dueTodayUnits > 0" class="takken-picker-badge priority">{{ t(`今日到期 ${stat.dueTodayUnits}`, `本日期限 ${stat.dueTodayUnits}`) }}</span>
                        <span>{{ t(`已掌握 ${Math.round(stat.masteryRatio * 100)}%（${stat.questionCount} 真题 / ${stat.cardCount} 卡）`, `定着率 ${Math.round(stat.masteryRatio * 100)}%（${stat.questionCount} 問 / ${stat.cardCount} 肢）`) }}</span>
                      </div>
                    </div>
                    <button type="button" class="tk-ghost tk-sm" @click="startCoreTopic(stat.topic.id)">{{ t('专项突破', '論点特訓') }}</button>
                  </div>
                </div>
              </section>

              <section class="tk-card tk-mastery">
                <div class="tk-section-head">
                  <h2>{{ t(`4 大科目综合掌握度（${masteredCount} / ${cards.length} 卡）`, `4 科目別 定着度（${masteredCount} / ${cards.length} 肢）`) }}</h2>
                  <RouterLink to="/tools/takken-mock" class="text-link">
                    {{ t('去做 45 题模拟考', '45問模試へ') }}<el-icon><ArrowRight /></el-icon>
                  </RouterLink>
                </div>
                <div v-for="(entry, order) in readiness.byCategory" :key="entry.category" class="tk-mastery-row">
                  <span>{{ categoryLabel(entry.category) }}</span>
                  <div class="tk-meter"><i :style="{ '--ratio': entry.ratio, '--i': order }"></i></div>
                  <span class="tk-mastery-count">{{ Math.round(entry.ratio * 100) }}% · {{ t(`占${entry.weight}题`, `${entry.weight}問`) }}</span>
                </div>
                <p class="tk-note">{{ t('连续答对 2 次算掌握；已剔除 5 问免除，专攻問1〜問45。个数题、组合题与 45 题限时模考请在「45题模拟考」或「整题库」练习。', '2回連続正解で定着扱い（5問免除・問1〜問45対応）。個数問題・組合せ問題・110分模試は「45問模試」または「過去問演習」をご利用ください。') }}</p>
              </section>
            </template>
          </div>

          <div v-else-if="stage === 'run' && current" :key="`run-${round}`">
            <div class="tk-run-head">
              <button type="button" class="tk-ghost" @click="stage = 'home'">{{ t('退出', '終了') }}</button>
              <div class="tk-run-right">
                <span role="status">{{ sessionLabel() }} · {{ index + 1 }} / {{ queue.length }}<template v-if="practiceOnly"> · {{ t('重练', '再演習') }}</template></span>
                <div class="tk-lang-switch tk-lang-compact" role="group" :aria-label="t('切换显示语言', '言語切替')">
                  <button
                    v-for="item in LANG_MODES"
                    :key="item.value"
                    type="button"
                    :class="{ active: displayMode === item.value }"
                    @click="setDisplayMode(item.value)"
                  >
                    {{ item.label }}
                  </button>
                </div>
              </div>
            </div>
            <div class="tk-progress" aria-hidden="true">
              <span v-for="(card, order) in queue" :key="card.id" :class="[results[order], { current: order === index }]"></span>
            </div>
            <ExamGameHud exam-id="takken" compact />
            <Transition name="tk-swap" mode="out-in">
              <TakkenJudgeCard
                :key="current.id"
                :card="current"
                :question="currentQuestion"
                :choice="choice"
                :result="result"
                :is-last="index + 1 === queue.length"
                :is-transfer-card="transferCardIds.has(current.id)"
                :note="mistakeNotes[current.questionId]"
                :next-review="currentNextReview"
                :transfer-card-count="currentTransferCandidates.length"
                :transfer-injected="injectedFromQuestion.has(current.questionId)"
                @answer="answer"
                @guess="markGuess"
                @reason="saveReason"
                @inject-transfer="injectTransfer"
                @next="next"
              />
            </Transition>
            <p class="tk-keys">{{ t('键盘', 'キーボード') }}：← {{ both({ zh: '正确', ja: '正しい' }) }} · → {{ both({ zh: '错误', ja: '誤り' }) }} · {{ t('G 蒙对 · 回车下一张', 'G 勘で正解 · Enter 次へ') }}</p>
          </div>

          <div v-else key="summary">
            <TakkenSessionSummary
              :cards="queue"
              :results="results"
              :question-map="questionMap"
              :mistake-notes="mistakeNotes"
              @retry="run($event, () => t('错卡复刷', 'ミス肢リトライ'), true)"
              @transfer-drill="startTransferForTopics"
              @again="startToday"
              @home="stage = 'home'"
            />
          </div>
        </Transition>
      </div>
    </section>
  </div>
</template>
