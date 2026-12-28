<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowRight } from '@element-plus/icons-vue'
import TakkenBilingualText from '@/components/takken/TakkenBilingualText.vue'
import TakkenSubnav from '@/components/takken/TakkenSubnav.vue'
import { TAKKEN_QUESTIONS } from '@/utils/takkenQuestionModel'
import { TAKKEN_TOPICS } from '@/utils/takkenData'
import { buildTakkenCards } from '@/utils/takkenCards'
import { TAKKEN_CATEGORY_ORDER, TAKKEN_CATEGORY_WEIGHTS, type TakkenCategory } from '@/utils/takkenCategories'
import { computeCoreTopicStats, estimateExamReadiness, type CoreTopicMasteryStat } from '@/utils/takkenKnowledge'
import { loadTakkenAttempts, loadTakkenCardRecords } from '@/utils/takkenStorage'
import { useTakkenDisplay } from '@/utils/takkenI18n'

const router = useRouter()
const { t, categoryLabel, topicName, topicSummary } = useTakkenDisplay()

const questions = TAKKEN_QUESTIONS
const cards = buildTakkenCards(questions)
const questionRecords = loadTakkenAttempts()
const cardRecords = loadTakkenCardRecords()

const allStats = computed(() =>
  computeCoreTopicStats(questions, cards, questionRecords, cardRecords, TAKKEN_TOPICS),
)
const readiness = computed(() => estimateExamReadiness(allStats.value))

const activeCategory = ref<Exclude<TakkenCategory, '其他'> | 'all'>('all')
const sortBy = ref<'syllabus' | 'urgent' | 'weak'>('syllabus')

const grouped = computed(() => {
  const categories = activeCategory.value === 'all' ? [...TAKKEN_CATEGORY_ORDER] : [activeCategory.value]
  return categories.map((category) => {
    let items = allStats.value.filter((s) => s.topic.category === category)
    if (sortBy.value === 'urgent') items = [...items].sort((a, b) => b.urgencyScore - a.urgencyScore)
    else if (sortBy.value === 'weak') items = [...items].sort((a, b) => a.masteryRatio - b.masteryRatio)
    const mastered = items.reduce((s, i) => s + i.masteredUnits, 0)
    const total = items.reduce((s, i) => s + i.totalUnits, 0)
    return {
      category,
      weight: TAKKEN_CATEGORY_WEIGHTS[category],
      masteryPct: total > 0 ? Math.round((mastered / total) * 100) : 0,
      items,
    }
  })
})

function statusTag(stat: CoreTopicMasteryStat): { text: string; cls: string } {
  if (stat.dueTodayUnits > 0) return { text: t(`今日到期 ${stat.dueTodayUnits}`, `本日期限 ${stat.dueTodayUnits}`), cls: 'priority' }
  if (stat.needsReviewUnits > 0) return { text: t(`待强化 ${stat.needsReviewUnits}`, `要復習 ${stat.needsReviewUnits}`), cls: 'weak' }
  if (stat.practicedUnits === 0) return { text: t('未开始', '未着手'), cls: 'muted' }
  if (stat.masteryRatio >= 0.85) return { text: t('已稳固', '定着済'), cls: 'ok' }
  return { text: t('推进中', '進行中'), cls: 'progress' }
}

function drillCards(stat: CoreTopicMasteryStat) {
  void router.push({ path: '/tools/takken', query: { coreTopic: stat.topic.id } })
}

function drillQuiz(stat: CoreTopicMasteryStat) {
  void router.push({ path: '/tools/takken-quiz', query: { coreTopic: stat.topic.id } })
}

function openSummary(stat: CoreTopicMasteryStat) {
  void router.push({ path: '/tools/takken-notes', query: { coreTopic: stat.topic.id } })
}
</script>

