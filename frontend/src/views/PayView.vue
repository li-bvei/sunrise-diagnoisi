<script setup lang="ts">
import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Download, Share } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import PayDocument from '@/components/pay/PayDocument.vue'
import { PREFECTURE_HEALTH_RATES } from '@/data/financialParameters'
import { practicalToolMessages } from '@/data/practicalToolMessages'
import { useSettingsStore } from '@/stores/settings'
import { buildFilename, downloadBlob, downloadCsv, payslipToCsv, rowsToCsv } from '@/utils/csv'
import { issueDate, localDateStamp } from '@/utils/dateStamp'
import { formatYen } from '@/utils/financialCalculator'
import { formatIncomeManYen, formatInteger, parseIncomeManYenInput, parseIntegerInput } from '@/utils/numericInput'
import { calculatePay, toPayslipData, type PayKind } from '@/utils/payDocument'
import { renderSheetToPdf } from '@/utils/payslipPdf'

const MAX_MONTHLY_YEN = 10_000_000

const settings = useSettingsStore()
const copy = computed(() => practicalToolMessages[settings.locale])
const money = (value: number) => formatYen(value, settings.locale)

const kind = ref<PayKind>(useRoute().query.type === 'executive' ? 'executive' : 'employee')
const kindOptions = computed(() => [
  { label: copy.value.pay.employee, value: 'employee' },
  { label: copy.value.pay.executive, value: 'executive' },
])

// Each kind keeps its own amount, so switching back and forth does not lose what was typed.
const amountText = reactive<Record<PayKind, string>>({ employee: '35', executive: '600' })
// "35." while typing "35.5" must not blank the document.
const amount = computed(() => parseIncomeManYenInput(amountText[kind.value].replace(/[.．]$/, '')) ?? 0)

// Executives are usually old enough for 介護保険, so they start at 45.
const age = reactive<Record<PayKind, number>>({ employee: 35, executive: 45 })
const form = reactive({ prefecture: '大阪府', includeCare: false, dependentCount: 0 })
watch(() => age[kind.value], (value) => { form.includeCare = value >= 40 && value < 65 }, { immediate: true })

type AllowanceKey = 'commutingAllowance' | 'taxableAllowance' | 'otherNonTaxableAllowance'
const allowanceText = reactive<Record<AllowanceKey, string>>({ commutingAllowance: '', taxableAllowance: '', otherNonTaxableAllowance: '' })
const allowance = (key: AllowanceKey) => (kind.value === 'employee' ? parseIntegerInput(allowanceText[key], MAX_MONTHLY_YEN) ?? 0 : 0)
const allowanceFields = computed(() => [
  { key: 'commutingAllowance' as const, label: copy.value.salary.commuting, hint: copy.value.salary.commutingHint },
  { key: 'taxableAllowance' as const, label: copy.value.salary.taxableAllowance, hint: copy.value.salary.taxableAllowanceHint },
  { key: 'otherNonTaxableAllowance' as const, label: copy.value.salary.otherAllowance, hint: copy.value.salary.otherAllowanceHint },
])
function formatAllowance(key: AllowanceKey) {
  const value = parseIntegerInput(allowanceText[key], MAX_MONTHLY_YEN)
  allowanceText[key] = value ? formatInteger(value) : ''
}

const residentText = ref('')
const residentOverride = computed(() => parseIntegerInput(residentText.value, MAX_MONTHLY_YEN))
watch(kind, () => { residentText.value = '' })

const labels = computed(() => {
  const { payslip, salary, common, pay } = copy.value
  return {
    companyPay: kind.value === 'executive' ? pay.companyPayExecutive : pay.companyPayEmployee,
    companyHealth: pay.companyHealth, companyPension: pay.companyPension,
    companyChild: pay.companyChild, companyEmployment: pay.companyEmployment,
    base: payslip.base,
    commutingNonTaxable: salary.commutingNonTaxable, commutingTaxable: salary.commutingTaxable,
    taxableAllowance: salary.taxableAllowance, otherAllowance: salary.otherAllowance,
    health: salary.health, pension: salary.pension, employment: salary.employment,
    incomeTax: salary.incomeTax, residentTax: salary.residentTax, estimated: common.estimated,
  }
})

const result = computed(() => calculatePay({
  kind: kind.value, amount: amount.value, age: age[kind.value], ...form,
  commutingAllowance: allowance('commutingAllowance'),
  taxableAllowance: allowance('taxableAllowance'),
  otherNonTaxableAllowance: allowance('otherNonTaxableAllowance'),
  residentTaxMonthly: residentOverride.value,
}, labels.value))

// What goes into the document.
const include = reactive({ monthly: true, annual: true, company: true, cost: true, employer: false })

