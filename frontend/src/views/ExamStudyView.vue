<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowRight, CircleCheck, CircleClose } from '@element-plus/icons-vue'
import ExamSubnav from '@/components/exam/ExamSubnav.vue'
import ExamGameHud from '@/components/exam/ExamGameHud.vue'
import ExamKnowledgeCapsule from '@/components/exam/ExamKnowledgeCapsule.vue'
import type { ExamBankData, ExamQuestion, ManagedExamId } from '@/types/exam'
import type { TakkenAttemptMap, TakkenMistakeNotes } from '@/types/takken'
import {
  applyTakkenAnswer,
  buildExamAiPrompt,
  buildExamSession,
  computeExamTopicStats,
  findExamTransferQuestions,
  getExamBankSync,
  isDueToday,
  loadExamAttempts,
  loadExamBank,
  loadExamNotes,
  needsReview,
  saveExamAttempts,
  saveExamNotes,
  summarizeExamStats,
} from '@/utils/examEngine'
import { useExamGame } from '@/utils/examGame'
import { useTakkenDisplay, type TakkenDisplayMode } from '@/utils/takkenI18n'

const props = defineProps<{
  examId: ManagedExamId
}>()

const route = useRoute()
const { displayMode, isJaUi, setDisplayMode, t, both } = useTakkenDisplay()
const examGame = useExamGame()

const LANG_MODES = computed<{ value: TakkenDisplayMode; label: string }[]>(() => [
  { value: 'ja', label: '日本語' },
  { value: 'bilingual', label: t('双语', '併記') },
  { value: 'zh', label: '中文' },
])

const bank = ref<ExamBankData | null>(getExamBankSync(props.examId) ?? null)
const attempts = reactive<TakkenAttemptMap>({})
const notes = reactive<TakkenMistakeNotes>({})

function resetMap<T extends Record<string, unknown>>(target: T, nextData: T) {
  for (const k of Object.keys(target)) delete target[k]
  Object.assign(target, nextData)
}

async function initExam(id: ManagedExamId) {
  stage.value = 'home'
  selectedSection.value = null
  bank.value = getExamBankSync(id) ?? (await loadExamBank(id))
  resetMap(attempts, loadExamAttempts(id))
  resetMap(notes, loadExamNotes(id))
  const coreParam = typeof route.query.coreTopic === 'string' ? route.query.coreTopic : null
  const sectionParam = typeof route.query.section === 'string' ? route.query.section : null
  if (sectionParam && bank.value?.sections.some((s) => s.id === sectionParam)) {
    selectedSection.value = sectionParam
  }
  if (coreParam && bank.value?.coreTopics.some((c) => c.id === coreParam)) {
    startCoreTopic(coreParam)
  }
}

watch(() => props.examId, (id) => { void initExam(id) })

const examTitle = computed(() => props.examId === 'fe'
  ? {
      eyebrow: t('基本情报技术者（FE）· 科目A + 科目B 每日闭环', '基本情報技術者試験（FE）· 科目A＋科目B スマート演習'),
      headline: (n: number) => t(`${n} 道精选真题，约 ${Math.max(3, Math.round(n * 1.2))} 分钟`, `${n} 問の演習セット（目安 約 ${Math.max(3, Math.round(n * 1.2))} 分）`),
      lead: t('融合 IPA 令和5〜8年 公开题与 16 个核心考点，科目B 伪代码独立等宽排版，答错即弹核心法则、遮挡对比表与同考点举一反三加练。', 'IPA令和5〜8年度公開問題と16重要論点を収録。科目B擬似言語を見やすく表示し、誤答時は比較表・類題追加演習で即定着させます。'),
    }
  : {
      eyebrow: t('日商簿记（3级・2级）· 商业与工业簿记每日闭环', '日商簿記検定（3級・2級）· 商業・工業スマート演習'),
      headline: (n: number) => t(`${n} 道高频计算与综合题，约 ${Math.max(3, Math.round(n * 1.4))} 分钟`, `${n} 問の計算・総合セット（目安 約 ${Math.max(3, Math.round(n * 1.4))} 分）`),
      lead: t('覆盖 3 级商业簿记、2 级商业簿记与 2 级工业簿记，配合「分录特训」借贷交互练习，按 1→3→7→15→30 天间隔重复巩固。', '3級商業・2級商業・2級工業を網羅。「仕訳特訓」と連携し、1→3→7→15→30日の間隔反復で合格力を引き上げます。'),
    })

