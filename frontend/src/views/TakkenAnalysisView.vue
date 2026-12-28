<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowRight, Delete, UploadFilled } from '@element-plus/icons-vue'
import TakkenSubnav from '@/components/takken/TakkenSubnav.vue'
import { TAKKEN_QUESTIONS } from '@/utils/takkenQuestionModel'
import type { TakkenAttemptMap, TakkenPracticeMode, TakkenUploadPayload } from '@/types/takken'
import { clearTakkenUpload, isMastered, isUnpracticed, loadTakkenAttempts, loadTakkenExamDate, loadTakkenUpload, needsReview, saveTakkenExamDate, saveTakkenUpload } from '@/utils/takkenStorage'
import { classifyCsvCategory, classifyTakkenTag, TAKKEN_CATEGORY_ORDER, TAKKEN_CATEGORY_WEIGHTS, type TakkenCategory } from '@/utils/takkenCategories'
import { resolveCoreTopic } from '@/utils/takkenKnowledge'
import { TakkenCsvParseError, parseTakkenCsvFile } from '@/utils/takkenCsvImport'
import type { TakkenLabel } from '@/data/takkenLabels'
import { TAKKEN_SYLLABUS } from '@/data/takkenSyllabus'
import { useTakkenDisplay } from '@/utils/takkenI18n'

const { t, both, categoryLabel, topicName } = useTakkenDisplay()

const questions = TAKKEN_QUESTIONS
const attempts: TakkenAttemptMap = loadTakkenAttempts()
const router = useRouter()

const uploadPayload = ref<TakkenUploadPayload | null>(loadTakkenUpload())
const uploadFailure = ref<unknown>(null)
const uploadError = computed(() => {
  const error = uploadFailure.value
  if (!error) return ''
  if (!(error instanceof TakkenCsvParseError)) return t('文件解析失败，请确认这是导出的刷题记录 CSV。', 'CSVファイルの解析に失敗しました。書き出した学習履歴のCSVかご確認ください。')
  if (error.reason === 'columns') return `${t('缺少必要的列', '必要な列がありません')}：${error.columns.join('、')}`
  if (error.reason === 'records') return t('没有解析到有效的作答记录。', '有効な解答履歴が見つかりませんでした。')
  return t('文件内容为空或缺少表头。', 'ファイルが空か、見出し行がありません。')
})
const uploading = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)

function pickFile() {
  fileInput.value?.click()
}

async function handleFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  uploading.value = true
  uploadFailure.value = null
  try {
    const records = await parseTakkenCsvFile(file)
    const payload: TakkenUploadPayload = { fileName: file.name, uploadedAt: new Date().toISOString(), records }
    saveTakkenUpload(payload)
    uploadPayload.value = payload
  } catch (error) {
    uploadFailure.value = error
  } finally {
    uploading.value = false
    input.value = ''
  }
}

function removeUpload() {
  clearTakkenUpload()
  uploadPayload.value = null
}

interface CsvStat { total: number; correct: number }

function csvAccuracy(stat: CsvStat): number {
  return stat.total === 0 ? 0 : Math.round((stat.correct / stat.total) * 100)
}

const csvOverall = computed<CsvStat | null>(() => {
  if (!uploadPayload.value) return null
  const records = uploadPayload.value.records
  return { total: records.length, correct: records.filter((record) => record.correct).length }
})

interface CsvCategoryStat extends CsvStat { category: TakkenCategory }

const csvCategoryStats = computed<CsvCategoryStat[]>(() => {
  if (!uploadPayload.value) return []
  const map = new Map<TakkenCategory, CsvCategoryStat>()
  for (const record of uploadPayload.value.records) {
    const category = classifyCsvCategory(record.categoryRaw)
    let entry = map.get(category)
    if (!entry) {
      entry = { category, total: 0, correct: 0 }
      map.set(category, entry)
    }
    entry.total += 1
    if (record.correct) entry.correct += 1
  }
  return [...map.values()].sort((a, b) => csvAccuracy(a) - csvAccuracy(b))
})

