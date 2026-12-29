<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowRight, Delete, UploadFilled } from '@element-plus/icons-vue'
import TakkenSubnav from '@/components/takken/TakkenSubnav.vue'
import TakkenCountdownBanner from '@/components/takken/TakkenCountdownBanner.vue'
import { TAKKEN_QUESTIONS } from '@/utils/takkenQuestionModel'
import type { TakkenAttemptMap, TakkenPracticeMode } from '@/types/takken'
import { isMastered, isUnpracticed, loadTakkenAttempts, needsReview } from '@/utils/takkenStorage'
import { classifyTakkenTag, TAKKEN_CATEGORY_ORDER, TAKKEN_CATEGORY_WEIGHTS, type TakkenCategory } from '@/utils/takkenCategories'
import { resolveCoreTopic } from '@/utils/takkenKnowledge'
import { TakkenCsvParseError, parseTakkenCsvFile } from '@/utils/takkenCsvImport'
import {
  appendCustomMockCsvSession,
  buildTakkenMockProfile,
  isBaselineEnabled,
  loadActiveMockSessions,
  removeCustomMockCsvSession,
  setBaselineEnabled,
  type TakkenMockSessionEntry,
} from '@/utils/takkenProfile'
import type { TakkenLabel } from '@/data/takkenLabels'
import { TAKKEN_SYLLABUS } from '@/data/takkenSyllabus'
import { useTakkenDisplay } from '@/utils/takkenI18n'

const { t, both, categoryLabel, topicName } = useTakkenDisplay()

const questions = TAKKEN_QUESTIONS
const attempts: TakkenAttemptMap = loadTakkenAttempts()
const router = useRouter()

const baselineOn = ref(isBaselineEnabled())
const mockSessions = ref<TakkenMockSessionEntry[]>(loadActiveMockSessions())
const mockProfile = computed(() => buildTakkenMockProfile(questions, mockSessions.value))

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

function refreshSessions() {
  mockSessions.value = loadActiveMockSessions()
}

function toggleBaseline() {
  baselineOn.value = !baselineOn.value
  setBaselineEnabled(baselineOn.value)
  refreshSessions()
}

function pickFile() {
  fileInput.value?.click()
}

async function handleFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const files = input.files ? [...input.files] : []
  if (!files.length) return
  uploading.value = true
  uploadFailure.value = null
  let added = 0
  try {
    for (const file of files) {
      const records = await parseTakkenCsvFile(file)
      appendCustomMockCsvSession(file.name, records)
      added += 1
    }
    refreshSessions()
    if (added > 0) {
      ElMessage.success(t(`已导入 ${added} 份模考 CSV，推题画像已自动更新`, `模試CSVを ${added} 件読み込み、出題プロファイルを更新しました`))
    }
  } catch (error) {
    uploadFailure.value = error
  } finally {
    uploading.value = false
    input.value = ''
  }
}

function removeSession(sessionId: string) {
  removeCustomMockCsvSession(sessionId)
  refreshSessions()
}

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
const unpracticedTotal = computed(() => questions.filter((question) => isUnpracticed(attempts[question.id])).length)
const allCaughtUp = computed(() => totalMistakes.value > 0 && needsReviewTotal.value === 0 && unpracticedTotal.value === 0)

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