const selectedSection = ref<string | null>(null)
const dailyMode = ref<'smart' | 'reinforce'>(route.query.mode === 'reinforce' ? 'reinforce' : 'smart')
const SIZES = [10, 15, 25]
const size = ref(15)

const summary = computed(() => (bank.value ? summarizeExamStats(bank.value, attempts) : null))
const topicStats = computed(() => (bank.value ? computeExamTopicStats(bank.value, attempts) : []))
const urgentTopics = computed(() =>
  [...topicStats.value]
    .filter((s) => s.questionCount > 0)
    .sort((a, b) => b.urgencyScore - a.urgencyScore)
    .slice(0, 3),
)

const plan = computed(() => {
  if (!bank.value) return { questions: [], review: 0, weak: 0, fresh: 0 }
  return buildExamSession(bank.value, attempts, {
    sectionId: selectedSection.value,
    mode: dailyMode.value,
    size: size.value,
  })
})

const mix = computed(() => [
  { key: 'review', label: t('到期强化', '復習期限'), count: plan.value.review },
  { key: 'weak', label: t('薄弱狙击', '弱点強化'), count: plan.value.weak },
  { key: 'fresh', label: t('新题推进', '新規学習'), count: plan.value.fresh },
])

type Stage = 'home' | 'run' | 'summary'
const stage = ref<Stage>('home')
const sessionTitle = ref({ zh: '今日学习', ja: '今日の学習' })
const queue = ref<ExamQuestion[]>([])
const index = ref(0)
const pickedIndex = ref<number | null>(null)
const answeredMap = reactive<Record<number, { chosen: number; correct: boolean }>>({})
const transferIds = ref<Set<string>>(new Set())
const injectedFrom = ref<Set<string>>(new Set())

const current = computed(() => queue.value[index.value])
const currentAnswer = computed(() => answeredMap[index.value])
const currentTopic = computed(() =>
  bank.value && current.value ? bank.value.coreTopics.find((c) => c.id === current.value?.coreTopicId) : undefined,
)
const currentTable = computed(() => {
  if (!bank.value || !current.value) return undefined
  if (current.value.tableId) return bank.value.tables.find((tb) => tb.id === current.value?.tableId)
  return bank.value.tables.find((tb) => tb.coreTopicId === current.value?.coreTopicId)
})
const currentNextReview = computed(() => {
  const q = current.value
  if (!q) return undefined
  const due = attempts[q.id]?.nextReviewAt
  return due ? new Date(due).toLocaleDateString('sv-SE') : undefined
})
const transferCandidates = computed(() => {
  if (!bank.value || !current.value) return []
  const inQueue = new Set(queue.value.map((q) => q.id))
  return findExamTransferQuestions(current.value, bank.value, attempts, inQueue, 2)
})

const topRef = ref<HTMLElement | null>(null)
function scrollTop() {
  void nextTick(() => {
    const top = topRef.value?.getBoundingClientRect().top ?? 0
    if (top < 0) topRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  })
}

function startRun(list: ExamQuestion[], title: { zh: string; ja: string }) {
  if (!list.length) {
    ElMessage.info(t('当前筛选范围暂无题目', '該当する問題がありません'))
    return
  }
  queue.value = [...list]
  for (const k of Object.keys(answeredMap)) delete answeredMap[Number(k)]
  index.value = 0
  pickedIndex.value = null
  transferIds.value = new Set()
  injectedFrom.value = new Set()
  sessionTitle.value = title
  stage.value = 'run'
  scrollTop()
}

function startToday() {
  startRun(plan.value.questions, dailyMode.value === 'reinforce'
    ? { zh: '错题强化 · 举一反三', ja: '弱点強化・類題ドリル' }
    : { zh: '今日智能闭环', ja: '今日のスマート学習' })
}