interface CsvSubStat extends CsvStat { category: TakkenCategory; subItem: string }

const csvSubStats = computed<CsvSubStat[]>(() => {
  if (!uploadPayload.value) return []
  const map = new Map<string, CsvSubStat>()
  for (const record of uploadPayload.value.records) {
    const category = classifyCsvCategory(record.categoryRaw)
    const key = `${category}__${record.subItemRaw}`
    let entry = map.get(key)
    if (!entry) {
      entry = { category, subItem: record.subItemRaw, total: 0, correct: 0 }
      map.set(key, entry)
    }
    entry.total += 1
    if (record.correct) entry.correct += 1
  }
  return [...map.values()].sort((a, b) => csvAccuracy(a) - csvAccuracy(b))
})

const examDate = ref<string | null>(loadTakkenExamDate())
const examDateModel = computed({
  get: () => examDate.value,
  set: (value: string | null) => {
    examDate.value = value
    saveTakkenExamDate(value)
  },
})
const daysLeft = computed(() => {
  if (!examDate.value) return null
  const target = new Date(`${examDate.value}T00:00:00+09:00`)
  return Math.ceil((target.getTime() - Date.now()) / 86_400_000)
})

interface TagStat { tag: string; coreId: string; category: TakkenCategory; total: number; reviewed: number; needsReview: number; mastered: number }

const tagStats = computed<TagStat[]>(() => {
  const map = new Map<string, TagStat>()
  for (const question of questions) {
    const core = resolveCoreTopic(question.tag, question.title, question.stem)
    let stat = map.get(core.id)
    if (!stat) {
      stat = { tag: question.tag, coreId: core.id, category: core.category, total: 0, reviewed: 0, needsReview: 0, mastered: 0 }
      map.set(core.id, stat)
    }
    stat.total += 1
    const record = attempts[question.id]
    if (record && record.attempts > 0) stat.reviewed += 1
    if (needsReview(record)) stat.needsReview += 1
    if (isMastered(record)) stat.mastered += 1
  }
  return [...map.values()]
})

interface CategoryStat { category: TakkenCategory; total: number; reviewed: number; needsReview: number; mastered: number; weight: number | null }

const categoryStats = computed<CategoryStat[]>(() => {
  const map = new Map<string, CategoryStat>()
  for (const stat of tagStats.value) {
    let entry = map.get(stat.category)
    if (!entry) {
      const weight = stat.category === '其他' ? null : TAKKEN_CATEGORY_WEIGHTS[stat.category]
      entry = { category: stat.category, total: 0, reviewed: 0, needsReview: 0, mastered: 0, weight }
      map.set(stat.category, entry)
    }
    entry.total += stat.total
    entry.reviewed += stat.reviewed
    entry.needsReview += stat.needsReview
    entry.mastered += stat.mastered
  }
  const order = [...TAKKEN_CATEGORY_ORDER, '其他']
  return order.map((category) => map.get(category)).filter((entry): entry is CategoryStat => !!entry)
})

const sortedCategoryStats = computed(() => [...categoryStats.value].sort((a, b) => b.total - a.total))
const rankedTagStats = computed(() => [...tagStats.value].sort((a, b) => {
  if (b.needsReview !== a.needsReview) return b.needsReview - a.needsReview
  return b.total - a.total
}))

const totalMistakes = computed(() => questions.length)
const needsReviewTotal = computed(() => questions.filter((question) => needsReview(attempts[question.id])).length)

const rankedCategoryStats = computed(() => [...categoryStats.value]
  .filter((stat) => stat.total > 0)
  .sort((a, b) => {
    if (b.needsReview !== a.needsReview) return b.needsReview - a.needsReview
    const aRemaining = a.total - a.mastered
    const bRemaining = b.total - b.mastered
    if (bRemaining !== aRemaining) return bRemaining - aRemaining
    return b.total - a.total
  }))