<template>
  <div class="page-surface takken-page">
    <section class="page-hero compact takken-hero">
      <div class="container takken-hero-inner">
        <div class="takken-hero-text">
          <span class="eyebrow">{{ t('宅建核心考点地图（5问免除版）', '宅建 重要論点マップ（5問免除対応）') }}</span>
          <h1>{{ t('25 个核心考点专项突破', '25 の重要論点 集中特訓') }}</h1>
        </div>
        <div class="takken-hero-actions">
          <span class="takken-hero-status">
            {{ t(`全库 ${questions.length} 真题 · ${cards.length} 判断卡 · 预计掌握分 ${readiness.estimatedScore} / 45`, `収録 ${questions.length} 問・${cards.length} 肢・推定定着点 ${readiness.estimatedScore} / 45`) }}
          </span>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container takken-shell tk-map-shell">
        <TakkenSubnav />

        <div class="tk-map-controls">
          <div class="filter-pills takken-pills-wrap">
            <button type="button" :class="{ active: activeCategory === 'all' }" @click="activeCategory = 'all'">{{ t('全部 4 科', '全 4 科目') }}</button>
            <button
              v-for="cat in TAKKEN_CATEGORY_ORDER"
              :key="cat"
              type="button"
              :class="{ active: activeCategory === cat }"
              @click="activeCategory = cat"
            >
              {{ categoryLabel(cat) }}
            </button>
          </div>
          <div class="tk-map-sort">
            <button type="button" :class="{ active: sortBy === 'syllabus' }" @click="sortBy = 'syllabus'">{{ t('考纲顺序', '科目順') }}</button>
            <button type="button" :class="{ active: sortBy === 'urgent' }" @click="sortBy = 'urgent'">{{ t('最急需补强', '優先度順') }}</button>
            <button type="button" :class="{ active: sortBy === 'weak' }" @click="sortBy = 'weak'">{{ t('掌握度从低到高', '定着率低い順') }}</button>
          </div>
        </div>

        <section v-for="group in grouped" :key="group.category" class="tk-map-group">
          <header class="tk-map-group-head">
            <h2>{{ categoryLabel(group.category) }}</h2>
            <span>{{ t(`官方占 ${group.weight} 题 · 综合掌握 ${group.masteryPct}%`, `出題数 ${group.weight} 問・定着率 ${group.masteryPct}%`) }}</span>
          </header>

          <div class="tk-map-grid">
            <article v-for="stat in group.items" :key="stat.topic.id" class="tk-map-card">
              <div class="tk-map-card-top">
                <h3>{{ topicName(stat.topic) }}</h3>
                <span class="tk-map-badge" :class="statusTag(stat).cls">{{ statusTag(stat).text }}</span>
              </div>
              <p class="tk-map-summary"><TakkenBilingualText :content="topicSummary(stat.topic)" /></p>

              <div class="tk-map-meter-row">
                <div class="tk-meter"><i :style="{ '--ratio': stat.masteryRatio, '--i': 0 }"></i></div>
                <span>{{ Math.round(stat.masteryRatio * 100) }}%</span>
              </div>

              <div class="tk-map-meta">
                <span>{{ t(`真题 ${stat.questionCount}`, `過去問 ${stat.questionCount}`) }}</span>
                <span>{{ t(`判断卡 ${stat.cardCount}`, `肢カード ${stat.cardCount}`) }}</span>
                <span>{{ t(`精讲笔记 ${stat.topicNoteCount}`, `要点ノート ${stat.topicNoteCount}`) }}</span>
                <span v-if="stat.errorRate !== null" class="tk-map-err">{{ t(`错率 ${Math.round(stat.errorRate * 100)}%`, `誤答率 ${Math.round(stat.errorRate * 100)}%`) }}</span>
              </div>

              <div class="tk-map-actions">
                <button type="button" class="tk-primary tk-sm" :disabled="stat.cardCount === 0" @click="drillCards(stat)">
                  {{ t('判断卡专项', '肢別特訓') }}
                </button>
                <button type="button" class="tk-ghost tk-sm" :disabled="stat.questionCount === 0" @click="drillQuiz(stat)">
                  {{ t('整题精练', '4肢演習') }}
                </button>
                <button type="button" class="tk-ghost tk-sm" @click="openSummary(stat)">
                  {{ t('看梳理', 'まとめ') }}<el-icon aria-hidden="true"><ArrowRight /></el-icon>
                </button>
              </div>
            </article>
          </div>
        </section>
      </div>
    </section>
  </div>
</template>
