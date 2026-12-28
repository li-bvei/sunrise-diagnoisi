<script setup lang="ts">
import { computed } from 'vue'
import { takkenTagKey } from '@/data/takkenLabels'
import { classifyTakkenTag, TAKKEN_CATEGORY_ORDER, type TakkenCategory } from '@/utils/takkenCategories'
import { useTakkenDisplay } from '@/utils/takkenI18n'

const props = defineProps<{
  tags: string[]
  category: TakkenCategory | null
  tag: string | null
}>()
const emit = defineEmits<{
  'update:category': [value: TakkenCategory | null]
  'update:tag': [value: string | null]
}>()

const { t, isJaUi, categoryLabel, tagName } = useTakkenDisplay()

const categoryCounts = computed(() => {
  const counts = new Map<TakkenCategory, number>()
  for (const tag of props.tags) {
    const category = classifyTakkenTag(tag)
    counts.set(category, (counts.get(category) ?? 0) + 1)
  }
  return counts
})
const availableCategories = computed(() => TAKKEN_CATEGORY_ORDER.filter((category) => categoryCounts.value.has(category)))

/** One button per topic: spellings of the same tag in different languages are counted together. */
const tagsInCategory = computed(() => {
  const groups = new Map<string, { tag: string; key: string; name: string; count: number }>()
  for (const tag of props.tags) {
    if (classifyTakkenTag(tag) !== props.category) continue
    const key = takkenTagKey(tag)
    const group = groups.get(key) ?? { tag, key, name: tagName(tag), count: 0 }
    group.count += 1
    groups.set(key, group)
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, isJaUi.value ? 'ja' : 'zh'))
})
const activeTagKey = computed(() => (props.tag ? takkenTagKey(props.tag) : null))

function selectCategory(category: TakkenCategory | null) {
  emit('update:category', category)
  emit('update:tag', null)
}
function selectTag(tag: string | null) {
  emit('update:tag', tag)
}
</script>

<template>
  <div class="takken-tag-filter">
    <div class="filter-pills takken-pills-wrap">
      <button type="button" :class="{ active: category === null }" @click="selectCategory(null)">{{ t('全部类型', '全科目') }}</button>
      <button v-for="item in availableCategories" :key="item" type="button" :class="{ active: category === item }" @click="selectCategory(item)">
        {{ categoryLabel(item) }}（{{ categoryCounts.get(item) }}）
      </button>
    </div>
    <div v-if="category" class="filter-pills takken-tag-filter-sub takken-pills-wrap">
      <button type="button" :class="{ active: tag === null }" @click="selectTag(null)">{{ t('全部', 'すべて') }}（{{ categoryCounts.get(category) }}）</button>
      <button v-for="item in tagsInCategory" :key="item.key" type="button" :class="{ active: activeTagKey === item.key }" @click="selectTag(item.tag)">
        {{ item.name }}（{{ item.count }}）
      </button>
    </div>
  </div>
</template>