const priorityCategory = computed(() => rankedCategoryStats.value[0] ?? null)
const otherCategoryStats = computed(() => rankedCategoryStats.value.slice(1))

interface ReviewCounts { needsReview: number; mastered: number; total: number }
function progressKind(stat: ReviewCounts): 'needsReview' | 'unpracticed' | 'mastered' {
  if (stat.needsReview > 0) return 'needsReview'
  if (stat.mastered < stat.total) return 'unpracticed'
  return 'mastered'
}
function practiceModeFor(stat: ReviewCounts): TakkenPracticeMode {
  const kind = progressKind(stat)
  if (kind === 'needsReview') return 'wrong'
  if (kind === 'unpracticed') return 'unpracticed'
  return 'random'
}
const priorityKind = computed(() => priorityCategory.value ? progressKind(priorityCategory.value) : null)
const unpracticedTotal = computed(() => questions.filter((question) => isUnpracticed(attempts[question.id])).length)
const allCaughtUp = computed(() => totalMistakes.value > 0 && needsReviewTotal.value === 0 && unpracticedTotal.value === 0)

function practiceCategory(stat: CategoryStat) {
  void router.push({ path: '/tools/takken-quiz', query: { category: stat.category, mode: practiceModeFor(stat) } })
}
function practiceCore(stat: TagStat) {
  void router.push({ path: '/tools/takken-quiz', query: { coreTopic: stat.coreId, mode: practiceModeFor(stat) } })
}
function practiceRandom() {
  void router.push({ path: '/tools/takken-quiz', query: { mode: 'random' } })
}
function practiceQuestion(id: string) {
  void router.push({ path: '/tools/takken-quiz', query: { question: id } })
}

interface HighPriorityQuestion { id: string; title: string; coreLabel: string; timesReported: number }
const highPriorityQuestions = computed<HighPriorityQuestion[]>(() => questions
  .filter((question) => question.timesReported >= 2)
  .map((question) => ({
    id: question.id,
    title: question.title,
    coreLabel: topicName(resolveCoreTopic(question.tag, question.title, question.stem)),
    timesReported: question.timesReported,
  }))
  .sort((a, b) => b.timesReported - a.timesReported))

interface SyllabusMatch { label: TakkenLabel; matched: boolean; errorCount: number }

function syllabusCoverage(category: Exclude<TakkenCategory, '其他'>): SyllabusMatch[] {
  const items = TAKKEN_SYLLABUS[category]
  const catQuestions = questions.filter((q) => classifyTakkenTag(q.tag) === category)
  return items.map((item) => {
    const matched = catQuestions.filter((q) => item.keywords.some((keyword) => q.tag.includes(keyword) || keyword.includes(q.tag)))
    return {
      label: { zh: item.label, ja: item.labelJa },
      matched: matched.length > 0,
      errorCount: matched.length,
    }
  }).sort((a, b) => b.errorCount - a.errorCount)
}

const coverageByCategory = computed(() => sortedCategoryStats.value
  .filter((stat): stat is CategoryStat & { category: Exclude<TakkenCategory, '其他'> } => stat.category !== '其他')
  .map((stat) => {
    const items = syllabusCoverage(stat.category)
    const maxError = Math.max(1, ...items.map((item) => item.errorCount))
    return { category: stat.category, items, matchedCount: items.filter((item) => item.matched).length, total: items.length, maxError }
  })
  .filter((entry) => entry.total > 0))
</script>