const names = computed(() => (kind.value === 'employee'
  ? { report: copy.value.salary.reportName, monthly: copy.value.salary.breakdown, annual: copy.value.salary.annualBreakdown }
  : { report: copy.value.executive.reportName, monthly: copy.value.executive.monthlyBreakdown, annual: copy.value.executive.annualBreakdown }))

const sections = computed(() => {
  const r = result.value
  if (!r) return []
  return [
    ...(include.monthly ? [{ key: 'monthly', heading: names.value.monthly, period: r.monthly }] : []),
    ...(include.annual ? [{ key: 'annual', heading: names.value.annual, period: r.annual }] : []),
  ]
})

// 役員 only: what the owner pays in tax and insurance on their own compensation.
const cost = computed(() => {
  const r = result.value
  if (!r || kind.value !== 'executive' || !include.cost) return null
  const { pay } = copy.value
  const personal = r.annual.totalDeduction
  return {
    title: pay.costTitle,
    parts: include.employer
      ? [{ label: pay.personal, value: personal }, { label: pay.employer, value: r.employerInsuranceAnnual }]
      : [],
    total: personal + (include.employer ? r.employerInsuranceAnnual : 0),
  }
})

const company = computed(() => {
  const r = result.value
  if (!r || !include.company) return null
  const { pay } = copy.value
  return {
    heading: pay.companyTitle,
    columns: [pay.item, pay.perMonth, pay.perYear],
    rows: r.companyRows,
    totalLabel: pay.companyTotal,
    totalMonthly: r.companyCostMonthly,
    totalAnnual: r.companyCostAnnual,
  }
})

const conditionLines = computed(() => {
  const { common, payslip, executive } = copy.value
  const amounts = kind.value === 'executive'
    ? [`${executive.compensationAnnual}：${money(amount.value)}`]
    : [
        `${common.salary}：${money(amount.value)}`,
        ...allowanceFields.value.filter((field) => allowance(field.key) > 0).map((field) => `${field.label}：${money(allowance(field.key))}`),
      ]
  return [
    amounts.join('　'),
    [
      `${common.age}：${age[kind.value]}${payslip.ageUnit}`,
      `${common.prefecture}：${form.prefecture}`,
      `${common.dependents}：${form.dependentCount}${payslip.peopleUnit}`,
      ...(form.includeCare ? [payslip.careIncluded] : []),
    ].join('　'),
    issueDate(),
  ]
})

const hasContent = computed(() => sections.value.length > 0 || company.value !== null || cost.value !== null)

const filename = (extension: 'pdf' | 'csv') => buildFilename([
  names.value.report,
  sections.value.length === 1 && !company.value ? sections.value[0]!.heading : '',
  `${formatIncomeManYen(amount.value)}万円`,
  localDateStamp(),
], extension)

const sheet = ref<InstanceType<typeof PayDocument> | null>(null)
const busy = ref(false)
// A PDF that is already built, so a second tap can open the share sheet immediately.
const readyFile = shallowRef<File | null>(null)
watch([conditionLines, sections, company, cost], () => { readyFile.value = null })

async function createPdf(): Promise<File> {
  const copyOfSheet = (sheet.value!.$el as HTMLElement).cloneNode(true) as HTMLElement
  copyOfSheet.classList.add('is-export')
  const name = filename('pdf')
  const blob = await renderSheetToPdf(copyOfSheet, names.value.report, settings.dictionary.brand)
  return new File([blob], name, { type: 'application/pdf' })
}

async function withPdf(action: (file: File) => void | Promise<void>) {
  if (busy.value || !sheet.value) return
  busy.value = true
  try {
    readyFile.value ??= await createPdf()
    await action(readyFile.value)
  } catch {
    ElMessage.error(copy.value.payslip.pdfFailed)
  } finally {
    busy.value = false
  }
}

const downloadPdf = () => withPdf((file) => {
  downloadBlob(file.name, file)
  ElMessage.success(copy.value.payslip.pdfDownloaded)
})

// Phones can hand the file straight to LINE / WeChat / mail.
function detectFileShare(): boolean {
  try {
    return window.matchMedia('(pointer: coarse)').matches
      && Boolean(navigator.canShare?.({ files: [new File([''], 'a.pdf', { type: 'application/pdf' })] }))
  } catch {
    return false
  }
}
const canShare = detectFileShare()

const sharePdf = () => withPdf(async (file) => {
  try {
    await navigator.share({ files: [file] })
  } catch (error) {
    const name = (error as DOMException).name
    if (name === 'AbortError') return
    // Building the PDF can outlast the tap that allows sharing; the next tap uses the finished file.
    if (name === 'NotAllowedError') ElMessage.info(copy.value.pay.sendAgain)
    else downloadBlob(file.name, file)
  }
})

