<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { CircleCheck, CircleClose, Flag, Timer } from '@element-plus/icons-vue'
import ExamSubnav from '@/components/exam/ExamSubnav.vue'
import ExamGameHud from '@/components/exam/ExamGameHud.vue'
import ExamKnowledgeCapsule from '@/components/exam/ExamKnowledgeCapsule.vue'
import type { ExamBankData, ExamMockRecord, ExamQuestion, ManagedExamId } from '@/types/exam'
import type { TakkenAttemptMap, TakkenMistakeNotes } from '@/types/takken'
import {
  applyTakkenAnswer,
  buildExamAiPrompt,
  buildExamMockPaper,
  getExamBankSync,
  loadExamAttempts,
  loadExamBank,
  loadExamMockHistory,
  loadExamNotes,
  saveExamAttempts,
  saveExamMockRecord,
  saveExamNotes,
} from '@/utils/examEngine'
import { useExamGame } from '@/utils/examGame'
import { useTakkenDisplay } from '@/utils/takkenI18n'

const props = defineProps<{
  examId: ManagedExamId
}>()

const router = useRouter()
const { displayMode, isJaUi, t, both } = useTakkenDisplay()
const examGame = useExamGame()

const bank = ref<ExamBankData | null>(getExamBankSync(props.examId) ?? null)
const attempts = reactive<TakkenAttemptMap>({})
const notes = reactive<TakkenMistakeNotes>({})
const history = ref<ExamMockRecord[]>([])

async function init(id: ManagedExamId) {
  stopTimer()
  stage.value = 'setup'
  bank.value = getExamBankSync(id) ?? (await loadExamBank(id))
  for (const k of Object.keys(attempts)) delete attempts[k]
  Object.assign(attempts, loadExamAttempts(id))
  for (const k of Object.keys(notes)) delete notes[k]
  Object.assign(notes, loadExamNotes(id))
  history.value = loadExamMockHistory(id)
}

watch(() => props.examId, (id) => { void init(id) })
onMounted(() => { void init(props.examId) })

interface MockPreset {
  id: string
  label: { zh: string; ja: string }
  desc: { zh: string; ja: string }
  sectionIds?: string[]
  count: number
  minutes: number
  passingRatio: number
  focusWeak?: boolean
}

const presets = computed<MockPreset[]>(() => props.examId === 'fe'
  ? [
      {
        id: 'fe-a-20',
        label: { zh: '科目A 综合模拟（20 题）', ja: '科目A 総合模試（20問）' },
        desc: { zh: '覆盖技术、管理、战略三系，模拟 CBT 科目A 节奏（合格参考 60%）', ja: 'テクノロジ・マネジメント・ストラテジを網羅（合格目安 60%）' },
        sectionIds: ['fe-tech', 'fe-mgmt', 'fe-strat'],
        count: 20,
        minutes: 30,
        passingRatio: 0.6,
      },
      {
        id: 'fe-b-10',
        label: { zh: '科目B 算法与安全特训模考（10 题）', ja: '科目B アルゴリズム・セキュリティ模試（10問）' },
        desc: { zh: '专注伪代码追踪、排序树图算法与信息安全实战（合格参考 60%）', ja: '擬似言語トレースと情報セキュリティ実践に特化（合格目安 60%）' },
        sectionIds: ['fe-b'],
        count: 10,
        minutes: 45,
        passingRatio: 0.6,
      },
      {
        id: 'fe-weak',
        label: { zh: '薄弱狙击 · 错题加权综合模考（20 题）', ja: '弱点集中・総合模試（20問）' },
        desc: { zh: '优先抽取错题与未掌握考点，科目A + 科目B 混合检验', ja: '要復習論点を優先抽出し、科目A＋Bを横断チェック' },
        count: 20,
        minutes: 40,
        passingRatio: 0.6,
        focusWeak: true,
      },
    ]
  : [
      {
        id: 'boki-3-20',
        label: { zh: '日商簿记 3 级商业簿记模拟（20 题）', ja: '日商簿記3級 商業簿記模試（20問）' },
        desc: { zh: '覆盖 3 级日常处理、期末调整与试算表精算表（合格线 70%）', ja: '3級の期中取引・決算整理・試算表を網羅（合格ライン 70%）' },
        sectionIds: ['boki-3'],
        count: 20,
        minutes: 40,
        passingRatio: 0.7,
      },
      {
        id: 'boki-2-20',
        label: { zh: '日商簿记 2 级商业 + 工业综合模拟（20 题）', ja: '日商簿記2級 商業＋工業 総合模試（20問）' },
        desc: { zh: '商业簿记（有价证券、税效果、合并）与工业簿记（成本计算、差异、本量利）混合（合格线 70%）', ja: '2級商業（有価証券・税効果・連結）＋工業（原価計算・差異・CVP）（合格ライン 70%）' },
        sectionIds: ['boki-2-comm', 'boki-2-ind'],
        count: 20,
        minutes: 50,
        passingRatio: 0.7,
      },
      {
        id: 'boki-weak',
        label: { zh: '薄弱狙击 · 错题加权模考（15 题）', ja: '弱点集中・模擬試験（15問）' },
        desc: { zh: '优先抽取历史错题与高权重计算题，查漏补缺', ja: '過去のミス・重要計算論点を優先抽出して総仕上げ' },
        count: 15,
        minutes: 35,
        passingRatio: 0.7,
        focusWeak: true,
      },
    ])

