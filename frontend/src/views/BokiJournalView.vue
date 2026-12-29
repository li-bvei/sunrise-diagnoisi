<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { CircleCheck, CircleClose, Delete, Plus } from '@element-plus/icons-vue'
import ExamSubnav from '@/components/exam/ExamSubnav.vue'
import ExamGameHud from '@/components/exam/ExamGameHud.vue'
import ExamKnowledgeCapsule from '@/components/exam/ExamKnowledgeCapsule.vue'
import type { BokiElement, BokiJournalGrade, BokiJournalLine, BokiJournalQuestion, ExamBankData } from '@/types/exam'
import type { TakkenAttemptMap, TakkenMistakeNotes } from '@/types/takken'
import {
  applyTakkenAnswer,
  getExamBankSync,
  gradeBokiJournal,
  isDueToday,
  loadExamAttempts,
  loadExamBank,
  loadExamNotes,
  needsReview,
  saveExamAttempts,
  saveExamNotes,
} from '@/utils/examEngine'
import { useExamGame } from '@/utils/examGame'
import { useTakkenDisplay } from '@/utils/takkenI18n'

const { displayMode, t, both } = useTakkenDisplay()
const examGame = useExamGame()

const bank = ref<ExamBankData | null>(getExamBankSync('boki') ?? null)
const attempts = reactive<TakkenAttemptMap>(loadExamAttempts('boki'))
const notes = reactive<TakkenMistakeNotes>(loadExamNotes('boki'))

const sectionFilter = ref<'all' | 'boki-3' | 'boki-2-comm' | 'boki-2-ind'>('all')
const onlyWeak = ref(false)
const currentIndex = ref(0)

interface RowDraft {
  accountJa: string
  amount: string
}

const debitRows = ref<RowDraft[]>([{ accountJa: '', amount: '' }])
const creditRows = ref<RowDraft[]>([{ accountJa: '', amount: '' }])
const grade = ref<BokiJournalGrade | null>(null)

const ELEMENT_LABELS: Record<BokiElement, { zh: string; ja: string }> = {
  asset: { zh: '资产', ja: '資産' },
  liability: { zh: '负债', ja: '負債' },
  equity: { zh: '纯资产', ja: '純資産' },
  revenue: { zh: '收益', ja: '収益' },
  expense: { zh: '费用', ja: '費用' },
}

const allJournals = computed(() => bank.value?.journalQuestions ?? [])

const filteredJournals = computed<BokiJournalQuestion[]>(() => {
  return allJournals.value.filter((q) => {
    if (sectionFilter.value !== 'all' && q.sectionId !== sectionFilter.value) return false
    if (onlyWeak.value && !needsReview(attempts[q.id]) && !isDueToday(attempts[q.id])) return false
    return true
  })
})

const current = computed(() => filteredJournals.value[currentIndex.value])
const currentTopic = computed(() =>
  bank.value && current.value ? bank.value.coreTopics.find((c) => c.id === current.value?.coreTopicId) : undefined,
)
const currentTable = computed(() => {
  if (!bank.value || !current.value) return undefined
  if (current.value.tableId) return bank.value.tables.find((tb) => tb.id === current.value?.tableId)
  return bank.value.tables.find((tb) => tb.coreTopicId === current.value?.coreTopicId)
})
const currentNextReview = computed(() => {
  const q = current.value
  if (!q) return undefined
  const due = attempts[q.id]?.nextReviewAt
  return due ? new Date(due).toLocaleDateString('sv-SE') : undefined
})

const showJa = computed(() => displayMode.value === 'ja' || displayMode.value === 'bilingual')
const showZh = computed(() => displayMode.value === 'zh' || displayMode.value === 'bilingual')

function accountLabel(accountJa: string): string {
  const found = current.value?.accountChoices.find((a) => a.ja === accountJa)
  if (!found) return accountJa
  return both({ zh: found.zh, ja: found.ja })
}

function resetDraft() {
  debitRows.value = [{ accountJa: '', amount: '' }]
  creditRows.value = [{ accountJa: '', amount: '' }]
  grade.value = null
}

function setFilter(next: 'all' | 'boki-3' | 'boki-2-comm' | 'boki-2-ind') {
  sectionFilter.value = next
  currentIndex.value = 0
  resetDraft()
}