function downloadAsCsv() {
  const blocks = sections.value.map((section) => {
    const title = `${names.value.report} · ${section.heading}`
    return `"${title}"\n${payslipToCsv(toPayslipData(section.period, title, copy.value.payslip)).slice(1)}`
  })
  const c = company.value
  if (c) {
    blocks.push(rowsToCsv([
      [`${names.value.report} · ${c.heading}`],
      c.columns,
      ...c.rows.map((row) => [row.label, row.monthly, row.annual]),
      [c.totalLabel, c.totalMonthly, c.totalAnnual],
    ]).slice(1))
  }
  downloadCsv(filename('csv'), `﻿${blocks.join('\n\n')}`)
  ElMessage.success(copy.value.payslip.downloaded)
}
</script>

<template>
  <div class="pay-page">
    <div class="container pay-layout">
      <aside class="pay-inputs no-print">
        <h1>{{ copy.pay.title }}</h1>
        <el-segmented v-model="kind" :options="kindOptions" block />

        <el-form label-position="top" @submit.prevent>
          <el-form-item :label="kind === 'employee' ? copy.common.salary : copy.executive.compensationAnnual">
            <el-input v-model="amountText[kind]" class="pay-amount" size="large" inputmode="decimal" autocomplete="off">
              <template #append>{{ copy.common.wan }}</template>
            </el-input>
          </el-form-item>
          <div class="pay-pair">
            <el-form-item :label="copy.common.age">
              <el-input-number v-model="age[kind]" :min="15" :max="99" />
            </el-form-item>
            <el-form-item :label="copy.common.dependents">
              <el-input-number v-model="form.dependentCount" :min="0" :max="10" />
            </el-form-item>
          </div>
          <el-form-item :label="copy.common.prefecture">
            <el-select v-model="form.prefecture" filterable>
              <el-option v-for="(_, prefecture) in PREFECTURE_HEALTH_RATES" :key="prefecture" :label="prefecture" :value="prefecture" />
            </el-select>
          </el-form-item>
          <el-checkbox v-model="form.includeCare">{{ copy.common.care }}</el-checkbox>

          <details v-if="kind === 'employee'" class="pay-more">
            <summary>{{ copy.salary.allowanceTitle }}</summary>
            <el-form-item v-for="field in allowanceFields" :key="field.key" :label="field.label">
              <el-input v-model="allowanceText[field.key]" inputmode="numeric" autocomplete="off" placeholder="0" @blur="formatAllowance(field.key)">
                <template #append>{{ copy.common.yen }}</template>
              </el-input>
              <p class="pay-hint">{{ field.hint }}</p>
            </el-form-item>
          </details>

          <el-form-item :label="copy.pay.residentLabel" class="pay-resident">
            <el-input v-model="residentText" inputmode="numeric" autocomplete="off" :placeholder="result && residentOverride === null ? `${copy.pay.residentAuto}${money(result.residentTaxMonthly)}` : ''">
              <template #append>{{ copy.common.yen }}</template>
            </el-input>
          </el-form-item>
        </el-form>

        <dl v-if="result" class="pay-reference">
          <div><dt>{{ copy.pay.companyMonthly }}</dt><dd>{{ money(result.companyCostMonthly) }}</dd></div>
          <div><dt>{{ copy.pay.companyAnnual }}</dt><dd>{{ money(result.companyCostAnnual) }}</dd></div>
          <div><dt>{{ copy.salary.healthGrade }}</dt><dd>{{ result.healthGrade.grade }} {{ copy.common.grade }}</dd></div>
          <div><dt>{{ copy.salary.pensionGrade }}</dt><dd>{{ result.pensionGrade.grade }} {{ copy.common.grade }}</dd></div>
          <div v-if="result.toNextGrade !== null"><dt>{{ copy.salary.toNextGrade }}</dt><dd>{{ money(result.toNextGrade) }}</dd></div>
        </dl>
      </aside>

      <div class="pay-output">
        <div class="pay-toolbar no-print">
          <div class="pay-include">
            <el-checkbox v-model="include.monthly">{{ names.monthly }}</el-checkbox>
            <el-checkbox v-model="include.annual">{{ names.annual }}</el-checkbox>
            <el-checkbox v-model="include.company">{{ copy.pay.companyTitle }}</el-checkbox>
            <template v-if="kind === 'executive'">
              <el-checkbox v-model="include.cost">{{ copy.pay.includeCost }}</el-checkbox>
              <el-checkbox v-model="include.employer" :disabled="!include.cost">{{ copy.pay.includeEmployer }}</el-checkbox>
            </template>
          </div>
          <div class="pay-actions">
            <el-button text :disabled="!result || (!sections.length && !company)" @click="downloadAsCsv">CSV</el-button>
            <el-button v-if="canShare" :icon="Share" :loading="busy" :disabled="!result || !hasContent" @click="sharePdf">{{ copy.pay.send }}</el-button>
            <el-button type="primary" :icon="Download" :loading="busy" :disabled="!result || !hasContent" @click="downloadPdf">{{ copy.payslip.downloadPdf }}</el-button>
          </div>
        </div>

        <PayDocument
          v-if="result && hasContent"
          ref="sheet"
          :title="names.report"
          :brand="settings.dictionary.brand"
          :lines="conditionLines"
          :sections="sections"
          :cost="cost"
          :company="company"
          :words="copy.payslip"
          :format="money"
        />
        <el-empty v-else :description="result ? copy.pay.nothingSelected : copy.pay.empty" />
      </div>
    </div>

    <!-- Phones: the result and the one action stay in reach while editing the inputs above. -->
    <div v-if="result" class="pay-bar no-print">
      <div><span>{{ copy.pay.netMonthly }}</span><strong>{{ money(result.monthly.netPay) }}</strong></div>
      <el-button type="primary" size="large" :icon="canShare ? Share : Download" :loading="busy" :disabled="!hasContent" @click="canShare ? sharePdf() : downloadPdf()">
        {{ canShare ? copy.pay.send : copy.payslip.downloadPdf }}
      </el-button>
    </div>
  </div>