function startCoreTopic(coreTopicId: string) {
  if (!bank.value) return
  const topic = bank.value.coreTopics.find((c) => c.id === coreTopicId)
  const topicPlan = buildExamSession(bank.value, attempts, { coreTopicId, mode: 'reinforce', size: 15 })
  if (!topicPlan.questions.length) {
    ElMessage.info(t('该考点当前主要在分录或知识梳理模块中训练', 'この論点は仕訳特訓または論点まとめで学習できます'))
    return
  }
  startRun(topicPlan.questions, {
    zh: `专项突破 · ${topic?.name ?? ''}`,
    ja: `論点特訓 · ${topic?.nameJa ?? ''}`,
  })
}

function submitAnswer() {
  const q = current.value
  if (!q || pickedIndex.value === null || currentAnswer.value) return
  const correct = pickedIndex.value === q.correctIndex
  const wasReviewOrTransfer = transferIds.value.has(q.id) || needsReview(attempts[q.id]) || isDueToday(attempts[q.id])
  answeredMap[index.value] = { chosen: pickedIndex.value, correct }
  attempts[q.id] = applyTakkenAnswer(attempts[q.id], correct)
  saveExamAttempts(props.examId, attempts)
  examGame.recordAnswer({ examId: props.examId, correct, wasReviewOrTransfer })
}

function saveReason(reason: string) {
  const q = current.value
  if (!q) return
  notes[q.id] = { ...notes[q.id], reason }
  saveExamNotes(props.examId, notes)
}

function injectTransfer() {
  const q = current.value
  const list = transferCandidates.value
  if (!q || !list.length || injectedFrom.value.has(q.id)) return
  queue.value.splice(index.value + 1, 0, ...list)
  for (const item of list) transferIds.value.add(item.id)
  injectedFrom.value.add(q.id)
  ElMessage.success(t(`已插队 ${list.length} 道同考点举一反三题，点「下一题」立刻验证`, `同論点の類題を ${list.length} 問追加しました。「次へ」で演習できます`))
}

function nextQuestion() {
  if (!currentAnswer.value) return
  if (index.value + 1 >= queue.value.length) {
    stage.value = 'summary'
  } else {
    index.value += 1
    pickedIndex.value = null
  }
  scrollTop()
}

const sessionStats = computed(() => {
  const total = queue.value.length
  let correct = 0
  const missed: ExamQuestion[] = []
  queue.value.forEach((q, idx) => {
    const res = answeredMap[idx]
    if (res?.correct) correct += 1
    else if (res) missed.push(q)
  })
  return { total, correct, missed, accuracy: total ? Math.round((correct / total) * 100) : 0 }
})

async function copySessionPrompt() {
  const prompt = buildExamAiPrompt(props.examId, sessionStats.value.missed, notes, isJaUi.value)
  if (!prompt) return
  try {
    await navigator.clipboard.writeText(prompt)
    ElMessage.success(t('已复制本次错题复盘 Prompt，可粘贴到 AI 深度讲解', '今回の復習プロンプトをコピーしました'))
  } catch {
    ElMessage.error(t('复制失败，请检查剪贴板权限', 'コピーに失敗しました'))
  }
}

const showJa = computed(() => displayMode.value === 'ja' || displayMode.value === 'bilingual')
const showZh = computed(() => displayMode.value === 'zh' || displayMode.value === 'bilingual')

function onKeydown(event: KeyboardEvent) {
  if (stage.value !== 'run' || !current.value || event.metaKey || event.ctrlKey || event.altKey) return
  const onControl = event.target instanceof HTMLElement && !!event.target.closest('button, summary, a, input, textarea')
  if (onControl) return
  if (!currentAnswer.value) {
    const num = Number(event.key)
    if (num >= 1 && num <= current.value.options.length) {
      pickedIndex.value = num - 1
    } else if (event.key === 'Enter' && pickedIndex.value !== null) {
      event.preventDefault()
      submitAnswer()
    }
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    nextQuestion()
  }
}