function toggleWeakFilter() {
  onlyWeak.value = !onlyWeak.value
  currentIndex.value = 0
  resetDraft()
}

function addRow(side: 'debit' | 'credit') {
  const list = side === 'debit' ? debitRows.value : creditRows.value
  if (list.length < 4) list.push({ accountJa: '', amount: '' })
}

function removeRow(side: 'debit' | 'credit', idx: number) {
  const list = side === 'debit' ? debitRows.value : creditRows.value
  if (list.length > 1) list.splice(idx, 1)
}

function parseLines(rows: RowDraft[]): BokiJournalLine[] {
  return rows.map((r) => ({
    accountJa: r.accountJa,
    amount: Number(String(r.amount).replace(/[,，\s円¥￥]/g, '')),
  }))
}

const debitTotal = computed(() =>
  parseLines(debitRows.value).reduce((sum, l) => sum + (Number.isFinite(l.amount) && l.amount > 0 ? Math.round(l.amount) : 0), 0),
)
const creditTotal = computed(() =>
  parseLines(creditRows.value).reduce((sum, l) => sum + (Number.isFinite(l.amount) && l.amount > 0 ? Math.round(l.amount) : 0), 0),
)
const isBalanced = computed(() => debitTotal.value > 0 && debitTotal.value === creditTotal.value)

function formatYen(n: number): string {
  return n.toLocaleString('ja-JP')
}

function submitJournal() {
  const q = current.value
  if (!q || grade.value) return
  const dLines = parseLines(debitRows.value)
  const cLines = parseLines(creditRows.value)
  if (!dLines.some((l) => l.accountJa && l.amount > 0) || !cLines.some((l) => l.accountJa && l.amount > 0)) {
    ElMessage.warning(t('请至少填写一行借方科目与一行贷方科目及金额', '借方・貸方それぞれ1行以上の勘定科目と金額を入力してください'))
    return
  }
  const result = gradeBokiJournal(q, dLines, cLines)
  grade.value = result
  const wasReview = needsReview(attempts[q.id]) || isDueToday(attempts[q.id])
  attempts[q.id] = applyTakkenAnswer(attempts[q.id], result.correct)
  saveExamAttempts('boki', attempts)
  examGame.recordAnswer({ examId: 'boki', correct: result.correct, wasReviewOrTransfer: wasReview, isJournal: true })
}

function saveReason(reason: string) {
  const q = current.value
  if (!q) return
  notes[q.id] = { ...notes[q.id], reason }
  saveExamNotes('boki', notes)
}

function goPrev() {
  if (currentIndex.value > 0) {
    currentIndex.value -= 1
    resetDraft()
  }
}

function goNext() {
  if (currentIndex.value + 1 < filteredJournals.value.length) {
    currentIndex.value += 1
    resetDraft()
  }
}

onMounted(async () => {
  if (!bank.value) bank.value = await loadExamBank('boki')
})
</script>

