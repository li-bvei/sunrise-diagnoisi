<script setup lang="ts">
import type { TakkenReviewTable } from '@/types/takken'
import { useTakkenDisplay } from '@/utils/takkenI18n'

defineProps<{ table: TakkenReviewTable; covered: boolean }>()
const { t } = useTakkenDisplay()
</script>

<template>
  <div class="takken-table" :style="{ '--takken-table-cols': table.headers.length }">
    <div class="takken-table-row takken-table-row--head">
      <div v-for="header in table.headers" :key="header" class="takken-table-cell">{{ header }}</div>
    </div>
    <div v-for="(row, rowIndex) in table.rows" :key="rowIndex" class="takken-table-row">
      <div v-for="(cell, cellIndex) in row" :key="cellIndex" class="takken-table-cell">
        <span class="takken-table-cell-label">{{ table.headers[cellIndex] }}</span>
        <span v-if="covered && cellIndex > 0" class="takken-covered" :aria-label="t('已遮住', '非表示')">？</span>
        <template v-else>{{ cell }}</template>
      </div>
    </div>
  </div>
</template>
