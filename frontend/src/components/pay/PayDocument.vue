<script setup lang="ts">
import type { CompanyRow, PayslipWords, PayPeriod } from '@/utils/payDocument'

// The sheet the customer receives. It is the on-screen preview, the printed page and (cloned with
// .is-export) the downloaded PDF, so all three are the same thing by construction.
defineProps<{
  title: string
  brand: string
  lines: string[]
  sections: { key: string; heading: string; period: PayPeriod }[]
  cost: { title: string; parts: { label: string; value: number }[]; total: number } | null
  company: { heading: string; columns: string[]; rows: CompanyRow[]; totalLabel: string; totalMonthly: number; totalAnnual: number } | null
  words: PayslipWords
  format: (value: number) => string
}>()

const rows = (period: PayPeriod) => Array.from(
  { length: Math.max(period.payments.length, period.deductions.length) },
  (_, index) => ({ payment: period.payments[index], deduction: period.deductions[index] }),
)
</script>

<template>
  <article class="pay-sheet">
    <header class="sheet-head">
      <h2>{{ title }}</h2>
      <span>{{ brand }}</span>
    </header>
    <div class="sheet-meta">
      <p v-for="line in lines" :key="line">{{ line }}</p>
    </div>

    <div v-if="cost" class="sheet-cost">
      <div class="sheet-cost-total">
        <span>{{ cost.title }}</span>
        <strong>{{ format(cost.total) }}</strong>
      </div>
      <p v-if="cost.parts.length">
        <span v-for="part in cost.parts" :key="part.label">{{ part.label }} {{ format(part.value) }}</span>
      </p>
    </div>

    <section v-for="section in sections" :key="section.key" class="sheet-section">
      <h3>{{ section.heading }}</h3>
      <div class="payslip-wrap">
        <table class="payslip-table">
          <thead>
            <tr>
              <th>{{ words.paymentItem }}</th>
              <th class="amount">{{ words.amount }}</th>
              <th>{{ words.deductionItem }}</th>
              <th class="amount">{{ words.amount }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, index) in rows(section.period)" :key="index">
              <td>{{ row.payment?.label }}</td>
              <td class="amount">{{ row.payment ? format(row.payment.value) : '' }}</td>
              <td>{{ row.deduction?.label }}</td>
              <td class="amount">{{ row.deduction ? format(row.deduction.value) : '' }}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr class="payslip-subtotal">
              <td>{{ words.totalPayment }}</td>
              <td class="amount">{{ format(section.period.totalPayment) }}</td>
              <td>{{ words.totalDeduction }}</td>
              <td class="amount">{{ format(section.period.totalDeduction) }}</td>
            </tr>
            <tr class="payslip-net">
              <td colspan="3">{{ words.netPay }}</td>
              <td class="amount">{{ format(section.period.netPay) }}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>

    <section v-if="company" class="sheet-section">
      <h3>{{ company.heading }}</h3>
      <div class="payslip-wrap">
        <table class="payslip-table company-table">
          <thead>
            <tr>
              <th>{{ company.columns[0] }}</th>
              <th class="amount">{{ company.columns[1] }}</th>
              <th class="amount">{{ company.columns[2] }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in company.rows" :key="row.label">
              <td>{{ row.label }}</td>
              <td class="amount">{{ format(row.monthly) }}</td>
              <td class="amount">{{ format(row.annual) }}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr class="company-total">
              <td>{{ company.totalLabel }}</td>
              <td class="amount">{{ format(company.totalMonthly) }}</td>
              <td class="amount">{{ format(company.totalAnnual) }}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  </article>
</template>

<style scoped>
.pay-sheet { padding: 32px 36px 36px; border: 1px solid var(--color-border-light); border-radius: var(--radius-md); background: #fff; color: var(--color-text); line-height: 1.5; box-shadow: var(--shadow-card); }
.sheet-head { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; padding-bottom: 12px; border-bottom: 2px solid var(--color-text); }
.sheet-head h2 { margin: 0; font-size: 22px; font-weight: 600; }
.sheet-head span { color: var(--color-text-secondary); font-size: 12px; }
.sheet-meta { margin: 10px 0 0; }
.sheet-meta p { margin: 0; color: var(--color-text-secondary); font-size: 12px; }
.sheet-cost { margin-top: 18px; padding: 12px 16px; border: 1px solid var(--color-border); border-radius: var(--radius-sm); }
.sheet-cost-total { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; font-size: 13px; font-weight: 600; }
.sheet-cost-total strong { color: var(--color-primary); font-size: 20px; font-variant-numeric: tabular-nums; }
.sheet-cost p { display: flex; flex-wrap: wrap; gap: 4px 20px; margin: 4px 0 0; color: var(--color-text-secondary); font-size: 12px; }
.sheet-section h3 { margin: 20px 0 8px; font-size: 15px; font-weight: 600; }
.pay-sheet .payslip-wrap { overflow: visible; }
.pay-sheet .payslip-table { min-width: 0; }
/* Three tables have to share one A4 page. */
.pay-sheet .payslip-table :is(th, td) { padding-top: 7px; padding-bottom: 7px; }
.pay-sheet .company-table .company-total td { border-top: 2px solid var(--color-text); background: var(--color-primary-light); color: var(--color-text); font-weight: 700; }
.pay-sheet .company-table .company-total td:last-child { color: var(--color-primary-dark); font-size: 18px; }

/* The off-screen copy that becomes the PDF: A4 width (794px at 96dpi), whatever the device. */
.pay-sheet.is-export { position: fixed; top: 0; left: -10000px; width: 794px; box-sizing: border-box; padding: 30px 44px; border: 0; border-radius: 0; box-shadow: none; }
.pay-sheet.is-export .sheet-section h3 { margin: 14px 0 6px; }
.pay-sheet.is-export .payslip-table :is(th, td) { padding-top: 5px; padding-bottom: 5px; }

@media screen and (max-width: 520px) {
  .pay-sheet:not(.is-export) { padding: 18px 12px 20px; }
  .pay-sheet:not(.is-export) .sheet-head { flex-wrap: wrap; gap: 2px 12px; }
  .pay-sheet:not(.is-export) .payslip-table { font-size: 11px; }
  /* Labels wrap so all four columns fit a phone; amounts stay on one line. */
  .pay-sheet:not(.is-export) .payslip-table :is(th, td) { padding: 6px 4px; white-space: normal; }
  .pay-sheet:not(.is-export) .payslip-table :is(th, td).amount { white-space: nowrap; }
  .pay-sheet:not(.is-export) .payslip-table thead th, .pay-sheet:not(.is-export) .payslip-table .payslip-subtotal td { white-space: nowrap; }
  .pay-sheet:not(.is-export) .payslip-table .payslip-net td.amount { font-size: 14px; }
  .pay-sheet:not(.is-export) .company-table .company-total td:last-child { font-size: 14px; }
}

@media print {
  .pay-sheet { padding: 0; border: 0; box-shadow: none; }
  .sheet-cost { margin-top: 10px; padding: 7px 14px; }
  .sheet-section { break-inside: avoid; }
  .sheet-section h3 { margin: 12px 0 5px; }
  .pay-sheet .payslip-table :is(th, td) { padding-top: 3px; padding-bottom: 3px; }
}
</style>