<template>
  <div class="page-surface takken-page">
    <section class="page-hero compact">
      <div class="container">
        <span class="eyebrow">{{ t('宅建考试刷题', '宅建 学習分析') }}</span>
        <h1>{{ t('薄弱分析', '弱点分析') }}</h1>
        <p>{{ t('直接告诉你现在最该先练哪一科、哪些核心考点待补强。', '今優先して対策すべき科目と弱点論点を一目で確認できます。') }}</p>
      </div>
    </section>

    <section class="section">
      <div class="container takken-shell">
        <TakkenSubnav />

        <div class="takken-countdown">
          <div v-if="examDate && daysLeft !== null" class="takken-countdown-number">
            <strong>{{ Math.abs(daysLeft) }}</strong>
            <span>{{ daysLeft > 0 ? t('天后考试', '日後に本試験') : daysLeft === 0 ? t('就是今天', '本日が試験日') : t('天前已考试', '日前に終了') }}</span>
          </div>
          <div v-else class="takken-countdown-empty">{{ t('设置考试日期，开始倒计时', '試験日を設定してカウントダウン') }}</div>
          <el-date-picker v-model="examDateModel" type="date" value-format="YYYY-MM-DD" format="YYYY/MM/DD" :placeholder="t('选择宅建考试日期', '試験日を選択')" />
        </div>

        <div class="tk-analysis-bridges">
          <RouterLink to="/tools/takken" class="tk-bridge-card">
            <strong>{{ t('今日智能闭环', '今日のスマート学習') }}</strong>
            <span>{{ t('到期复习 + 错题精讲 + 举一反三连击', '復習期限＋要点解説＋類題ドリル') }}</span>
          </RouterLink>
          <RouterLink to="/tools/takken-map" class="tk-bridge-card">
            <strong>{{ t('25 核心考点地图', '25 論点マップ') }}</strong>
            <span>{{ t('融合判断卡与整题记录，精准定位薄弱点', '肢別と4肢の履歴を統合して弱点を可視化') }}</span>
          </RouterLink>
          <RouterLink to="/tools/takken-mock" class="tk-bridge-card">
            <strong>{{ t('45 题全真模拟考', '45問模擬試験') }}</strong>
            <span>{{ t('令和元年～令和8年共 10 套官方完整套卷（5问免除），交卷自动入错题库', '令和元年〜令和8年の全10回本試験（5問免除）・採点後自動で復習連携') }}</span>
          </RouterLink>
        </div>

        <div v-if="!priorityCategory" class="takken-priority-card empty">
          <h2>{{ t('还没有可分析的记录', '分析できる履歴がまだありません') }}</h2>
          <p>{{ t('先去刷几道题之后再回来看分析。', '数問演習してから再度ご確認ください。') }}</p>
          <el-button type="primary" size="large" @click="practiceRandom">{{ t('去刷题', '演習を始める') }}</el-button>
        </div>
        <div v-else-if="allCaughtUp" class="takken-priority-card done">
          <h2>🎉 {{ t('题库里的题目都已经掌握完了', '収録問題をすべて定着クリアしました') }}</h2>
          <p>{{ t(`${totalMistakes} 道真题全部达到"已掌握"。可以做 45 题模拟考或随机巩固。`, `全 ${totalMistakes} 問が定着済です。45問模試で総仕上げを行いましょう。`) }}</p>
          <el-button type="primary" size="large" @click="practiceRandom">{{ t('随机复习一轮', 'ランダム復習へ') }}</el-button>
        </div>
        <div v-else class="takken-priority-card">
          <span class="takken-priority-eyebrow">{{ t('现在最该优先复习', '今もっとも優先すべき科目') }}</span>
          <h2>{{ categoryLabel(priorityCategory.category) }}</h2>
          <p v-if="priorityKind === 'needsReview'">
            {{
              t(
                `还有 ${priorityCategory.needsReview} 题没掌握${priorityCategory.weight ? `（官方考试这科占 ${priorityCategory.weight} 题）` : ''}，已掌握 ${priorityCategory.mastered} / ${priorityCategory.total} 题。`,
                `要復習 ${priorityCategory.needsReview} 問${priorityCategory.weight ? `（本試験 ${priorityCategory.weight} 問出題）` : ''}・定着済 ${priorityCategory.mastered} / ${priorityCategory.total} 問。`,
              )
            }}
          </p>
          <p v-else-if="priorityKind === 'unpracticed'">
            {{
              t(
                `这一科还有 ${priorityCategory.total - priorityCategory.mastered} 题未完成${priorityCategory.weight ? `（官方考试这科占 ${priorityCategory.weight} 题）` : ''}，先从这一科开始。`,
                `未完了 ${priorityCategory.total - priorityCategory.mastered} 問${priorityCategory.weight ? `（本試験 ${priorityCategory.weight} 問出題）` : ''}。この科目から始めましょう。`,
              )
            }}
          </p>
          <p v-else>{{ t('这一科已全部掌握，可以巩固其他科目或做随机复习。', 'この科目は定着済みです。他科目またはランダム復習に進みましょう。') }}</p>
          <div class="takken-priority-bar"><i :style="{ width: `${(priorityCategory.mastered / priorityCategory.total) * 100}%` }" /></div>
          <el-button type="primary" size="large" @click="practiceCategory(priorityCategory)">
            {{ t('去练习这一科', 'この科目を特訓する') }}<el-icon class="el-icon--right"><ArrowRight /></el-icon>
          </el-button>
        </div>

        <template v-if="otherCategoryStats.length > 0">
          <h2 class="takken-section-title">{{ t('其他科目', 'その他の科目') }}</h2>
          <div class="takken-priority-list">
            <div v-for="stat in otherCategoryStats" :key="stat.category" class="takken-priority-row">
              <div class="takken-priority-row-main">
                <span class="takken-priority-row-name">{{ categoryLabel(stat.category) }}</span>
                <span class="takken-priority-row-detail">
                  <span v-if="stat.needsReview > 0" class="takken-weak-badge">{{ t(`仍需复习 ${stat.needsReview}`, `要復習 ${stat.needsReview}`) }}</span>
                  <span v-else-if="stat.mastered < stat.total" class="takken-muted-badge">{{ t('还没开始复习', '未着手') }}</span>
                  <span v-else class="takken-ok-badge">{{ t('已全部掌握', '定着済') }}</span>
                  <span class="takken-priority-row-total">{{ t(`共 ${stat.total} 题`, `全 ${stat.total} 問`) }}</span>
                </span>
              </div>
              <button type="button" class="text-link" @click="practiceCategory(stat)">{{ t('去练习', '演習へ') }}<el-icon><ArrowRight /></el-icon></button>
            </div>
          </div>
        </template>

        <template v-if="highPriorityQuestions.length > 0">
          <h2 class="takken-section-title">🔥 {{ t('反复出错，重点关注', '繰り返しミス・要注意問題') }}</h2>
          <p class="takken-hint">{{ t('这些题目被你记录为错题不止一次，建议优先单独练。', '複数回ミスとして記録された問題です。優先的に潰しましょう。') }}</p>
          <div class="takken-priority-list">
            <div v-for="item in highPriorityQuestions" :key="item.id" class="takken-priority-row">
              <div class="takken-priority-row-main">
                <span class="takken-priority-row-name">{{ item.title }}</span>
                <span class="takken-priority-row-detail">
                  <span class="takken-picker-badge priority">{{ t(`已记录 ${item.timesReported} 次`, `記録 ${item.timesReported} 回`) }}</span>
                  <span class="takken-priority-row-total">{{ item.coreLabel }}</span>
                </span>
              </div>
              <button type="button" class="text-link" @click="practiceQuestion(item.id)">{{ t('去练这道题', 'この問題を解く') }}<el-icon><ArrowRight /></el-icon></button>
            </div>
          </div>
        </template>

        <details class="takken-toc">
          <summary><span>{{ t('25 核心考点排行', '25 重要論点ランキング') }}</span><span class="takken-coverage-ratio">{{ t('按仍需复习数量从高到低', '要復習数が多い順') }}</span></summary>
          <div class="takken-toc-body">
            <div class="takken-table" style="--takken-table-cols: 3">
              <div class="takken-table-row takken-table-row--head">
                <div class="takken-table-cell">{{ t('核心考点', '重要論点') }}</div>
                <div class="takken-table-cell">{{ t('仍需复习', '要復習') }}</div>
                <div class="takken-table-cell">{{ t('操作', '操作') }}</div>
              </div>
              <div v-for="stat in rankedTagStats" :key="stat.coreId" class="takken-table-row">
                <div class="takken-table-cell">
                  <span class="takken-table-cell-label">{{ t('核心考点', '重要論点') }}</span>
                  {{ topicName(resolveCoreTopic(stat.tag)) }}
                  <span class="takken-priority-row-total">（{{ categoryLabel(stat.category) }} · {{ t(`共 ${stat.total} 题`, `全 ${stat.total} 問`) }}）</span>
                </div>
                <div class="takken-table-cell">
                  <span class="takken-table-cell-label">{{ t('仍需复习', '要復習') }}</span>
                  <span v-if="stat.needsReview > 0" class="takken-weak-badge">{{ stat.needsReview }}</span>
                  <span v-else-if="stat.mastered < stat.total" class="takken-muted-badge">{{ t('还没开始', '未着手') }}</span>
                  <span v-else class="takken-ok-badge">{{ t('已掌握', '定着済') }}</span>
                </div>
                <div class="takken-table-cell">
                  <span class="takken-table-cell-label">{{ t('操作', '操作') }}</span>
                  <button type="button" class="text-link" @click="practiceCore(stat)">{{ t('去练习', '演習へ') }}<el-icon><ArrowRight /></el-icon></button>
                </div>
              </div>
            </div>
          </div>
        </details>

        <details class="takken-toc" :open="!!uploadPayload">
          <summary>
            <span>{{ t('导入外部正确率数据（可选）', '外部サイトの学習CSVインポート（任意）') }}</span>
            <span class="takken-coverage-ratio">{{ uploadPayload ? t(`已导入 ${uploadPayload.records.length} 条`, `${uploadPayload.records.length} 件読込済`) : t('未导入', '未読込') }}</span>
          </summary>
          <div class="takken-toc-body">
            <p class="takken-hint">{{ t('支持 takken-siken.com 等刷题网站导出的 CSV 记录（自动识别 Shift-JIS），仅保存在本机浏览器，不上传服务器。', '宅建試験ドットコム等のCSV（Shift-JIS対応）を読み込めます。ブラウザ内のみで処理され送信されません。') }}</p>
            <div class="takken-upload">
              <input ref="fileInput" type="file" accept=".csv,text/csv" class="takken-upload-input-hidden" @change="handleFileChange">
              <el-button size="large" :loading="uploading" @click="pickFile">
                <el-icon><UploadFilled /></el-icon>{{ uploadPayload ? t('重新上传 CSV', 'CSVを再読込') : t('选择 CSV 文件', 'CSVファイルを選択') }}
              </el-button>
              <div v-if="uploadPayload" class="takken-upload-meta">
                <span>{{ t('已加载', '読込済') }} <strong>{{ uploadPayload.fileName }}</strong> · {{ t(`${uploadPayload.records.length} 条记录`, `${uploadPayload.records.length} 件`) }}</span>
                <button type="button" class="text-link" @click="removeUpload"><el-icon><Delete /></el-icon>{{ t('清除', 'クリア') }}</button>
              </div>
              <p v-if="uploadError" class="takken-upload-error">{{ uploadError }}</p>
            </div>

            <template v-if="uploadPayload && csvOverall">
              <div class="takken-stats">
                <div class="takken-stat"><strong>{{ csvOverall.total }}</strong><span>{{ t('CSV 练习总题数', 'CSV 総演習数') }}</span></div>
                <div class="takken-stat"><strong>{{ csvAccuracy(csvOverall) }}%</strong><span>{{ t('真实正确率', '実正答率') }}</span></div>
                <div class="takken-stat"><strong>{{ csvOverall.total - csvOverall.correct }}</strong><span>{{ t('CSV 中的错题数', '不正解数') }}</span></div>
              </div>

              <h3>{{ t('按大科目看真实正确率（按正确率从低到高）', '科目別 正答率（低い順）') }}</h3>
              <div class="takken-category-grid">
                <div v-for="stat in csvCategoryStats" :key="stat.category" class="takken-category-card">
                  <div class="takken-category-card-head">
                    <span>{{ categoryLabel(stat.category) }}</span>
                    <span class="takken-category-card-count">{{ stat.correct }} / {{ stat.total }}</span>
                  </div>
                  <div class="takken-progress-track"><i :class="{ warn: csvAccuracy(stat) < 60 }" :style="{ width: `${csvAccuracy(stat)}%` }" /></div>
                  <div class="takken-category-card-foot">
                    <span :class="csvAccuracy(stat) < 60 ? 'takken-weak-badge' : 'takken-ok-badge'">{{ t('正确率', '正答率') }} {{ csvAccuracy(stat) }}%</span>
                  </div>
                </div>
              </div>

              <h3>{{ t('按细目看真实正确率（按正确率从低到高）', '細目別 正答率（低い順）') }}</h3>
              <div class="takken-table" style="--takken-table-cols: 4">
                <div class="takken-table-row takken-table-row--head">
                  <div class="takken-table-cell">{{ t('科目', '科目') }}</div>
                  <div class="takken-table-cell">{{ t('细目', '細目') }}</div>
                  <div class="takken-table-cell">{{ t('练习数', '演習数') }}</div>
                  <div class="takken-table-cell">{{ t('正确率', '正答率') }}</div>
                </div>
                <div v-for="stat in csvSubStats" :key="`${stat.category}-${stat.subItem}`" class="takken-table-row">
                  <div class="takken-table-cell"><span class="takken-table-cell-label">{{ t('科目', '科目') }}</span>{{ categoryLabel(stat.category) }}</div>
                  <div class="takken-table-cell"><span class="takken-table-cell-label">{{ t('细目', '細目') }}</span>{{ stat.subItem }}</div>
                  <div class="takken-table-cell"><span class="takken-table-cell-label">{{ t('练习数', '演習数') }}</span>{{ stat.correct }} / {{ stat.total }}</div>
                  <div class="takken-table-cell">
                    <span class="takken-table-cell-label">{{ t('正确率', '正答率') }}</span>
                    <span :class="csvAccuracy(stat) < 60 ? 'takken-weak-badge' : 'takken-ok-badge'">{{ csvAccuracy(stat) }}%</span>
                  </div>
                </div>
              </div>
            </template>
          </div>
        </details>

        <details class="takken-toc">
          <summary><span>{{ t('参考教材考点覆盖（选读）', '参考テキスト論点カバー率') }}</span><span class="takken-coverage-ratio">{{ t('按题数从高到低', '収録問題数順') }}</span></summary>
          <p class="takken-hint takken-toc-body">{{ t('按主流宅建教材目录整理的知识点覆盖参考。', '主要テキスト項目ごとの収録問題数の目安です。') }}</p>
          <details v-for="entry in coverageByCategory" :key="entry.category" class="takken-toc takken-coverage">
            <summary>
              <span>{{ categoryLabel(entry.category) }}</span>
              <span class="takken-coverage-ratio">{{ entry.matchedCount }} / {{ entry.total }}</span>
            </summary>
            <div class="takken-heat-list">
              <div v-for="item in entry.items" :key="item.label.zh" class="takken-heat-row" :class="{ zero: item.errorCount === 0 }">
                <div class="takken-heat-label">
                  <span>{{ both(item.label) }}</span>
                </div>
                <div class="takken-heat-bar-track"><div class="takken-heat-bar" :style="{ width: `${(item.errorCount / entry.maxError) * 100}%` }" /></div>
                <div class="takken-heat-count">{{ t(`${item.errorCount} 题`, `${item.errorCount} 問`) }}</div>
              </div>
            </div>
          </details>
        </details>
      </div>
    </section>
  </div>
</template>
