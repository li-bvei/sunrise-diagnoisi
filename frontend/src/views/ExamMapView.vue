<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import ExamSubnav from '@/components/exam/ExamSubnav.vue'
import ExamGameHud from '@/components/exam/ExamGameHud.vue'
import type { ExamBankData, ManagedExamId } from '@/types/exam'
import type { TakkenAttemptMap } from '@/types/takken'
import {
  computeExamTopicStats,
  getExamBankSync,
  loadExamAttempts,
  loadExamBank,
} from '@/utils/examEngine'
import { useTakkenDisplay } from '@/utils/takkenI18n'

const props = defineProps<{
  examId: ManagedExamId
}>()

const router = useRouter()
const { t, both } = useTakkenDisplay()

const bank = ref<ExamBankData | null>(getExamBankSync(props.examId) ?? null)
const attempts = reactive<TakkenAttemptMap>({})

async function init(id: ManagedExamId) {
  bank.value = getExamBankSync(id) ?? (await loadExamBank(id))
  for (const k of Object.keys(attempts)) delete attempts[k]
  Object.assign(attempts, loadExamAttempts(id))
}

watch(() => props.examId, (id) => { void init(id) })
onMounted(() => { void init(props.examId) })

const stats = computed(() => (bank.value ? computeExamTopicStats(bank.value, attempts) : []))

const grouped = computed(() => {
  if (!bank.value) return []
  return bank.value.sections.map((section) => {
    const items = stats.value.filter((s) => s.topic.sectionId === section.id)
    const mastered = items.reduce((sum, s) => sum + s.masteredUnits, 0)
    const total = items.reduce((sum, s) => sum + s.totalUnits, 0)
    return {
      section,
      items,
      mastered,
      total,
      ratio: total ? Math.round((mastered / total) * 100) : 0,
    }
  })
})

function drillTopic(coreTopicId: string) {
  void router.push({ path: `/exam/${props.examId}`, query: { coreTopic: coreTopicId } })
}

function openNotes(coreTopicId: string) {
  void router.push({ path: `/exam/${props.examId}/notes`, query: { coreTopic: coreTopicId } })
}
</script>

<template>
  <div class="page-surface tk-page">
    <section class="section">
      <div class="container takken-shell tk-shell">
        <ExamSubnav :exam-id="examId" />
        <ExamGameHud :exam-id="examId" compact />

        <div v-if="!bank" class="takken-empty">
          <h3>{{ t('正在加载考点地图...', '論点マップを読み込み中...') }}</h3>
        </div>

        <template v-else>
          <header class="tk-card exam-page-intro">
            <span class="eyebrow">{{ examId === 'fe' ? t('基本情报 FE · 16 大核心考点地图', '基本情報 FE · 16 重要論点マップ') : t('日商簿记 3级・2级 · 16 大核心考点地图', '日商簿記 3級・2級 · 16 重要論点マップ') }}</span>
            <h1>{{ t('考点掌握全景图', '論点別定着マップ') }}</h1>
            <p class="tk-lead">
              {{ t('按考试科目拆解核心高频考点，直观查看待强化错题与掌握度，点击任意考点即可直达专项刷题或知识速查。', '出題分野ごとに重要論点を整理。要復習数や定着率を確認し、ワンクリックで論点特訓・まとめへ移動できます。') }}
            </p>
          </header>

          <section v-for="group in grouped" :key="group.section.id" class="tk-card exam-map-section">
            <div class="exam-map-section-head">
              <div>
                <h2>{{ both(group.section.label) }}</h2>
                <p class="tk-note">{{ both(group.section.description) }}</p>
              </div>
              <span class="exam-map-pct">{{ t(`掌握 ${group.ratio}%（${group.mastered}/${group.total}）`, `定着 ${group.ratio}%（${group.mastered}/${group.total}）`) }}</span>
            </div>

            <div class="exam-map-grid">
              <article v-for="stat in group.items" :key="stat.topic.id" class="exam-topic-card">
                <div class="exam-topic-top">
                  <strong>{{ both({ zh: stat.topic.name, ja: stat.topic.nameJa }) }}</strong>
                  <span class="exam-topic-pct">{{ Math.round(stat.masteryRatio * 100) }}%</span>
                </div>
                <p class="exam-topic-summary">{{ both({ zh: stat.topic.summary, ja: stat.topic.summaryJa }) }}</p>
                <div class="tk-meter"><i :style="{ '--ratio': stat.masteryRatio }"></i></div>
                <div class="exam-topic-badges">
                  <span>{{ t(`${stat.questionCount} 选择题`, `選択 ${stat.questionCount} 問`) }}</span>
                  <span v-if="stat.journalCount > 0">{{ t(`${stat.journalCount} 分录题`, `仕訳 ${stat.journalCount} 問`) }}</span>
                  <span v-if="stat.needsReviewUnits > 0" class="takken-weak-badge">{{ t(`待强化 ${stat.needsReviewUnits}`, `要復習 ${stat.needsReviewUnits}`) }}</span>
                  <span v-if="stat.dueTodayUnits > 0" class="takken-picker-badge priority">{{ t(`今日到期 ${stat.dueTodayUnits}`, `期限 ${stat.dueTodayUnits}`) }}</span>
                </div>
                <div class="exam-topic-actions">
                  <button type="button" class="tk-primary tk-sm" @click="drillTopic(stat.topic.id)">{{ t('专项刷题', '論点特訓') }}</button>
                  <button type="button" class="tk-ghost tk-sm" @click="openNotes(stat.topic.id)">{{ t('看知识总结', '要点を見る') }}</button>
                </div>
              </article>
            </div>
          </section>
        </template>
      </div>
    </section>
  </div>
</template>