type Stage = 'setup' | 'exam' | 'report'
const stage = ref<Stage>('setup')
const activePreset = ref<MockPreset | null>(null)
const timed = ref(true)
const paper = ref<ExamQuestion[]>([])
const currentIndex = ref(0)
const answers = reactive<Record<string, number>>({})
const flagged = reactive<Record<string, boolean>>({})
const remainingSec = ref(1800)
const elapsedSec = ref(0)
const paused = ref(false)
let timerHandle: number | null = null

const currentQuestion = computed(() => paper.value[currentIndex.value])
const answeredCount = computed(() => paper.value.filter((q) => answers[q.id] !== undefined).length)
const showJa = computed(() => displayMode.value === 'ja' || displayMode.value === 'bilingual')
const showZh = computed(() => displayMode.value === 'zh' || displayMode.value === 'bilingual')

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
      if (remainingSec.value <= 0) submitExam()
    }
  }, 1000)
}

function startExam(preset: MockPreset) {
  if (!bank.value) return
  const list = buildExamMockPaper(bank.value, attempts, {
    sectionIds: preset.sectionIds,
    count: preset.count,
    focusWeak: preset.focusWeak,
  })
  if (!list.length) {
    ElMessage.warning(t('当前题库不足，无法组卷', '問題数が不足しているため模試を作成できません'))
    return
  }
  activePreset.value = preset
  paper.value = list
  currentIndex.value = 0
  for (const k of Object.keys(answers)) delete answers[k]
  for (const k of Object.keys(flagged)) delete flagged[k]
  remainingSec.value = preset.minutes * 60
  elapsedSec.value = 0
  paused.value = false
  stage.value = 'exam'
  startTimer()
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

const lastRecord = ref<ExamMockRecord | null>(null)
const reviewFilter = ref<'wrong' | 'all'>('wrong')

function submitExam() {
  stopTimer()
  if (!activePreset.value) return
  const now = new Date()
  const bySection: Record<string, { correct: number; total: number }> = {}
  let score = 0
  const wrongQuestionIds: string[] = []

  for (const q of paper.value) {
    if (!bySection[q.sectionId]) bySection[q.sectionId] = { correct: 0, total: 0 }
    bySection[q.sectionId]!.total += 1
    const ok = answers[q.id] === q.correctIndex
    if (ok) {
      score += 1
      bySection[q.sectionId]!.correct += 1
    } else {
      wrongQuestionIds.push(q.id)
    }
    attempts[q.id] = applyTakkenAnswer(attempts[q.id], ok, now)
  }

  saveExamAttempts(props.examId, attempts)

  const record: ExamMockRecord = {
    id: `mock-${Date.now()}`,
    examId: props.examId,
    presetId: activePreset.value.id,
    labelZh: activePreset.value.label.zh,
    labelJa: activePreset.value.label.ja,
    takenAt: now.toISOString(),
    durationSec: elapsedSec.value,
    total: paper.value.length,
    score,
    passingRatio: activePreset.value.passingRatio,
    bySection,
    wrongQuestionIds,
  }
  history.value = saveExamMockRecord(props.examId, record)
  lastRecord.value = record
  examGame.recordMockCompletion(props.examId, score, paper.value.length)
  reviewFilter.value = wrongQuestionIds.length > 0 ? 'wrong' : 'all'
  stage.value = 'report'
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

const reportQuestions = computed(() => {
  if (!lastRecord.value) return []
  const wrongSet = new Set(lastRecord.value.wrongQuestionIds)
  return paper.value.filter((q) => (reviewFilter.value === 'wrong' ? wrongSet.has(q.id) : true))
})

function sectionLabel(sectionId: string): string {
  const sec = bank.value?.sections.find((s) => s.id === sectionId)
  return sec ? both(sec.shortLabel) : sectionId
}

function topicOf(q: ExamQuestion) {
  return bank.value?.coreTopics.find((c) => c.id === q.coreTopicId)
}

function tableOf(q: ExamQuestion) {
  if (!bank.value) return undefined
  return q.tableId
    ? bank.value.tables.find((tb) => tb.id === q.tableId)
    : bank.value.tables.find((tb) => tb.coreTopicId === q.coreTopicId)
}

function saveReason(questionId: string, reason: string) {
  notes[questionId] = { ...notes[questionId], reason }
  saveExamNotes(props.examId, notes)
}

async function copyWrongPrompt() {
  if (!lastRecord.value) return
  const wrongSet = new Set(lastRecord.value.wrongQuestionIds)
  const missed = paper.value.filter((q) => wrongSet.has(q.id))
  const prompt = buildExamAiPrompt(props.examId, missed, notes, isJaUi.value)
  if (!prompt) return
  try {
    await navigator.clipboard.writeText(prompt)
    ElMessage.success(t('已复制本次模考错题复盘 Prompt', '模試ミスの復習プロンプトをコピーしました'))
  } catch {
    ElMessage.error(t('复制失败，请检查剪贴板权限', 'コピーに失敗しました'))
  }
}

function goReinforce() {
  void router.push({ path: `/exam/${props.examId}`, query: { mode: 'reinforce' } })
}
</script>

<template>
  <div class="page-surface takken-page">
    <section class="section">
      <div class="container takken-shell tk-mock-shell">
        <ExamSubnav v-if="stage !== 'exam'" :exam-id="examId" />
        <ExamGameHud v-if="stage !== 'exam'" :exam-id="examId" compact />

        <template v-if="stage === 'setup'">
          <section class="tk-card tk-mock-setup">
            <div class="tk-mock-timer-row">
              <label class="tk-toggle-label">
                <input v-model="timed" type="checkbox">
                <span>{{ t('启用限时倒计时（取消则自由计时）', '制限時間タイマーを有効にする（オフで自由計測）') }}</span>
              </label>
            </div>

            <h2>{{ examId === 'fe' ? t('基本情报 FE · 模拟考试', '基本情報技術者（FE）· 模擬試験') : t('日商簿记 3级・2级 · 模拟考试', '日商簿記 3級・2級 · 模擬試験') }}</h2>
            <p class="tk-note">{{ t('交卷自动算分并获得经验值，所有错题自动写入每日强化与间隔复习队列。', '採点後に経験値を獲得でき、不正解問題は自動で毎日の弱点復習キューへ追加されます。') }}</p>

            <div class="tk-mock-years">
              <div v-for="preset in presets" :key="preset.id" class="tk-mock-year-card">
                <div>
                  <strong>{{ t(preset.label.zh, preset.label.ja) }}</strong>
                  <span>{{ t(preset.desc.zh, preset.desc.ja) }}</span>
                </div>
                <button type="button" class="tk-primary tk-sm" @click="startExam(preset)">
                  {{ t('开始模考', '開始する') }}
                </button>
              </div>
            </div>
          </section>

          <section v-if="history.length" class="tk-card tk-mock-history">
            <h2>{{ t(`历史模考成绩（最近 ${history.length} 次）`, `過去の模試履歴（直近 ${history.length} 回）`) }}</h2>
            <div class="tk-history-list">
              <div v-for="rec in history" :key="rec.id" class="tk-history-row">
                <div>
                  <strong>{{ t(rec.labelZh, rec.labelJa) }}</strong>
                  <span>{{ new Date(rec.takenAt).toLocaleDateString('sv-SE') }} · {{ t('用时', '所要時間') }} {{ formatClock(rec.durationSec) }}</span>
                </div>
                <div class="tk-history-score" :class="{ pass: rec.score / Math.max(1, rec.total) >= rec.passingRatio }">
                  <b>{{ rec.score }}</b> / {{ rec.total }}
                </div>
              </div>
            </div>
          </section>
        </template>

        <template v-else-if="stage === 'exam' && currentQuestion">
          <div class="tk-mock-topbar">
            <div class="tk-mock-topbar-left">
              <strong>{{ activePreset ? t(activePreset.label.zh, activePreset.label.ja) : '' }}</strong>
              <span>{{ t(`已答 ${answeredCount} / ${paper.length}`, `解答済 ${answeredCount} / ${paper.length}`) }}</span>
            </div>
            <div class="tk-mock-topbar-right">
              <span class="tk-clock" :class="{ warn: timed && remainingSec < 300 }">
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
                <span class="takken-tag">{{ t(`第 ${currentIndex + 1} 题`, `第 ${currentIndex + 1} 問`) }} · {{ sectionLabel(currentQuestion.sectionId) }}</span>
                <span class="takken-title">{{ currentQuestion.title }}</span>
                <button
                  type="button"
                  class="tk-flag-btn"
                  :class="{ active: !!flagged[currentQuestion.id] }"
                  @click="flagged[currentQuestion.id] = !flagged[currentQuestion.id]"
                >
                  <el-icon><Flag /></el-icon>
                  {{ flagged[currentQuestion.id] ? t('已标存疑', '要見直し済') : t('标记存疑', '見直しマーク') }}
                </button>
              </div>
              <div class="exam-stem-block">
                <p v-if="showJa" class="takken-stem" lang="ja">{{ currentQuestion.stemJa }}</p>
                <p v-if="showZh" class="exam-stem-zh">{{ currentQuestion.stemZh }}</p>
              </div>
              <pre v-if="currentQuestion.codeBlock" class="exam-code-block" lang="ja"><code>{{ currentQuestion.codeBlock }}</code></pre>
              <div class="takken-options">
                <button
                  v-for="(opt, optIdx) in currentQuestion.options"
                  :key="opt.label"
                  type="button"
                  class="takken-option"
                  :class="{ picked: answers[currentQuestion.id] === optIdx }"
                  @click="answers[currentQuestion.id] = optIdx"
                >
                  <span class="takken-option-mark">{{ opt.label }}</span>
                  <span class="takken-option-body">
                    <span v-if="showJa" class="exam-opt-ja" lang="ja">{{ opt.textJa }}</span>
                    <em v-if="showZh" class="exam-opt-zh">{{ opt.textZh }}</em>
                  </span>
                </button>
              </div>
              <div class="tk-mock-nav">
                <button type="button" class="tk-ghost" :disabled="currentIndex === 0" @click="currentIndex -= 1">{{ t('上一题', '前の問題') }}</button>
                <button v-if="currentIndex < paper.length - 1" type="button" class="tk-primary" @click="currentIndex += 1">{{ t('下一题', '次の問題') }}</button>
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
                  :class="{ current: idx === currentIndex, done: answers[q.id] !== undefined, flagged: !!flagged[q.id] }"
                  @click="currentIndex = idx"
                >
                  {{ idx + 1 }}
                </button>
              </div>
            </aside>
          </div>
        </template>

        <template v-else-if="stage === 'report' && lastRecord">
          <section class="tk-card tk-mock-report-head">
            <span class="eyebrow">{{ t(lastRecord.labelZh, lastRecord.labelJa) }}</span>
            <h1>
              {{ lastRecord.score }} <small>/ {{ lastRecord.total }}</small>
              <span class="tk-pass-badge" :class="lastRecord.score / Math.max(1, lastRecord.total) >= lastRecord.passingRatio ? 'pass' : 'fail'">
                {{
                  lastRecord.score / Math.max(1, lastRecord.total) >= lastRecord.passingRatio
                    ? t(`达到合格参考线（${Math.round(lastRecord.passingRatio * 100)}%）`, `合格基準クリア（${Math.round(lastRecord.passingRatio * 100)}%）`)
                    : t(`未达合格参考线（${Math.round(lastRecord.passingRatio * 100)}%）`, `合格基準（${Math.round(lastRecord.passingRatio * 100)}%）未満`)
                }}
              </span>
            </h1>
            <div class="exam-report-sections">
              <div v-for="(val, secId) in lastRecord.bySection" :key="secId" class="exam-report-sec-chip">
                <span>{{ sectionLabel(secId) }}</span>
                <strong>{{ val.correct }} / {{ val.total }}</strong>
              </div>
            </div>
            <div class="exam-summary-actions">
              <button v-if="lastRecord.wrongQuestionIds.length" type="button" class="tk-primary" @click="goReinforce">
                {{ t('立即强化本次错题', '今回のミスを強化する') }}
              </button>
              <button v-if="lastRecord.wrongQuestionIds.length" type="button" class="tk-ghost" @click="copyWrongPrompt">
                {{ t('复制错题给 AI 深度讲', 'AI質問用にコピー') }}
              </button>
              <button type="button" class="tk-ghost" @click="stage = 'setup'">{{ t('返回模考选择', '模試選択へ戻る') }}</button>
            </div>
          </section>

          <div class="filter-pills">
            <button type="button" :class="{ active: reviewFilter === 'wrong' }" @click="reviewFilter = 'wrong'">
              {{ t(`只看错题（${lastRecord.wrongQuestionIds.length}）`, `不正解のみ（${lastRecord.wrongQuestionIds.length}）`) }}
            </button>
            <button type="button" :class="{ active: reviewFilter === 'all' }" @click="reviewFilter = 'all'">
              {{ t(`全部题目（${paper.length}）`, `全問題（${paper.length}）`) }}
            </button>
          </div>

          <div class="exam-report-list">
            <article v-for="(q, idx) in reportQuestions" :key="q.id" class="takken-card">
              <div class="takken-card-head">
                <span class="takken-tag">{{ sectionLabel(q.sectionId) }} · #{{ idx + 1 }}</span>
                <span class="takken-title">{{ q.title }}</span>
                <span class="takken-feedback-title" :class="answers[q.id] === q.correctIndex ? 'correct' : 'wrong'">
                  <el-icon><CircleCheck v-if="answers[q.id] === q.correctIndex" /><CircleClose v-else /></el-icon>
                  {{ answers[q.id] === q.correctIndex ? t('正确', '正解') : t(`误选 ${answers[q.id] !== undefined ? q.options[answers[q.id]!]?.label : '未答'} · 正解 ${q.options[q.correctIndex]?.label}`, `誤答・正解 ${q.options[q.correctIndex]?.label}`) }}
                </span>
              </div>
              <p v-if="showJa" class="takken-stem" lang="ja">{{ q.stemJa }}</p>
              <p v-if="showZh" class="exam-stem-zh">{{ q.stemZh }}</p>
              <pre v-if="q.codeBlock" class="exam-code-block" lang="ja"><code>{{ q.codeBlock }}</code></pre>
              <ExamKnowledgeCapsule
                :item-key="q.id"
                :topic="topicOf(q)"
                :explain-zh="q.explainZh"
                :explain-ja="q.explainJa"
                :takeaway-zh="q.takeawayZh"
                :takeaway-ja="q.takeawayJa"
                :confusions-zh="q.confusionsZh"
                :confusions-ja="q.confusionsJa"
                :variants="q.variants"
                :table="tableOf(q)"
                :emphasize="answers[q.id] !== q.correctIndex"
                :note="notes[q.id]"
                @reason="saveReason(q.id, $event)"
              />
            </article>
          </div>
        </template>
      </div>
    </section>
  </div>
</template>
