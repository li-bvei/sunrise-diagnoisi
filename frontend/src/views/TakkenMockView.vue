<script setup lang="ts">
import { computed, onUnmounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { CircleCheck, CircleClose, Flag, Timer } from '@element-plus/icons-vue'
import TakkenSubnav from '@/components/takken/TakkenSubnav.vue'
import TakkenExplainList from '@/components/takken/TakkenExplainList.vue'
import TakkenKnowledgeCapsule from '@/components/takken/TakkenKnowledgeCapsule.vue'
import ExamGameHud from '@/components/exam/ExamGameHud.vue'
import { useExamGame } from '@/utils/examGame'
import { TAKKEN_QUESTIONS, acceptedOptionIds, isAcceptedAnswer, splitTakkenExplain } from '@/utils/takkenQuestionModel'
import { TAKKEN_CATEGORY_ORDER, classifyTakkenTag } from '@/utils/takkenCategories'
import { buildMockExamPaper, listOfficialExamYears, type OfficialExamYear } from '@/utils/takkenSession'
import { buildAiReviewPrompt, resolveCoreTopic } from '@/utils/takkenKnowledge'
import { takkenReviewCard } from '@/utils/takkenReviewCards'
import { mockExamNames, useTakkenDisplay } from '@/utils/takkenI18n'
import {
  appendTakkenDailyLog,
  applyTakkenAnswer,
  loadTakkenAttempts,
  loadTakkenMistakeNotes,
  loadTakkenMockHistory,
  saveTakkenAttempts,
  saveTakkenMistakeNotes,
  saveTakkenMockRecord,
} from '@/utils/takkenStorage'
import type { TakkenMistakeNotes, TakkenMockExamRecord, TakkenQuestion } from '@/types/takken'

const router = useRouter()
const { displayMode, isJaUi, t, both, categoryLabel, topicName, optionName } = useTakkenDisplay()
const examGame = useExamGame()

const questions = TAKKEN_QUESTIONS
const officialYears = computed(() => listOfficialExamYears(questions))
const history = ref<TakkenMockExamRecord[]>(loadTakkenMockHistory())
const attempts = reactive(loadTakkenAttempts())
const mistakeNotes = reactive<TakkenMistakeNotes>(loadTakkenMistakeNotes())

type Stage = 'setup' | 'exam' | 'report'
const stage = ref<Stage>('setup')
const examLabel = ref('')
/** null: no 45-question pass mark was published for that sitting, so the result isn't judged. */
const examPassingScore = ref<number | null>(30)
const timed = ref(true)
const paper = ref<TakkenQuestion[]>([])
const currentIndex = ref(0)
const answers = reactive<Record<string, string>>({})
const flagged = reactive<Record<string, boolean>>({})
const remainingSec = ref(110 * 60)
const elapsedSec = ref(0)
const paused = ref(false)
let timerHandle: number | null = null

const currentQuestion = computed(() => paper.value[currentIndex.value])
const answeredCount = computed(() => paper.value.filter((q) => !!answers[q.id]).length)

function formatClock(totalSec: number): string {
  const s = Math.max(0, totalSec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
    : `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

function stopTimer() {
  if (timerHandle !== null) {
    window.clearInterval(timerHandle)
    timerHandle = null
  }
}
onUnmounted(stopTimer)

function startTimer() {
  stopTimer()
  timerHandle = window.setInterval(() => {
    if (paused.value || stage.value !== 'exam') return
    elapsedSec.value += 1
    if (timed.value) {
      remainingSec.value -= 1
      if (remainingSec.value <= 0) {
        submitExam()
      }
    }
  }, 1000)
}

function startExam(
  mode: { type: 'era'; era: string; passingScore: number | null } | { type: 'weighted'; focusWeak: boolean },
) {
  const list = buildMockExamPaper(
    questions,
    mode.type === 'era' ? { type: 'era', era: mode.era } : { type: 'weighted', focusWeak: mode.focusWeak },
    attempts,
  )
  if (!list.length) {
    ElMessage.warning(t('当前题库不足，无法生成试卷', '問題数が不足しているため模試を作成できません'))
    return
  }
  paper.value = list
  // Saved with the result, so always in one language; mockExamNames turns it into the current one.
  examLabel.value =
    mode.type === 'era'
      ? `${mode.era} 官方全真模拟（${list.length}题）`
      : mode.focusWeak
        ? `智能弱项模拟考（${list.length}题）`
        : `官方考纲权重模拟考（${list.length}题）`
  examPassingScore.value = mode.type === 'era' ? mode.passingScore : 30
  currentIndex.value = 0
  for (const k of Object.keys(answers)) delete answers[k]
  for (const k of Object.keys(flagged)) delete flagged[k]
  remainingSec.value = Math.round((list.length / 45) * 110 * 60)
  elapsedSec.value = 0
  paused.value = false
  stage.value = 'exam'
  startTimer()
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function selectOption(optionId: string) {
  const q = currentQuestion.value
  if (!q) return
  answers[q.id] = optionId
}

function toggleFlag() {
  const q = currentQuestion.value
  if (!q) return
  flagged[q.id] = !flagged[q.id]
}

const lastRecord = ref<TakkenMockExamRecord | null>(null)
const reviewFilter = ref<'wrong' | 'flagged' | 'all'>('wrong')

function submitExam() {
  stopTimer()
  const now = new Date()
  const byCategory: Record<string, { correct: number; total: number }> = {}
  for (const cat of TAKKEN_CATEGORY_ORDER) byCategory[cat] = { correct: 0, total: 0 }

  let score = 0
  const wrongQuestionIds: string[] = []
  const flaggedQuestionIds: string[] = []

  for (const q of paper.value) {
    const cat = classifyTakkenTag(q.tag)
    if (!byCategory[cat]) byCategory[cat] = { correct: 0, total: 0 }
    byCategory[cat].total += 1
    const picked = answers[q.id]
    const ok = isAcceptedAnswer(q, picked)
    if (ok) {
      score += 1
      byCategory[cat].correct += 1
    } else {
      wrongQuestionIds.push(q.id)
      const pickedIdx = q.options.findIndex((o) => o.id === picked)
      if (pickedIdx >= 0) {
        mistakeNotes[q.id] = { ...mistakeNotes[q.id], wrongChoice: pickedIdx + 1 }
      }
    }
    if (flagged[q.id]) flaggedQuestionIds.push(q.id)

    attempts[q.id] = applyTakkenAnswer(attempts[q.id], ok, now)
    const core = resolveCoreTopic(q.tag, q.title, q.stem)
    appendTakkenDailyLog({
      itemId: q.id,
      questionId: q.id,
      coreTopicId: core.id,
      kind: 'mock',
      result: ok ? 'correct' : 'wrong',
      at: now.toISOString(),
    })
  }

  saveTakkenAttempts(attempts)
  saveTakkenMistakeNotes(mistakeNotes)

  const record: TakkenMockExamRecord = {
    id: `mock-${Date.now()}`,
    label: examLabel.value,
    takenAt: now.toISOString(),
    durationSec: elapsedSec.value,
    total: paper.value.length,
    score,
    byCategory,
    wrongQuestionIds,
    flaggedQuestionIds,
  }
  history.value = saveTakkenMockRecord(record)
  lastRecord.value = record
  examGame.recordMockCompletion('takken', score, paper.value.length)
  reviewFilter.value = wrongQuestionIds.length > 0 ? 'wrong' : 'all'
  stage.value = 'report'
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function yearSummary({ count, passingScore, passingScoreOf50 }: OfficialExamYear): string {
  return passingScore === null
    ? t(`${count} 题 · 当年只公布了 50 题的合格线 ${passingScoreOf50} / 50`, `${count} 問・公表された合格基準は50問中 ${passingScoreOf50} 問のみ`)
    : t(`${count} 题 · 当年免除者合格线 ${passingScore} / 45`, `${count} 問・合格基準 ${passingScore} / 45`)
}

/** Judged by the pass mark of the sitting it was taken from; the smart papers use 30. */
function historyPassed(record: TakkenMockExamRecord): boolean {
  const year = officialYears.value.find(({ era }) => record.label.startsWith(`${era} `))
  const pass = year ? year.passingScore : 30
  return pass !== null && record.score >= pass
}

const passBadge = computed(() => {
  const pass = examPassingScore.value
  if (!lastRecord.value) return null
  if (pass === null) return { state: '', text: t('当年没有公布 45 题的合格线，不作判定', '45問の合格基準は未公表のため判定なし') }
  const gap = pass - lastRecord.value.score
  return gap <= 0
    ? { state: 'pass', text: t(`达到参考合格线（${pass}分）`, `合格基準クリア（${pass}点）`) }
    : { state: 'fail', text: t(`距参考合格线（${pass}分）差 ${gap} 分`, `合格基準（${pass}点）まであと ${gap} 点`) }
})

const correctOptionNames = (q: TakkenQuestion) =>
  acceptedOptionIds(q).map((id) => optionName(q.options.findIndex((o) => o.id === id) + 1)).join(t(' 或 ', ' 又は '))

const reportQuestions = computed(() => {
  if (!lastRecord.value) return []
  const wrongSet = new Set(lastRecord.value.wrongQuestionIds)
  const flagSet = new Set(lastRecord.value.flaggedQuestionIds)
  return paper.value.filter((q) => {
    if (reviewFilter.value === 'wrong') return wrongSet.has(q.id)
    if (reviewFilter.value === 'flagged') return flagSet.has(q.id)
    return true
  })
})

function saveReason(questionId: string, reason: string) {
  mistakeNotes[questionId] = { ...mistakeNotes[questionId], reason }
  saveTakkenMistakeNotes(mistakeNotes)
}

async function copyWrongPrompt() {
  if (!lastRecord.value) return
  const wrongSet = new Set(lastRecord.value.wrongQuestionIds)
  const missed = paper.value.filter((q) => wrongSet.has(q.id))
  const prompt = buildAiReviewPrompt(missed, mistakeNotes, takkenReviewCard, isJaUi.value)
  if (!prompt) return
  try {
    await navigator.clipboard.writeText(prompt)
    ElMessage.success(t('已复制本次模考错题复盘 Prompt，可直接粘贴给 AI 深度答疑', '模試ミスの復習プロンプトをコピーしました'))
  } catch {
    ElMessage.error(t('复制失败，请检查剪贴板权限', 'コピーに失敗しました'))
  }
}

function reinforceNow() {
  void router.push({ path: '/tools/takken', query: { mode: 'reinforce' } })
}
</script>

<template>
  <div class="page-surface takken-page">
    <section class="page-hero compact takken-hero">
      <div class="container takken-hero-inner">
        <div class="takken-hero-text">
          <span class="eyebrow">{{ t('宅建 45 题全真模拟（5问免除版）', '宅建 45 問模擬試験（5問免除対応）') }}</span>
          <h1>{{ t('真题套卷 & 考纲权重模考', '年度別本試験 ＆ 出題比率スマート模試') }}</h1>
        </div>
        <div class="takken-hero-actions">
          <span class="takken-hero-status">{{ t('交卷后自动算分，所有错题同步写入每日强化与举一反三队列', '採点後、不正解問題は自動で毎日の復習・類題キューに連携されます') }}</span>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container takken-shell tk-mock-shell">
        <TakkenSubnav v-if="stage !== 'exam'" />
        <ExamGameHud v-if="stage !== 'exam'" exam-id="takken" compact />

        <!-- SETUP STAGE -->
        <template v-if="stage === 'setup'">
          <section class="tk-card tk-mock-setup">
            <div class="tk-mock-timer-row">
              <label class="tk-toggle-label">
                <input v-model="timed" type="checkbox">
                <span>{{ t('启用 110 分钟正式考试倒计时（登録講習修了者・5问免除官方时长，取消则不限时）', '110分タイマーを有効にする（登録講習修了者・5問免除の本試験時間）') }}</span>
              </label>
            </div>

            <h2>{{ t('按年份刷完整官方真题套卷（問1〜問45）', '年度別 公式過去問セット（問1〜問45）') }}</h2>
            <p class="tk-note">{{ t('来源于日本官方 RETIO（不動産適正取引推進機構）公开过去问，已剔除免除的 5 问，合格线采用官方「登録講習修了者」基准（45题制）。', '不動産適正取引推進機構（RETIO）公表の本試験問題。問46〜50を除外し、登録講習修了者の合格基準点（45問中）で判定します。') }}</p>
            <div class="tk-mock-years">
              <div v-for="item in officialYears" :key="item.era" class="tk-mock-year-card">
                <div>
                  <strong>{{ item.era }}</strong>
                  <span>{{ yearSummary(item) }}</span>
                </div>
                <button
                  type="button"
                  class="tk-primary tk-sm"
                  @click="startExam({ type: 'era', era: item.era, passingScore: item.passingScore })"
                >
                  {{ t('开始模考', '開始する') }}
                </button>
              </div>
            </div>

            <h2 class="tk-mock-subhead">{{ t('智能组卷 45 题模考', '出題比率どおり 45 問スマート模試') }}</h2>
            <p class="tk-note">{{ t('严格按 5 问免除官方出题权重抽取：权利关系 14 + 法令 8 + 税 3 + 宅建业法 20 = 45 题。', '本試験の出題数どおりに自動抽出：権利関係14・法令8・税3・宅建業法20＝計45問。') }}</p>
            <div class="tk-mock-smart-row">
              <button type="button" class="tk-primary" @click="startExam({ type: 'weighted', focusWeak: false })">
                {{ t('新题优先 · 智能 45 题模考', '未演習優先・45問模試') }}
              </button>
              <button type="button" class="tk-ghost" @click="startExam({ type: 'weighted', focusWeak: true })">
                {{ t('薄弱狙击 · 错题加权 45 题模考', '弱点集中・45問模試') }}
              </button>
            </div>
          </section>

          <section v-if="history.length" class="tk-card tk-mock-history">
            <h2>{{ t(`历史模考成绩（最近 ${history.length} 次）`, `過去の模試履歴（直近 ${history.length} 回）`) }}</h2>
            <div class="tk-history-list">
              <div v-for="rec in history" :key="rec.id" class="tk-history-row">
                <div>
                  <strong>{{ both(mockExamNames(rec.label)) }}</strong>
                  <span>{{ new Date(rec.takenAt).toLocaleDateString('sv-SE') }} · {{ t('用时', '所要時間') }} {{ formatClock(rec.durationSec) }}</span>
                </div>
                <div class="tk-history-score" :class="{ pass: historyPassed(rec) }">
                  <b>{{ rec.score }}</b> / {{ rec.total }}
                </div>
              </div>
            </div>
          </section>
        </template>

        <!-- EXAM STAGE -->
        <template v-else-if="stage === 'exam' && currentQuestion">
          <div class="tk-mock-topbar">
            <div class="tk-mock-topbar-left">
              <strong>{{ both(mockExamNames(examLabel)) }}</strong>
              <span>{{ t(`已答 ${answeredCount} / ${paper.length}`, `解答済 ${answeredCount} / ${paper.length}`) }}</span>
            </div>
            <div class="tk-mock-topbar-right">
              <span class="tk-clock" :class="{ warn: timed && remainingSec < 600 }">
                <el-icon><Timer /></el-icon>
                {{ timed ? formatClock(remainingSec) : formatClock(elapsedSec) }}
              </span>
              <button type="button" class="tk-ghost tk-sm" @click="paused = !paused">{{ paused ? t('继续', '再開') : t('暂停', '一時停止') }}</button>
              <button type="button" class="tk-primary tk-sm" @click="submitExam">{{ t('交卷算分', '採点する') }}</button>
            </div>
          </div>

          <div class="tk-mock-layout">
            <div class="takken-card tk-mock-question">
              <div class="takken-card-head">
                <span class="takken-tag">{{ t(`第 ${currentIndex + 1} 题`, `第 ${currentIndex + 1} 問`) }} · {{ categoryLabel(classifyTakkenTag(currentQuestion.tag)) }}</span>
                <span class="takken-title">{{ currentQuestion.title }}</span>
                <button
                  type="button"
                  class="tk-flag-btn"
                  :class="{ active: !!flagged[currentQuestion.id] }"
                  @click="toggleFlag"
                >
                  <el-icon><Flag /></el-icon>
                  {{ flagged[currentQuestion.id] ? t('已标存疑', '要見直し済') : t('标记存疑', '見直しマーク') }}
                </button>
              </div>
              <p class="takken-stem" lang="ja">{{ currentQuestion.stem }}</p>
              <div class="takken-options">
                <button
                  v-for="(option, optIdx) in currentQuestion.options"
                  :key="option.id"
                  type="button"
                  class="takken-option"
                  :class="{ picked: answers[currentQuestion.id] === option.id }"
                  @click="selectOption(option.id)"
                >
                  <span class="takken-option-mark">{{ optIdx + 1 }}</span>
                  <span class="takken-option-body" lang="ja">{{ option.text }}</span>
                </button>
              </div>
              <div class="tk-mock-nav">
                <button type="button" class="tk-ghost" :disabled="currentIndex === 0" @click="currentIndex -= 1">{{ t('上一题', '前の問題') }}</button>
                <button
                  v-if="currentIndex < paper.length - 1"
                  type="button"
                  class="tk-primary"
                  @click="currentIndex += 1"
                >
                  {{ t('下一题', '次の問題') }}
                </button>
                <button v-else type="button" class="tk-primary" @click="submitExam">{{ t('完成并交卷', '解答を終了して採点') }}</button>
              </div>
            </div>

            <aside class="tk-card tk-mock-sheet">
              <h3>{{ t('答题卡', '解答一覧') }}</h3>
              <div class="tk-sheet-grid">
                <button
                  v-for="(q, idx) in paper"
                  :key="q.id"
                  type="button"
                  class="tk-sheet-cell"
                  :class="{
                    current: idx === currentIndex,
                    answered: !!answers[q.id],
                    flagged: !!flagged[q.id],
                  }"
                  @click="currentIndex = idx"
                >
                  {{ idx + 1 }}
                </button>
              </div>
              <p class="tk-note">{{ t('深色=已作答 · 黄点=存疑题', '濃色＝解答済 ・ 黄点＝見直し') }}</p>
            </aside>
          </div>
        </template>

        <!-- REPORT STAGE -->
        <template v-else-if="stage === 'report' && lastRecord">
          <section class="tk-card tk-mock-report">
            <span class="eyebrow">{{ both(mockExamNames(lastRecord.label)) }}</span>
            <div class="tk-report-score">
              <strong>{{ lastRecord.score }}</strong>
              <span>/ {{ lastRecord.total }} {{ t('分', '点') }}</span>
              <span v-if="passBadge" class="tk-pass-badge" :class="passBadge.state">{{ passBadge.text }}</span>
            </div>
            <p class="tk-note">
              {{ t(`用时 ${formatClock(lastRecord.durationSec)} · 共错 ${lastRecord.wrongQuestionIds.length} 题（已全部自动写入每日间隔强化队列）`, `所要時間 ${formatClock(lastRecord.durationSec)} ・ 不正解 ${lastRecord.wrongQuestionIds.length} 問（自動で復習キューに追加済み）`) }}
            </p>

            <div class="tk-mastery">
              <div v-for="(cat, order) in TAKKEN_CATEGORY_ORDER" :key="cat" class="tk-mastery-row">
                <span>{{ categoryLabel(cat) }}</span>
                <div class="tk-meter">
                  <i
                    :style="{
                      '--ratio': (lastRecord.byCategory[cat]?.total ?? 0) > 0
                        ? (lastRecord.byCategory[cat]?.correct ?? 0) / (lastRecord.byCategory[cat]?.total ?? 1)
                        : 0,
                      '--i': order,
                    }"
                  ></i>
                </div>
                <span class="tk-mastery-count">
                  {{ lastRecord.byCategory[cat]?.correct ?? 0 }} / {{ lastRecord.byCategory[cat]?.total ?? 0 }}
                </span>
              </div>
            </div>

            <div class="tk-summary-actions">
              <button v-if="lastRecord.wrongQuestionIds.length" type="button" class="tk-primary" @click="reinforceNow">
                {{ t('立刻用判断卡强化本次错题', '今回のミスを肢別カードで即復習') }}
              </button>
              <button v-if="lastRecord.wrongQuestionIds.length" type="button" class="tk-ghost" @click="copyWrongPrompt">
                {{ t('复制本次错题给 AI 深度追问', 'AI復習プロンプトをコピー') }}
              </button>
              <button type="button" class="tk-ghost" @click="stage = 'setup'">{{ t('返回模考列表', '模試一覧に戻る') }}</button>
            </div>
          </section>

          <div class="filter-bar takken-mode-bar">
            <div class="filter-pills">
              <button type="button" :class="{ active: reviewFilter === 'wrong' }" @click="reviewFilter = 'wrong'">
                {{ t(`只看错题（${lastRecord.wrongQuestionIds.length}）`, `不正解のみ（${lastRecord.wrongQuestionIds.length}）`) }}
              </button>
              <button type="button" :class="{ active: reviewFilter === 'flagged' }" @click="reviewFilter = 'flagged'">
                {{ t(`存疑题（${lastRecord.flaggedQuestionIds.length}）`, `見直し（${lastRecord.flaggedQuestionIds.length}）`) }}
              </button>
              <button type="button" :class="{ active: reviewFilter === 'all' }" @click="reviewFilter = 'all'">
                {{ t(`全部题目（${paper.length}）`, `全問題（${paper.length}）`) }}
              </button>
            </div>
          </div>

          <div class="tk-report-list">
            <article v-for="q in reportQuestions" :key="q.id" class="takken-card">
              <div class="takken-card-head">
                <span class="takken-tag">{{ topicName(resolveCoreTopic(q.tag, q.title, q.stem)) }}</span>
                <span class="takken-title">{{ q.title }}</span>
                <span
                  class="takken-option-flag"
                  :class="isAcceptedAnswer(q, answers[q.id]) ? 'correct' : 'wrong'"
                >
                  <el-icon><CircleCheck v-if="isAcceptedAnswer(q, answers[q.id])" /><CircleClose v-else /></el-icon>
                  {{ isAcceptedAnswer(q, answers[q.id]) ? t('正确', '正解') : t('错误', '不正解') }}
                </span>
              </div>
              <p class="takken-stem" lang="ja">{{ q.stem }}</p>
              <div class="takken-feedback-summary">
                <span>{{ t('你的选择', 'あなたの解答') }}：<strong>{{ answers[q.id] ? optionName(q.options.findIndex(o => o.id === answers[q.id]) + 1) : t('未作答', '未解答') }}</strong></span>
                <span>{{ t('正确答案', '正解') }}：<strong>{{ correctOptionNames(q) }}</strong></span>
              </div>
              <TakkenKnowledgeCapsule
                :question="q"
                :emphasize="!isAcceptedAnswer(q, answers[q.id])"
                :note="mistakeNotes[q.id]"
                @reason="saveReason(q.id, $event)"
              />
              <details class="takken-original" :open="true">
                <summary>{{ displayMode === 'bilingual' ? t('展开完整中日双语解析', '日中併記の解説を見る') : t('展开完整解析', '詳しい解説を見る') }}</summary>
                <TakkenExplainList :parts="splitTakkenExplain(q.explain)" :reset-key="q.id" />
              </details>
            </article>
          </div>
        </template>
      </div>
    </section>
  </div>
</template>
