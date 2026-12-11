<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Close } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import { practicalToolMessages } from '@/data/practicalToolMessages'
import { useSettingsStore } from '@/stores/settings'
import type { TravelRecordDraft } from '@/types/stayRecords'
import { travelDays, validateTravelPeriod } from '@/utils/stayCalculator'
import { parsePastedTrips, parseTypedDate, tidyDate, type TripRow } from '@/utils/tripEntry'

// A small spreadsheet for entering many trips in one go: there is always an empty row waiting,
// and one button saves every filled row.
const emit = defineEmits<{ save: [trips: TravelRecordDraft[]] }>()

const settings = useSettingsStore()
const copy = computed(() => practicalToolMessages[settings.locale].stay)

const BLANK_ROWS = 3
let nextKey = 0
const newRow = (values: Partial<TripRow> = {}) => ({ key: nextKey++, exit: '', entry: '', note: '', ...values })
const blankRows = () => Array.from({ length: BLANK_ROWS }, () => newRow())

const rows = ref(blankRows())
const attempted = ref(false)
const grid = ref<HTMLElement | null>(null)

type Row = (typeof rows.value)[number]
const isBlank = (row: Row) => !row.exit.trim() && !row.entry.trim() && !row.note.trim()

watch(rows, () => {
  const last = rows.value.at(-1)
  if (!last || !isBlank(last)) rows.value.push(newRow())
}, { deep: true })

function toTrip(row: Row): TravelRecordDraft | null {
  const exitDate = parseTypedDate(row.exit)
  const entryDate = parseTypedDate(row.entry)
  if (!exitDate || !entryDate || !validateTravelPeriod(exitDate, entryDate)) return null
  return { exitDate, entryDate, exitPort: '', entryPort: '', note: row.note.trim() }
}

function status(row: Row): { text: string; error: boolean } {
  const trip = toTrip(row)
  if (trip) return { text: String(travelDays(trip.exitDate, trip.entryDate)), error: false }
  // Say nothing while a row is still being typed; complain once both dates are in, or after 保存.
  const bothTyped = row.exit.trim().length >= 8 && row.entry.trim().length >= 8
  if (!isBlank(row) && (bothTyped || attempted.value)) return { text: copy.value.rowInvalid, error: true }
  return { text: '', error: false }
}

const readyCount = computed(() => rows.value.filter((row) => toTrip(row)).length)

function save() {
  attempted.value = true
  const trips = rows.value.map(toTrip).filter((trip) => trip !== null)
  if (!trips.length) { ElMessage.error(copy.value.invalid); return }
  // Rows that could not be read stay in the grid, so nothing typed is lost.
  const leftover = rows.value.filter((row) => !isBlank(row) && !toTrip(row))
  emit('save', trips)
  rows.value = leftover.length ? [...leftover, newRow()] : blankRows()
  attempted.value = leftover.length > 0
  const saved = copy.value.savedRows.replace('{n}', String(trips.length))
  if (leftover.length) ElMessage.warning(`${saved} · ${copy.value.leftoverRows.replace('{n}', String(leftover.length))}`)
  else ElMessage.success(saved)
}

function removeRow(index: number) {
  rows.value.splice(index, 1)
  while (rows.value.length < BLANK_ROWS) rows.value.push(newRow())
}

function onPaste(event: ClipboardEvent, index: number) {
  const text = event.clipboardData?.getData('text') ?? ''
  const pasted = parsePastedTrips(text)
  // A single date pasted into a box behaves like any other paste.
  if (!pasted.length || (pasted.length === 1 && !pasted[0]!.entry)) return
  event.preventDefault()
  // Fill from this row if it is empty, otherwise add below it.
  const replace = isBlank(rows.value[index]!)
  rows.value.splice(replace ? index : index + 1, replace ? 1 : 0, ...pasted.map((row) => newRow(row)))
}

// Enter moves to the next box, as in a spreadsheet.
async function nextField(event: KeyboardEvent) {
  if (event.isComposing) return
  const from = event.target as HTMLInputElement
  await nextTick()
  const inputs = [...grid.value!.querySelectorAll('input')]
  inputs[inputs.indexOf(from) + 1]?.focus()
}
</script>

<template>
  <el-card shadow="never" class="practical-panel trip-entry no-print">
    <template #header><strong>{{ copy.entryTitle }}</strong></template>
    <p class="trip-hint">{{ copy.entryHint }}</p>

    <div ref="grid" class="trip-grid">
      <div class="trip-row trip-head" aria-hidden="true">
        <span>{{ copy.exitDate }}</span><span>{{ copy.entryDate }}</span><span class="trip-note">{{ copy.note }}</span><span>{{ copy.days }}</span><span />
      </div>
      <div v-for="(row, index) in rows" :key="row.key" class="trip-row" @paste="onPaste($event, index)" @keydown.enter.prevent="nextField">
        <el-input v-model="row.exit" class="trip-exit" inputmode="numeric" autocomplete="off" :placeholder="index === 0 ? '20260105' : copy.exitDate" :aria-label="copy.exitDate" @blur="row.exit = tidyDate(row.exit)" />
        <el-input v-model="row.entry" class="trip-entry-date" inputmode="numeric" autocomplete="off" :placeholder="index === 0 ? '20260120' : copy.entryDate" :aria-label="copy.entryDate" @blur="row.entry = tidyDate(row.entry)" />
        <el-input v-model="row.note" class="trip-note" autocomplete="off" :placeholder="copy.note" :aria-label="copy.note" />
        <span class="trip-days" :class="{ error: status(row).error }">{{ status(row).text }}</span>
        <button type="button" class="trip-remove" tabindex="-1" :aria-label="copy.remove" :disabled="isBlank(row)" @click="removeRow(index)">
          <el-icon><Close /></el-icon>
        </button>
      </div>
    </div>

    <div class="trip-actions">
      <el-button type="primary" :disabled="rows.every(isBlank)" @click="save">
        {{ copy.saveRows }}<template v-if="readyCount">（{{ readyCount }}）</template>
      </el-button>
    </div>
  </el-card>
</template>

<style scoped>
.trip-hint { margin: 0 0 14px; color: var(--color-text-secondary); font-size: 13px; }
.trip-grid { display: grid; gap: 8px; }
.trip-row { display: grid; grid-template-columns: minmax(0, 150px) minmax(0, 150px) minmax(0, 1fr) 76px 32px; align-items: center; gap: 8px; }
.trip-head { color: var(--color-text-secondary); font-size: 12px; }
.trip-days { color: var(--color-primary); font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; }
.trip-days.error { color: var(--color-danger); font-size: 12px; font-weight: 400; }
.trip-remove { display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--color-text-secondary); cursor: pointer; }
.trip-remove:hover:not(:disabled) { color: var(--color-danger); }
.trip-remove:disabled { visibility: hidden; }
.trip-actions { display: flex; justify-content: flex-end; margin-top: 14px; }

@media (max-width: 640px) {
  .trip-head { display: none; }
  .trip-row { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 32px; padding-bottom: 8px; border-bottom: 1px solid var(--color-border-light); }
  .trip-exit { grid-area: 1 / 1; }
  .trip-entry-date { grid-area: 1 / 2; }
  .trip-remove { grid-area: 1 / 3; }
  .trip-row .trip-note { grid-area: 2 / 1 / 3 / 2; grid-column: 1 / 3; }
  .trip-days { grid-area: 2 / 3; text-align: center; }
  /* 16px keeps iOS Safari from zooming the page when a field is focused */
  .trip-row :deep(input) { font-size: 16px; }
  .trip-actions .el-button { width: 100%; min-height: 44px; }
}
</style>