<template>
  <div class="page-surface tk-page">
    <section class="section">
      <div class="container takken-shell tk-shell">
        <ExamSubnav exam-id="boki" />
        <ExamGameHud exam-id="boki" compact />

        <div class="boki-journal-header tk-card">
          <div class="tk-today-top">
            <span class="eyebrow">{{ t('日商簿记 · 交互式分录特训', '日商簿記 · 対話式仕訳特訓') }}</span>
            <span class="tk-bank-pill">{{ t(`共 ${filteredJournals.length} 道分录题`, `全 ${filteredJournals.length} 問`) }}</span>
          </div>
          <div class="exam-section-pills">
            <button type="button" :class="{ active: sectionFilter === 'all' }" @click="setFilter('all')">{{ t('全部级别', '全級') }}</button>
            <button type="button" :class="{ active: sectionFilter === 'boki-3' }" @click="setFilter('boki-3')">{{ t('3级商业簿记', '3級 商業簿記') }}</button>
            <button type="button" :class="{ active: sectionFilter === 'boki-2-comm' }" @click="setFilter('boki-2-comm')">{{ t('2级商业簿记', '2級 商業簿記') }}</button>
            <button type="button" :class="{ active: sectionFilter === 'boki-2-ind' }" @click="setFilter('boki-2-ind')">{{ t('2级工业簿记', '2級 工業簿記') }}</button>
            <button type="button" :class="{ active: onlyWeak }" @click="toggleWeakFilter">{{ t('只练错题/到期', '要復習・期限のみ') }}</button>
          </div>
        </div>

        <div v-if="!current" class="takken-empty">
          <h3>{{ t('当前筛选范围暂无分录题', 'この条件に該当する仕訳問題がありません') }}</h3>
          <button v-if="onlyWeak" type="button" class="tk-ghost" @click="toggleWeakFilter">{{ t('显示全部题目', 'すべての問題を表示') }}</button>
        </div>

        <div v-else class="takken-card boki-journal-card" :class="{ 'is-right': grade?.correct, 'is-wrong': grade && !grade.correct }">
          <div class="takken-card-head">
            <span v-if="currentTopic" class="takken-tag">{{ both({ zh: currentTopic.name, ja: currentTopic.nameJa }) }}</span>
            <span class="takken-title">{{ current.title }}</span>
            <span class="boki-progress-chip">{{ currentIndex + 1 }} / {{ filteredJournals.length }}</span>
          </div>

          <div class="exam-stem-block">
            <p v-if="showJa" class="takken-stem" lang="ja">{{ current.promptJa }}</p>
            <p v-if="showZh" class="exam-stem-zh">{{ current.promptZh }}</p>
          </div>

          <div class="boki-choice-chips">
            <span class="boki-choice-label">{{ t('本题备选会计科目（含五要素提示）', '使用可能な勘定科目（5要素ヒント）') }}：</span>
            <div class="boki-chip-list">
              <span v-for="acc in current.accountChoices" :key="acc.ja" class="boki-acc-chip" :class="acc.element">
                {{ both({ zh: acc.zh, ja: acc.ja }) }}
                <em>{{ t(ELEMENT_LABELS[acc.element].zh, ELEMENT_LABELS[acc.element].ja) }}</em>
              </span>
            </div>
          </div>

          <div class="boki-entry-grid">
            <!-- DEBIT -->
            <div class="boki-side">
              <div class="boki-side-head">
                <strong>{{ t('借方（左）', '借方（左）') }}</strong>
                <button v-if="!grade && debitRows.length < 4" type="button" class="tk-mini-btn" @click="addRow('debit')">
                  <el-icon><Plus /></el-icon>{{ t('加一行', '行追加') }}
                </button>
              </div>
              <div v-for="(row, idx) in debitRows" :key="`d-${idx}`" class="boki-entry-row">
                <select v-model="row.accountJa" class="boki-select" :disabled="!!grade">
                  <option value="">{{ t('选择借方科目', '借方科目を選択') }}</option>
                  <option v-for="acc in current.accountChoices" :key="acc.ja" :value="acc.ja">
                    {{ both({ zh: acc.zh, ja: acc.ja }) }}
                  </option>
                </select>
                <input
                  v-model="row.amount"
                  type="text"
                  inputmode="numeric"
                  class="boki-amount"
                  :disabled="!!grade"
                  :placeholder="t('金额', '金額')"
                >
                <button v-if="!grade && debitRows.length > 1" type="button" class="boki-del-btn" :aria-label="t('删除行', '行を削除')" @click="removeRow('debit', idx)">
                  <el-icon><Delete /></el-icon>
                </button>
              </div>
              <div class="boki-side-total">
                <span>{{ t('借方合计', '借方合計') }}</span>
                <strong>{{ formatYen(debitTotal) }}</strong>
              </div>
            </div>

            <!-- CREDIT -->
            <div class="boki-side">
              <div class="boki-side-head">
                <strong>{{ t('贷方（右）', '貸方（右）') }}</strong>
                <button v-if="!grade && creditRows.length < 4" type="button" class="tk-mini-btn" @click="addRow('credit')">
                  <el-icon><Plus /></el-icon>{{ t('加一行', '行追加') }}
                </button>
              </div>
              <div v-for="(row, idx) in creditRows" :key="`c-${idx}`" class="boki-entry-row">
                <select v-model="row.accountJa" class="boki-select" :disabled="!!grade">
                  <option value="">{{ t('选择贷方科目', '貸方科目を選択') }}</option>
                  <option v-for="acc in current.accountChoices" :key="acc.ja" :value="acc.ja">
                    {{ both({ zh: acc.zh, ja: acc.ja }) }}
                  </option>
                </select>
                <input
                  v-model="row.amount"
                  type="text"
                  inputmode="numeric"
                  class="boki-amount"
                  :disabled="!!grade"
                  :placeholder="t('金额', '金額')"
                >
                <button v-if="!grade && creditRows.length > 1" type="button" class="boki-del-btn" :aria-label="t('删除行', '行を削除')" @click="removeRow('credit', idx)">
                  <el-icon><Delete /></el-icon>
                </button>
              </div>
              <div class="boki-side-total">
                <span>{{ t('贷方合计', '貸方合計') }}</span>
                <strong>{{ formatYen(creditTotal) }}</strong>
              </div>
            </div>
          </div>

          <div class="boki-balance-bar" :class="{ ok: isBalanced, warn: (debitTotal > 0 || creditTotal > 0) && !isBalanced }">
            <span v-if="isBalanced">{{ t(`借贷平衡 ✓（合计 ${formatYen(debitTotal)}）`, `貸借一致 ✓（合計 ${formatYen(debitTotal)}）`) }}</span>
            <span v-else-if="debitTotal > 0 || creditTotal > 0">{{ t(`借贷差额 ${formatYen(Math.abs(debitTotal - creditTotal))}，请检查金额`, `貸借差額 ${formatYen(Math.abs(debitTotal - creditTotal))} があります`) }}</span>
            <span v-else>{{ t('填写借方与贷方的科目及金额（支持复合分录加行）', '借方・貸方の勘定科目と金額を入力してください（複合仕訳は行追加可）') }}</span>
          </div>

          <div v-if="!grade" class="takken-flip">
            <button type="button" class="tk-primary" @click="submitJournal">{{ t('提交核对分录', '仕訳を判定する') }}</button>
            <button type="button" class="tk-ghost" @click="resetDraft">{{ t('清空重填', 'クリア') }}</button>
          </div>

          <div v-else class="takken-feedback" :class="grade.correct ? 'correct' : 'wrong'" aria-live="polite">
            <div class="takken-feedback-title" :class="grade.correct ? 'correct' : 'wrong'">
              <el-icon><CircleCheck v-if="grade.correct" /><CircleClose v-else /></el-icon>
              {{ grade.correct ? t('分录完全正确！', '仕訳正解！') : t('分录有误，请核对标准答案', '不正解・正解の仕訳を確認しましょう') }}
            </div>

            <div class="boki-solution-box">
              <div class="boki-solution-col">
                <span class="tk-capsule-label">{{ t('标准借方', '正解（借方）') }}</span>
                <div v-for="line in current.debit" :key="`sd-${line.accountJa}`" class="boki-solution-line">
                  <span>{{ accountLabel(line.accountJa) }}</span>
                  <strong>{{ formatYen(line.amount) }}</strong>
                </div>
              </div>
              <div class="boki-solution-col">
                <span class="tk-capsule-label">{{ t('标准贷方', '正解（貸方）') }}</span>
                <div v-for="line in current.credit" :key="`sc-${line.accountJa}`" class="boki-solution-line">
                  <span>{{ accountLabel(line.accountJa) }}</span>
                  <strong>{{ formatYen(line.amount) }}</strong>
                </div>
              </div>
            </div>

            <ExamKnowledgeCapsule
              :item-key="current.id"
              :topic="currentTopic"
              :explain-zh="current.explainZh"
              :explain-ja="current.explainJa"
              :takeaway-zh="current.takeawayZh"
              :takeaway-ja="current.takeawayJa"
              :variants="current.variants"
              :table="currentTable"
              :emphasize="!grade.correct"
              :note="notes[current.id]"
              :next-review="currentNextReview"
              @reason="saveReason"
            />
          </div>

          <div class="boki-nav-row">
            <button type="button" class="tk-ghost" :disabled="currentIndex === 0" @click="goPrev">{{ t('上一题', '前の問題') }}</button>
            <button type="button" class="tk-ghost" v-if="grade" @click="resetDraft">{{ t('再填一次', 'もう一度入力') }}</button>
            <button type="button" class="tk-primary" :disabled="currentIndex + 1 >= filteredJournals.length" @click="goNext">{{ t('下一题', '次の問題') }}</button>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>
