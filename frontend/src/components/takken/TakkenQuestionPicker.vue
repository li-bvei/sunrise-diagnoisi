<script setup lang="ts">
import { computed, ref } from 'vue'
import { Search } from '@element-plus/icons-vue'
import type { TakkenAttemptMap, TakkenQuestion } from '@/types/takken'
import { filterTakkenQuestions, parseQuestionMeta, takkenQuestionStatus, type TakkenQuestionStatusFilter } from '@/utils/takkenQuestionModel'
import { classifyTakkenTag, TAKKEN_CATEGORY_ORDER, type TakkenCategory } from '@/utils/takkenCategories'
import { resolveCoreTopic } from '@/utils/takkenKnowledge'
import { useTakkenDisplay } from '@/utils/takkenI18n'

const props = defineProps<{
  modelValue: boolean
  questions: TakkenQuestion[]
  attempts: TakkenAttemptMap
  favorites: Set<string>
}>()
const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  select: [questionId: string]
}>()

const { t, categoryLabel, topicName } = useTakkenDisplay()

const keyword = ref('')
const statusFilter = ref<TakkenQuestionStatusFilter>('all')
const categoryFilter = ref<TakkenCategory | 'all'>('all')
const eraFilter = ref<string | 'all'>('all')

const eraOptions = computed(() => {
  const set = new Set<string>()
  for (const question of props.questions) set.add(parseQuestionMeta(question.title).era)
  return [...set]
})

const categoryOptions = computed(() => {
  const set = new Set<TakkenCategory>()
  for (const question of props.questions) set.add(classifyTakkenTag(question.tag))
  return TAKKEN_CATEGORY_ORDER.filter((category) => set.has(category))
})

function statusOf(id: string) {
  return takkenQuestionStatus(id, props.attempts)
}

const filteredQuestions = computed(() =>
  filterTakkenQuestions(props.questions, props.attempts, props.favorites, {
    keyword: keyword.value,
    category: categoryFilter.value,
    era: eraFilter.value,
    status: statusFilter.value,
  }),
)

function resultIcon(id: string): string {
  const record = props.attempts[id]
  if (!record?.lastResult) return '—'
  return record.lastResult === 'correct' ? '✓' : '✗'
}

function close() {
  emit('update:modelValue', false)
}
function pick(id: string) {
  emit('select', id)
  close()
}
</script>

<template>
  <el-drawer class="takken-picker-drawer" :model-value="modelValue" :title="t('选择题目', '問題を選択')" size="min(480px, 100%)" @update:model-value="emit('update:modelValue', $event)">
    <div class="takken-picker">
      <el-input v-model="keyword" :placeholder="t('搜索题干、标签或题号', '問題文・論点・年度で検索')" clearable :prefix-icon="Search" />

      <div class="takken-picker-row">
        <el-select v-model="categoryFilter" :placeholder="t('大科目', '科目')">
          <el-option :label="t('全部科目', '全科目')" value="all" />
          <el-option v-for="category in categoryOptions" :key="category" :label="categoryLabel(category)" :value="category" />
        </el-select>
        <el-select v-model="eraFilter" :placeholder="t('年份', '年度')">
          <el-option :label="t('全部年份', '全年度')" value="all" />
          <el-option v-for="era in eraOptions" :key="era" :label="era" :value="era" />
        </el-select>
      </div>

      <div class="filter-pills takken-pills-wrap takken-picker-status">
        <button type="button" :class="{ active: statusFilter === 'all' }" @click="statusFilter = 'all'">{{ t('全部', 'すべて') }}</button>
        <button type="button" :class="{ active: statusFilter === 'new' }" @click="statusFilter = 'new'">{{ t('新题', '新着') }}</button>
        <button type="button" :class="{ active: statusFilter === 'unpracticed' }" @click="statusFilter = 'unpracticed'">{{ t('未练习', '未演習') }}</button>
        <button type="button" :class="{ active: statusFilter === 'needsReview' }" @click="statusFilter = 'needsReview'">{{ t('仍需复习', '要復習') }}</button>
        <button type="button" :class="{ active: statusFilter === 'mastered' }" @click="statusFilter = 'mastered'">{{ t('已掌握', '定着済') }}</button>
        <button type="button" :class="{ active: statusFilter === 'favorite' }" @click="statusFilter = 'favorite'">{{ t('已收藏', 'お気に入り') }}</button>
        <button type="button" :class="{ active: statusFilter === 'dueToday' }" @click="statusFilter = 'dueToday'">{{ t('今日到期', '本日期限') }}</button>
      </div>

      <p class="takken-picker-count">{{ t(`共 ${filteredQuestions.length} 题`, `全 ${filteredQuestions.length} 問`) }}</p>

      <div class="takken-picker-list">
        <button v-for="question in filteredQuestions" :key="question.id" type="button" class="takken-picker-item" @click="pick(question.id)">
          <div class="takken-picker-item-head">
            <span class="takken-picker-title">{{ question.title }}</span>
            <span class="takken-picker-result" :class="attempts[question.id]?.lastResult">{{ resultIcon(question.id) }}</span>
          </div>
          <div class="takken-picker-item-meta">
            <span>{{ categoryLabel(classifyTakkenTag(question.tag)) }}</span>
            <span>{{ topicName(resolveCoreTopic(question.tag, question.title, question.stem)) }}</span>
          </div>
          <div class="takken-picker-item-foot">
            <span class="takken-picker-badge" :class="statusOf(question.id)">
              {{ statusOf(question.id) === 'mastered' ? t('已掌握', '定着済') : statusOf(question.id) === 'needsReview' ? t('仍需复习', '要復習') : t('未练习', '未演習') }}
            </span>
            <span v-if="question.isNew && !attempts[question.id]" class="takken-picker-badge new">{{ t('新题', '新着') }}</span>
            <span v-if="question.timesReported >= 2" class="takken-picker-badge priority">🔥 {{ t('重点', '要注意') }} ×{{ question.timesReported }}</span>
            <span v-if="favorites.has(question.id)" class="takken-picker-badge favorite">{{ t('已收藏', 'お気に入り') }}</span>
            <span class="takken-picker-attempts">{{ t(`已答 ${attempts[question.id]?.attempts ?? 0} 次`, `演習 ${attempts[question.id]?.attempts ?? 0} 回`) }}</span>
          </div>
        </button>
        <p v-if="filteredQuestions.length === 0" class="takken-picker-empty">{{ t('没有符合条件的题目，换个筛选条件试试。', '条件に一致する問題がありません。') }}</p>
      </div>
    </div>
  </el-drawer>
</template>