function practiceCategoryName(category: TakkenCategory) {
  void router.push({ path: '/tools/takken-quiz', query: { category, mode: 'all' } })
}
function practiceCoreId(coreId: string) {
  void router.push({ path: '/tools/takken', query: { coreTopic: coreId } })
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
        <span class="eyebrow">{{ t('宅建考试 · 成绩诊断与弱项分析', '宅建 模試分析・弱点診断') }}</span>
        <h1>{{ t('个人模考诊断与薄弱分析', '模試成績プロファイル・弱点分析') }}</h1>
        <p>{{ t('融合你的历史模拟考成绩（45题免除制）与站内刷题记录，精准锁定最高性价比提分方向，并自动反哺每日推题。', '過去の模試成績（45問免除制）と演習履歴を統合し、最短で合格ラインを超える補強ポイントを診断します。') }}</p>
      </div>
    </section>

    <section class="section">
      <div class="container takken-shell">
        <TakkenSubnav />
        <TakkenCountdownBanner />

        <!-- PERSONAL MOCK EXAM PROFILE & ROI DIAGNOSTICS -->
        <section v-if="mockProfile.sessions.length" class="tk-card tk-diag-panel">
          <div class="tk-section-head">
            <div>
              <span class="eyebrow">{{ t('已同步至每日智能推题引擎', '毎日のスマート出題エンジンに反映済') }}</span>
              <h2>{{ t(`你的 ${mockProfile.sessions.length} 次模拟考综合诊断（共 ${mockProfile.totalRecords} 题）`, `模試 ${mockProfile.sessions.length} 回 総合診断（計 ${mockProfile.totalRecords} 問）`) }}</h2>
            </div>
            <div class="tk-diag-top-actions">
              <input ref="fileInput" type="file" accept=".csv,text/csv" multiple class="takken-upload-input-hidden" @change="handleFileChange">
              <el-button size="default" :loading="uploading" @click="pickFile">
                <el-icon><UploadFilled /></el-icon>{{ t('追加模考 CSV', '模試CSVを追加') }}
              </el-button>
            </div>
          </div>

          <p v-if="uploadError" class="takken-upload-error">{{ uploadError }}</p>

          <div class="tk-metrics tk-metrics-4">
            <div>
              <strong>{{ mockProfile.avgScore45 }}<small> / 45</small></strong>
              <span>{{ t('全部模考均分', '全模試平均点') }}</span>
            </div>
            <div>
              <strong>{{ mockProfile.recent3AvgScore45 }}<small> / 45</small></strong>
              <span>{{ t('最近 3 次均分', '直近3回平均') }}</span>
            </div>
            <div>
              <strong>{{ mockProfile.bestScore45 }}<small> / 45</small></strong>
              <span>{{ t('历史最高分', '過去最高点') }}</span>
            </div>
            <div>
              <strong>{{ mockProfile.safeTarget45 }}<small> / 45</small></strong>
              <span>{{ t('免除制稳过线', '免除安全圏目標') }}</span>
            </div>
          </div>

          <h3 class="tk-sub-heading">{{ t('四大科目提分 ROI 优先级（按最易提分排序）', '4科目 得点アップ優先度（伸びしろ順）') }}</h3>
          <div class="tk-roi-grid">
            <article v-for="(item, idx) in mockProfile.subjectDiagnostics" :key="item.category" class="tk-roi-card" :class="{ top: idx === 0 }">
              <div class="tk-roi-head">
                <span class="tk-roi-rank">P{{ idx + 1 }}</span>
                <strong>{{ categoryLabel(item.category) }}</strong>
                <span class="tk-roi-score">{{ item.avgScore }} / {{ item.examWeight }}</span>
              </div>
              <div class="tk-roi-bars">
                <span>{{ t(`目标 ${item.targetScore}/${item.examWeight}（差距 -${item.gapToTarget} 分 · 正确率 ${item.accuracy}%）`, `目標 ${item.targetScore}/${item.examWeight}（差 -${item.gapToTarget} 点・正答率 ${item.accuracy}%）`) }}</span>
                <div class="takken-progress-track">
                  <i :class="{ warn: item.avgScore < item.targetScore }" :style="{ width: `${Math.min(100, Math.round((item.avgScore / item.examWeight) * 100))}%` }" />
                </div>
              </div>
              <p class="tk-roi-advice">{{ t(item.advice.zh, item.advice.ja) }}</p>
              <button type="button" class="text-link" @click="practiceCategoryName(item.category)">
                {{ t('立即强化这一科', 'この科目を特訓する') }}<el-icon><ArrowRight /></el-icon>
              </button>
            </article>
          </div>

          <h3 class="tk-sub-heading">{{ t('历次模考成绩走势（45 题免除制）', '模試スコア推移（45問免除制）') }}</h3>
          <div class="tk-table-scroll">
            <table class="tk-compare-table tk-mock-trend-table">
              <thead>
                <tr>
                  <th>{{ t('日期', '実施日') }}</th>
                  <th>{{ t('总分', '合計') }}</th>
                  <th>{{ t('权利 /14', '権利 /14') }}</th>
                  <th>{{ t('法令 /8', '法令 /8') }}</th>
                  <th>{{ t('税・评定 /3', '税・評定 /3') }}</th>
                  <th>{{ t('业法 /20', '業法 /20') }}</th>
                  <th>{{ t('来源', 'データ') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="s in mockProfile.sessions" :key="s.id">
                  <td>{{ s.date }}<span v-if="s.time" class="tk-trend-time"> {{ s.time }}</span></td>
                  <td>
                    <strong class="tk-trend-score" :class="{ pass: s.score >= 31, warn: s.score < 28 }">
                      {{ s.score }} / {{ s.total }}
                    </strong>
                  </td>
                  <td v-for="cat in TAKKEN_CATEGORY_ORDER" :key="cat">
                    {{ s.byCategory[cat].correct }} / {{ s.byCategory[cat].total }}
                  </td>
                  <td>
                    <span v-if="s.isBaseline" class="tk-source-pill">{{ t('个人档案', '履歴プリセット') }}</span>
                    <button v-else type="button" class="text-link" @click="removeSession(s.id)">
                      <el-icon><Delete /></el-icon>{{ t('移除', '削除') }}
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <h3 class="tk-sub-heading">{{ t('25 核心考点真实模考薄弱排行（按失分率从高到低）', '25 重要論点 模試弱点ランキング（誤答率順）') }}</h3>
          <div class="tk-weak-topic-grid">
            <div v-for="stat in mockProfile.coreTopicStats.slice(0, 12)" :key="stat.topic.id" class="tk-weak-topic-row">
              <div class="tk-weak-topic-main">
                <strong>{{ topicName(stat.topic) }}</strong>
                <span>{{ categoryLabel(stat.topic.category) }} · {{ t(`对 ${stat.correct}/${stat.total}（错 ${stat.wrong}）`, `正解 ${stat.correct}/${stat.total}（誤 ${stat.wrong}）`) }}</span>
              </div>
              <div class="tk-weak-topic-right">
                <span :class="stat.accuracy < 60 ? 'takken-weak-badge' : 'takken-ok-badge'">{{ stat.accuracy }}%</span>
                <button type="button" class="tk-mini-btn" @click="practiceCoreId(stat.topic.id)">
                  {{ t('专项练', '特訓') }}
                </button>
              </div>
            </div>
          </div>

          <div v-if="mockProfile.repeatedMissedLabels.length" class="tk-repeat-box">
            <strong>{{ t('跨模考反复做错的原题：', '複数の模試で繰り返し間違えた問題：') }}</strong>
            <div class="tk-repeat-pills">
              <template v-for="item in mockProfile.repeatedMissedLabels" :key="item.label">
                <button v-if="item.questionId" type="button" class="tk-digest-pill" @click="practiceQuestion(item.questionId)">
                  <span>{{ item.label }}</span>
                  <b>{{ t(`错 ${item.count} 次 · 立刻重做`, `${item.count} 回ミス・すぐ解く`) }}</b>
                </button>
                <span v-else class="tk-source-pill">{{ item.label }} ({{ item.count }})</span>
              </template>
            </div>
          </div>

          <div class="tk-baseline-toggle-row">
            <label class="tk-toggle-label">
              <input type="checkbox" :checked="baselineOn" @change="toggleBaseline">
              <span>{{ t('计入已预置的 6 次历史模考成绩（2026/08–10，270 题）', 'プリセット済みの過去模試 6 回（2026/08〜10・270問）を含める') }}</span>
            </label>
          </div>
        </section>

        <section v-else class="tk-card tk-diag-panel">
          <h2>{{ t('导入模考 CSV 开启个性化诊断', '模試CSVを読み込んで弱点診断を開始') }}</h2>
          <p class="tk-note">{{ t('支持多选上传 takken-siken.com 导出的 CSV 成绩单，或重新开启内置的 6 次模考基线记录。', '宅建試験ドットコム等のCSVを複数まとめて読み込むか、プリセット模試6回をオンにできます。') }}</p>
          <div class="tk-digest-actions">
            <input ref="fileInput" type="file" accept=".csv,text/csv" multiple class="takken-upload-input-hidden" @change="handleFileChange">
            <el-button type="primary" :loading="uploading" @click="pickFile">
              <el-icon><UploadFilled /></el-icon>{{ t('选择 CSV 文件（可多选）', 'CSVファイルを選択（複数可）') }}
            </el-button>
            <el-button @click="toggleBaseline">{{ t('恢复内置 6 次模考基线', 'プリセット模試6回を復元') }}</el-button>
          </div>
        </section>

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

        <div v-if="allCaughtUp" class="takken-priority-card done">
          <h2>🎉 {{ t('站内题库已全部掌握', '収録問題をすべて定着クリアしました') }}</h2>
          <p>{{ t(`${totalMistakes} 道真题全部达到已掌握状态，可以继续做 45 题模考巩固。`, `全 ${totalMistakes} 問が定着済です。45問模試で総仕上げを行いましょう。`) }}</p>
          <el-button type="primary" size="large" @click="practiceRandom">{{ t('随机复习一轮', 'ランダム復習へ') }}</el-button>
        </div>

        <details class="takken-toc">
          <summary><span>{{ t('站内 528 题库 · 25 核心考点练习进度', '収録528問 · 25 重要論点の演習状況') }}</span><span class="takken-coverage-ratio">{{ t(`待复习 ${needsReviewTotal} · 未练 ${unpracticedTotal}`, `要復習 ${needsReviewTotal} ・ 未演習 ${unpracticedTotal}`) }}</span></summary>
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

        <div v-if="!priorityCategory && !mockProfile.sessions.length" class="takken-priority-card empty">
          <h2>{{ t('还没有可分析的记录', '分析できる履歴がまだありません') }}</h2>
          <p>{{ t('先去刷几道题之后再回来看分析。', '数問演習してから再度ご確認ください。') }}</p>
          <el-button type="primary" size="large" @click="practiceRandom">{{ t('去刷题', '演習を始める') }}</el-button>
        </div>
      </div>
    </section>
  </div>
</template>
