<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ArrowRight } from '@element-plus/icons-vue'
import ExamGameHud from '@/components/exam/ExamGameHud.vue'
import TakkenCountdownBanner from '@/components/takken/TakkenCountdownBanner.vue'
import { useTakkenDisplay, type TakkenDisplayMode } from '@/utils/takkenI18n'
import { loadTakkenAttempts, loadTakkenCardRecords, isDueToday, isMastered } from '@/utils/takkenStorage'
import { loadExamAttempts, loadExamBank, summarizeExamStats } from '@/utils/examEngine'
import { useExamGame } from '@/utils/examGame'

const { displayMode, setDisplayMode, t } = useTakkenDisplay()
const { state: gameState } = useExamGame()

const MODES = computed<{ value: TakkenDisplayMode; label: string }[]>(() => [
  { value: 'ja', label: '日本語' },
  { value: 'bilingual', label: t('中日双语', '日中併記') },
  { value: 'zh', label: '中文' },
])

const takkenAttempts = loadTakkenAttempts()
const takkenCards = loadTakkenCardRecords()
const takkenDue = computed(() =>
  Object.values(takkenAttempts).filter((r) => isDueToday(r)).length
  + Object.values(takkenCards).filter((r) => isDueToday(r)).length,
)
const takkenMastered = computed(() => Object.values(takkenCards).filter((r) => isMastered(r)).length)

const feStats = ref({ totalQuestions: 100, dueCount: 0, masteredCount: 0, masteryPercent: 0 })
const bokiStats = ref({ totalQuestions: 60, totalJournals: 60, dueCount: 0, masteredCount: 0, masteryPercent: 0 })

onMounted(async () => {
  try {
    const [feBank, bokiBank] = await Promise.all([loadExamBank('fe'), loadExamBank('boki')])
    const feSum = summarizeExamStats(feBank, loadExamAttempts('fe'))
    feStats.value = {
      totalQuestions: feSum.totalQuestions,
      dueCount: feSum.dueCount,
      masteredCount: feSum.masteredCount,
      masteryPercent: feSum.masteryPercent,
    }
    const bokiSum = summarizeExamStats(bokiBank, loadExamAttempts('boki'))
    bokiStats.value = {
      totalQuestions: bokiSum.totalQuestions,
      totalJournals: bokiSum.totalJournals,
      dueCount: bokiSum.dueCount,
      masteredCount: bokiSum.masteredCount,
      masteryPercent: bokiSum.masteryPercent,
    }
  } catch {
    // keep defaults if lazy chunk fails
  }
})
</script>