onMounted(() => {
  void initExam(props.examId)
  window.addEventListener('keydown', onKeydown)
})
onUnmounted(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div class="page-surface tk-page">
    <section class="section">
      <div ref="topRef" class="container takken-shell tk-shell">
        <Transition name="tk-stage" mode="out-in">
          <div v-if="stage === 'home'" key="home">
            <ExamSubnav :exam-id="examId" />
            <ExamGameHud :exam-id="examId" />

            <div v-if="!bank" class="takken-empty">
              <h3>{{ t('正在加载题库...', '問題データを読み込み中...') }}</h3>
            </div>

            <template v-else>
              <section class="tk-card tk-today">
                <div class="tk-today-top">
                  <span class="eyebrow">{{ examTitle.eyebrow }}</span>
                  <span class="tk-bank-pill">
                    {{
                      examId === 'boki'
                        ? t(`选择题 ${summary?.totalQuestions ?? 0} · 分录 ${summary?.totalJournals ?? 0}`, `選択 ${summary?.totalQuestions ?? 0} 問・仕訳 ${summary?.totalJournals ?? 0} 問`)
                        : t(`题库 ${summary?.totalQuestions ?? 0} 题 · ${bank.coreTopics.length} 考点`, `収録 ${summary?.totalQuestions ?? 0} 問・${bank.coreTopics.length} 論点`)
                    }}
                  </span>
                </div>
                <h1>{{ examTitle.headline(plan.questions.length) }}</h1>
                <p class="tk-lead">{{ examTitle.lead }}</p>

                <div v-if="examId === 'boki'" class="exam-boki-cta-strip">
                  <span>{{ t('推荐先练交互式借贷分录，再刷计算与财务报表选择题：', 'まずは借方・貸方を組み立てる対話式仕訳特訓がおすすめです：') }}</span>
                  <RouterLink to="/exam/boki/journal" class="tk-ghost tk-sm">
                    {{ t('前往交互式分录特训 →', '対話式仕訳特訓へ →') }}
                  </RouterLink>
                </div>

                <div class="exam-section-pills" role="group" :aria-label="t('按科目筛选', '科目フィルター')">
                  <button type="button" :class="{ active: selectedSection === null }" @click="selectedSection = null">
                    {{ t('全部范围', '全範囲') }}
                  </button>
                  <button
                    v-for="sec in bank.sections"
                    :key="sec.id"
                    type="button"
                    :class="{ active: selectedSection === sec.id }"
                    @click="selectedSection = sec.id"
                  >
                    {{ both(sec.shortLabel) }}
                  </button>
                </div>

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
                  <div class="tk-sizes" role="group" :aria-label="t('本次题数', '出題数')" :style="{ '--active': SIZES.indexOf(size) }">
                    <span class="tk-sizes-thumb" aria-hidden="true"></span>
                    <button v-for="option in SIZES" :key="option" type="button" :class="{ active: size === option }" :aria-pressed="size === option" @click="size = option">
                      {{ t(`${option} 题`, `${option} 問`) }}
                    </button>
                  </div>
                  <button type="button" class="tk-primary tk-start" @click="startToday">{{ t('开始今日训练', '今日の演習を開始') }}</button>
                </div>
              </section>

              <div class="tk-metrics tk-metrics-4">
                <div><strong>{{ summary?.dueCount ?? 0 }}</strong><span>{{ t('今日到期', '本日の復習期限') }}</span></div>
                <div><strong>{{ summary?.weakCount ?? 0 }}</strong><span>{{ t('待强化错题', '要復習問題') }}</span></div>
                <div><strong>{{ summary?.masteredCount ?? 0 }}</strong><span>{{ t('已掌握', '定着済') }}</span></div>
                <div><strong>{{ summary?.masteryPercent ?? 0 }}%</strong><span>{{ t('综合掌握度', '総合定着率') }}</span></div>
              </div>

              <section class="tk-card tk-urgent">
                <div class="tk-section-head">
                  <h2>{{ t('优先突破的 3 个高频考点', '優先攻略すべき重要論点 TOP 3') }}</h2>
                  <RouterLink :to="`/exam/${examId}/map`" class="text-link">
                    {{ t(`查看全部 ${bank.coreTopics.length} 个考点`, `全 ${bank.coreTopics.length} 論点マップを見る`) }}<el-icon><ArrowRight /></el-icon>
                  </RouterLink>
                </div>
                <div class="tk-urgent-list">
                  <div v-for="stat in urgentTopics" :key="stat.topic.id" class="tk-urgent-row">
                    <div class="tk-urgent-info">
                      <div class="tk-urgent-title">
                        <strong>{{ both({ zh: stat.topic.name, ja: stat.topic.nameJa }) }}</strong>
                        <span v-if="stat.section" class="tk-urgent-cat">{{ both(stat.section.shortLabel) }}</span>
                      </div>
                      <p>{{ both({ zh: stat.topic.summary, ja: stat.topic.summaryJa }) }}</p>
                      <div class="tk-urgent-meta">
                        <span v-if="stat.needsReviewUnits > 0" class="takken-weak-badge">{{ t(`待强化 ${stat.needsReviewUnits}`, `要復習 ${stat.needsReviewUnits}`) }}</span>
                        <span v-if="stat.dueTodayUnits > 0" class="takken-picker-badge priority">{{ t(`今日到期 ${stat.dueTodayUnits}`, `本日期限 ${stat.dueTodayUnits}`) }}</span>
                        <span>{{ t(`已掌握 ${Math.round(stat.masteryRatio * 100)}%（${stat.questionCount} 题）`, `定着率 ${Math.round(stat.masteryRatio * 100)}%（${stat.questionCount} 問）`) }}</span>
                      </div>
                    </div>
                    <button type="button" class="tk-ghost tk-sm" @click="startCoreTopic(stat.topic.id)">{{ t('专项突破', '論点特訓') }}</button>
                  </div>
                </div>
              </section>
            </template>
          </div>

          <div v-else-if="stage === 'run' && current" key="run">
            <div class="tk-run-head">
              <button type="button" class="tk-ghost" @click="stage = 'home'">{{ t('退出', '終了') }}</button>
              <div class="tk-run-right">
                <span role="status">{{ t(sessionTitle.zh, sessionTitle.ja) }} · {{ index + 1 }} / {{ queue.length }}</span>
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
              <span
                v-for="(q, order) in queue"
                :key="`${q.id}-${order}`"
                :class="[answeredMap[order] ? (answeredMap[order]?.correct ? 'ok' : 'wrong') : '', { current: order === index }]"
              ></span>
            </div>

            <ExamGameHud :exam-id="examId" compact />

            <div class="takken-card" :class="{ 'is-right': currentAnswer?.correct, 'is-wrong': currentAnswer && !currentAnswer.correct }">
              <div class="takken-card-head">
                <span v-if="currentTopic" class="takken-tag">{{ both({ zh: currentTopic.name, ja: currentTopic.nameJa }) }}</span>
                <span class="takken-title">{{ current.title }}</span>
                <span v-if="transferIds.has(current.id)" class="takken-picker-badge priority">{{ t('举一反三加练', '類題特訓') }}</span>
              </div>

              <div class="exam-stem-block">
                <p v-if="showJa" class="takken-stem" lang="ja">{{ current.stemJa }}</p>
                <p v-if="showZh" class="exam-stem-zh">{{ current.stemZh }}</p>
              </div>

              <pre v-if="current.codeBlock" class="exam-code-block" lang="ja"><code>{{ current.codeBlock }}</code></pre>

              <div class="takken-options">
                <button
                  v-for="(opt, optIdx) in current.options"
                  :key="opt.label"
                  type="button"
                  class="takken-option"
                  :class="{
                    picked: !currentAnswer && pickedIndex === optIdx,
                    correct: currentAnswer && optIdx === current.correctIndex,
                    wrong: currentAnswer && currentAnswer.chosen === optIdx && optIdx !== current.correctIndex,
                    dim: currentAnswer && optIdx !== current.correctIndex && currentAnswer.chosen !== optIdx,
                  }"
                  :disabled="!!currentAnswer"
                  @click="pickedIndex = optIdx"
                >
                  <span class="takken-option-mark">{{ opt.label }}</span>
                  <span class="takken-option-body">
                    <span v-if="showJa" class="exam-opt-ja" lang="ja">{{ opt.textJa }}</span>
                    <em v-if="showZh" class="exam-opt-zh">{{ opt.textZh }}</em>
                  </span>
                </button>
              </div>

              <div v-if="!currentAnswer" class="takken-flip">
                <button type="button" class="tk-primary" :disabled="pickedIndex === null" @click="submitAnswer">
                  {{ t('确认作答', '解答を確認する') }}
                </button>
                <span v-if="pickedIndex === null" class="tk-note">{{ t('先选一个选项，再提交核对', '選択肢を選んでから確認してください') }}</span>
              </div>

              <div v-else class="takken-feedback" :class="currentAnswer.correct ? 'correct' : 'wrong'" aria-live="polite">
                <div class="takken-feedback-title" :class="currentAnswer.correct ? 'correct' : 'wrong'">
                  <el-icon><CircleCheck v-if="currentAnswer.correct" /><CircleClose v-else /></el-icon>
                  {{ currentAnswer.correct ? t('答对了', '正解') : t('答错了', '不正解') }}
                  <span class="exam-ans-chip">{{ t('正确答案', '正解') }}：{{ current.options[current.correctIndex]?.label }}</span>
                </div>

                <ExamKnowledgeCapsule
                  :item-key="current.id"
                  :topic="currentTopic"
                  :explain-zh="current.explainZh"
                  :explain-ja="current.explainJa"
                  :takeaway-zh="current.takeawayZh"
                  :takeaway-ja="current.takeawayJa"
                  :confusions-zh="current.confusionsZh"
                  :confusions-ja="current.confusionsJa"
                  :variants="current.variants"
                  :table="currentTable"
                  :emphasize="!currentAnswer.correct"
                  :note="notes[current.id]"
                  :next-review="currentNextReview"
                  :transfer-count="transferCandidates.length"
                  :transfer-injected="injectedFrom.has(current.id)"
                  @reason="saveReason"
                  @inject-transfer="injectTransfer"
                />

                <div class="exam-next-row">
                  <button type="button" class="tk-primary" @click="nextQuestion">
                    {{ index + 1 >= queue.length ? t('查看本次总结', '結果を見る') : t('下一题', '次の問題へ') }}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div v-else key="summary" class="tk-card exam-summary-card">
            <span class="eyebrow">{{ t('本轮训练完成', 'セッション完了') }}</span>
            <h1>{{ t(`答对 ${sessionStats.correct} / ${sessionStats.total} 题（正确率 ${sessionStats.accuracy}%）`, `正解 ${sessionStats.correct} / ${sessionStats.total} 問（正答率 ${sessionStats.accuracy}%）`) }}</h1>
            <p class="tk-lead">
              {{
                sessionStats.missed.length
                  ? t(`有 ${sessionStats.missed.length} 道错题已自动加入 1 天后间隔复习队列，可趁热再刷一遍或复制给 AI 深度答疑。`, `${sessionStats.missed.length} 問の不正解を自動で復習キューへ登録しました。今すぐ再演習またはAI復習できます。`)
                  : t('本轮全对！所有题目已按间隔记忆推后复习时间。', '全問正解です！間隔反復スケジュールを更新しました。')
              }}
            </p>
            <div class="exam-summary-actions">
              <button
                v-if="sessionStats.missed.length"
                type="button"
                class="tk-primary"
                @click="startRun(sessionStats.missed, { zh: '错题复刷', ja: 'ミス問題リトライ' })"
              >
                {{ t(`重刷本次 ${sessionStats.missed.length} 道错题`, `ミス ${sessionStats.missed.length} 問をリトライ`) }}
              </button>
              <button v-if="sessionStats.missed.length" type="button" class="tk-ghost" @click="copySessionPrompt">
                {{ t('复制错题给 AI 深度讲', 'AI質問用にコピー') }}
              </button>
              <button type="button" class="tk-ghost" @click="startToday">{{ t('再来一轮', 'もう1セット') }}</button>
              <button type="button" class="tk-ghost" @click="stage = 'home'">{{ t('返回概览', 'ホームへ戻る') }}</button>
            </div>
          </div>
        </Transition>
      </div>
    </section>
  </div>
</template>