</template>

<style scoped>
.pay-page { padding: 24px 0 40px; }
.pay-layout { display: grid; grid-template-columns: 340px minmax(0, 1fr); align-items: start; gap: 24px; }
.pay-inputs { position: sticky; top: 84px; max-height: calc(100vh - 100px); overflow-y: auto; padding: 20px; border: 1px solid var(--color-border-light); border-radius: var(--radius-md); background: var(--color-card); }
.pay-inputs h1 { margin: 0 0 12px; font-size: 20px; font-weight: 600; }
.pay-inputs .el-segmented { margin-bottom: 14px; }
.pay-inputs :deep(.el-form-item) { margin-bottom: 12px; }
.pay-inputs .el-select, .pay-inputs .el-input-number { width: 100%; }
.pay-amount :deep(input) { font-size: 20px; font-weight: 600; }
.pay-pair { display: grid; grid-template-columns: 1fr 1fr; gap: 0 12px; }
.pay-more { margin: 6px 0 12px; border-top: 1px solid var(--color-border-light); border-bottom: 1px solid var(--color-border-light); }
.pay-more summary { padding: 8px 0; color: var(--color-primary); font-size: 14px; cursor: pointer; }
.pay-hint { margin: 5px 0 0; color: var(--color-text-secondary); font-size: 12px; line-height: 1.6; }
.pay-resident { margin-top: 10px; }
.pay-reference { margin: 4px 0 0; padding-top: 12px; border-top: 1px solid var(--color-border-light); font-size: 13px; }
.pay-reference div { display: flex; justify-content: space-between; gap: 12px; padding: 3px 0; }
.pay-reference dt { color: var(--color-text-secondary); }
.pay-reference dd { margin: 0; font-variant-numeric: tabular-nums; }
.pay-output { min-width: 0; }
.pay-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; margin-bottom: 12px; }
.pay-include { display: flex; flex-wrap: wrap; gap: 0 16px; }
.pay-include .el-checkbox { margin-right: 0; }
.pay-actions { display: flex; gap: 8px; margin-left: auto; }
.pay-actions .el-button { margin-left: 0; }
.pay-bar { display: none; }

@media (max-width: 900px) {
  .pay-page { padding: 14px 0 100px; }
  .pay-layout { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .pay-inputs { position: static; max-height: none; padding: 16px; }
  /* 16px keeps iOS Safari from zooming the page when a field is focused */
  .pay-inputs :deep(input) { font-size: 16px; }
  .pay-amount :deep(input) { font-size: 20px; }
  .pay-bar { position: fixed; z-index: 20; right: 0; bottom: 0; left: 0; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 16px calc(10px + env(safe-area-inset-bottom)); border-top: 1px solid var(--color-border); background: rgba(255, 255, 255, .96); }
  .pay-bar span { display: block; color: var(--color-text-secondary); font-size: 12px; }
  .pay-bar strong { font-size: 21px; font-variant-numeric: tabular-nums; }
}

@media print {
  .pay-page { padding: 0; }
  .pay-layout { display: block; }
}
</style>