<template>
  <div class="page-surface exam-hub-page">
    <section class="section">
      <div class="container exam-hub-shell">
        <header class="exam-hub-header">
          <div>
            <span class="eyebrow">{{ t('日本国家资格 · 智能刷题闭环', '日本の資格試験 · スマート演習ハブ') }}</span>
            <h1>{{ t('今日考证训练营', '資格試験トレーニング') }}</h1>
            <p class="exam-hub-sub">
              {{ t('间隔重复 + 考点精讲 + 举一反三 + 连击经验值，支持「日本語 / 中日双语 / 中文」无缝切换。', '間隔反復・要点解説・類題ドリル・連続正解ボーナス。日本語／日中併記／中国語をワンタップで切替できます。') }}
            </p>
          </div>
          <div class="tk-lang-switch" role="group" :aria-label="t('刷题语言模式', '表示言語モード')">
            <button
              v-for="item in MODES"
              :key="item.value"
              type="button"
              :class="{ active: displayMode === item.value }"
              :aria-pressed="displayMode === item.value"
              @click="setDisplayMode(item.value)"
            >
              {{ item.label }}
            </button>
          </div>
        </header>

        <ExamGameHud />

        <div class="exam-hub-grid">
          <!-- TAKKEN -->
          <article class="exam-card exam-card-takken">
            <div class="exam-card-top">
              <span class="exam-badge takken">{{ t('5问免除 · 45题制', '5問免除・45問対応') }}</span>
              <span class="exam-xp-pill">{{ gameState.xpByExam.takken }} XP</span>
            </div>
            <h2>{{ t('宅建士（宅地建物取引士）', '宅地建物取引士（宅建士）') }}</h2>
            <TakkenCountdownBanner compact />
            <p class="exam-card-desc">
              {{ t('收录令和1〜8年 10 套官方过去问（528 题 · 1,736 判断卡），覆盖 25 核心考点地图、110 分钟全真模拟考与全文知识速查。', '令和1〜8年 本試験10回分（528問・1,736肢カード）を収録。25論点マップ・110分模試・全文検索まとめ対応。') }}
            </p>
            <div class="exam-card-metrics">
              <div>
                <strong>{{ takkenDue }}</strong>
                <span>{{ t('今日到期', '本日期限') }}</span>
              </div>
              <div>
                <strong>{{ takkenMastered }}</strong>
                <span>{{ t('已掌握卡', '定着肢') }}</span>
              </div>
              <div>
                <strong>528</strong>
                <span>{{ t('收录真题', '収録問題') }}</span>
              </div>
            </div>
            <div class="exam-card-actions">
              <RouterLink to="/tools/takken" class="tk-primary exam-main-btn">
                {{ t('进入今日学习', '今日の学習へ') }}
                <el-icon><ArrowRight /></el-icon>
              </RouterLink>
              <div class="exam-card-sublinks">
                <RouterLink to="/tools/takken-desk">{{ t('伪契约游戏 Demo', '偽契約ゲーム Demo') }}</RouterLink>
                <RouterLink to="/tools/takken-mock">{{ t('45题模考', '45問模試') }}</RouterLink>
                <RouterLink to="/tools/takken-analysis">{{ t('成绩诊断', '成績診断') }}</RouterLink>
              </div>
            </div>
          </article>

          <!-- FE -->
          <article class="exam-card exam-card-fe">
            <div class="exam-card-top">
              <span class="exam-badge fe">{{ t('科目A + 科目B · IPA 公开题', '科目A＋科目B・IPA公開問題') }}</span>
              <span class="exam-xp-pill">{{ gameState.xpByExam.fe }} XP</span>
            </div>
            <h2>{{ t('基本情报技术者（FE）', '基本情報技術者試験（FE）') }}</h2>
            <p class="exam-card-desc">
              {{ t('覆盖技术/管理/战略三系 科目A 与 科目B 伪代码算法追踪・信息安全，结合令和5〜8年 IPA 官方公开题与高频对比表。', 'テクノロジ・マネジメント・ストラテジの科目Aと、擬似言語アルゴリズム・セキュリティの科目Bを網羅。IPA公開問題収録。') }}
            </p>
            <div class="exam-card-metrics">
              <div>
                <strong>{{ feStats.dueCount }}</strong>
                <span>{{ t('今日到期', '本日期限') }}</span>
              </div>
              <div>
                <strong>{{ feStats.masteryPercent }}%</strong>
                <span>{{ t('综合掌握', '定着率') }}</span>
              </div>
              <div>
                <strong>{{ feStats.totalQuestions }}</strong>
                <span>{{ t('精选题库', '収録問題') }}</span>
              </div>
            </div>
            <div class="exam-card-actions">
              <RouterLink to="/exam/fe" class="tk-primary exam-main-btn">
                {{ t('进入今日学习', '今日の学習へ') }}
                <el-icon><ArrowRight /></el-icon>
              </RouterLink>
              <div class="exam-card-sublinks">
                <RouterLink to="/exam/fe/mock">{{ t('模拟考', '模擬試験') }}</RouterLink>
                <RouterLink to="/exam/fe/map">{{ t('考点地图', '論点マップ') }}</RouterLink>
                <RouterLink to="/exam/fe/notes">{{ t('知识梳理', '論点まとめ') }}</RouterLink>
              </div>
            </div>
          </article>

          <!-- BOKI -->
          <article class="exam-card exam-card-boki">
            <div class="exam-card-top">
              <span class="exam-badge boki">{{ t('3级 + 2级 · 交互式分录', '3級＋2級・対話式仕訳') }}</span>
              <span class="exam-xp-pill">{{ gameState.xpByExam.boki }} XP</span>
            </div>
            <h2>{{ t('日商簿记（3级・2级）', '日商簿記検定（3級・2級）') }}</h2>
            <p class="exam-card-desc">
              {{ t('涵盖 3 级商业簿记与 2 级商业・工业簿记，独有借贷平衡交互式分录特训、4 选 1 综合计算题与五要素会计科目速查表。', '3級商業簿記と2級商業・工業簿記に対応。借方・貸方を組み立てる対話式仕訳特訓、4択演習、勘定科目5要素一覧を搭載。') }}
            </p>
            <div class="exam-card-metrics">
              <div>
                <strong>{{ bokiStats.dueCount }}</strong>
                <span>{{ t('今日到期', '本日期限') }}</span>
              </div>
              <div>
                <strong>{{ bokiStats.totalJournals }}</strong>
                <span>{{ t('交互分录', '仕訳問題') }}</span>
              </div>
              <div>
                <strong>{{ bokiStats.totalQuestions }}</strong>
                <span>{{ t('选择真题', '選択問題') }}</span>
              </div>
            </div>
            <div class="exam-card-actions">
              <RouterLink to="/exam/boki/journal" class="tk-primary exam-main-btn">
                {{ t('开始分录特训', '仕訳特訓へ') }}
                <el-icon><ArrowRight /></el-icon>
              </RouterLink>
              <div class="exam-card-sublinks">
                <RouterLink to="/exam/boki">{{ t('选择题库', '選択演習') }}</RouterLink>
                <RouterLink to="/exam/boki/mock">{{ t('模拟考', '模擬試験') }}</RouterLink>
                <RouterLink to="/exam/boki/notes">{{ t('科目速查', '科目まとめ') }}</RouterLink>
              </div>
            </div>
          </article>
        </div>

        <footer class="exam-hub-toolbox-strip">
          <span>{{ t('需要计算在留积分、租房买房费用、工资或出入境天数？', '高度人材ポイント・賃貸初期費用・給与計算・在日日数ツールはこちら') }}</span>
          <RouterLink to="/toolbox" class="text-link">
            {{ t('打开实用工具箱（6 项）', '実用ツールボックスを開く（6件）') }}
            <el-icon><ArrowRight /></el-icon>
          </RouterLink>
        </footer>
      </div>
    </section>
  </div>
</template>
