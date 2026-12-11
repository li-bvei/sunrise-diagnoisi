import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { build } from 'esbuild'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

const bundled = await build({
  stdin: {
    contents: `
      export * from './src/utils/financialCalculator.ts'
      export * from './src/utils/stayCalculator.ts'
      export * from './src/utils/csv.ts'
      export * from './src/utils/dateStamp.ts'
      export * from './src/utils/payDocument.ts'
      export * from './src/utils/tripEntry.ts'
      export * from './src/data/financialParameters.ts'
    `,
    resolveDir: resolve('.'),
    sourcefile: 'practical-test-entry.ts',
  },
  alias: { '@': resolve('src') },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const runtime = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`)

const payroll = (overrides = {}) => runtime.calculatePayroll({
  monthlySalary: 350_000, age: 35, prefecture: '東京都', includeCare: false, residentTaxMonthlyOverride: null, ...overrides,
})

const payLabels = Object.fromEntries(['base', 'commutingNonTaxable', 'commutingTaxable', 'taxableAllowance', 'otherAllowance', 'health', 'pension', 'employment', 'incomeTax', 'residentTax', 'estimated', 'companyPay', 'companyHealth', 'companyPension', 'companyChild', 'companyEmployment'].map((key) => [key, key]))
const payInput = (overrides = {}) => ({
  kind: 'employee', amount: 350_000, age: 35, prefecture: '大阪府', includeCare: false, dependentCount: 0,
  commutingAllowance: 0, taxableAllowance: 0, otherNonTaxableAllowance: 0, residentTaxMonthly: null, ...overrides,
})

test('standard remuneration boundaries are lower-inclusive and upper-exclusive', () => {
  assert.equal(runtime.findStandardGrade(289_999, runtime.HEALTH_STANDARD_GRADES).monthly, 280_000)
  assert.equal(runtime.findStandardGrade(290_000, runtime.HEALTH_STANDARD_GRADES).monthly, 300_000)
  assert.equal(runtime.findStandardGrade(309_999, runtime.HEALTH_STANDARD_GRADES).monthly, 300_000)
  assert.equal(runtime.findStandardGrade(310_000, runtime.HEALTH_STANDARD_GRADES).monthly, 320_000)
  assert.equal(runtime.findStandardGrade(-1, runtime.PENSION_STANDARD_GRADES).monthly, 88_000)
})

test('payroll handles empty and invalid amounts without negative or non-finite output', () => {
  for (const amount of [0, Number.NaN, -100]) {
    const result = payroll({ monthlySalary: amount })
    assert.ok(Number.isFinite(result.takeHomeMonthly))
    assert.ok(result.takeHomeMonthly >= 0)
    assert.ok(result.employerCostMonthly >= 0)
  }
  assert.match(runtime.formatYen(123_456, 'zh-CN'), /123,456/)
  assert.match(runtime.formatYen(123_456, 'ja-JP'), /123,456/)
  assert.match(runtime.formatYen(-5_000, 'ja-JP'), /^-/)
})

test('payroll estimates resident tax by default and honours a manual override', () => {
  const auto = payroll()
  assert.equal(auto.residentTaxIsEstimated, true)
  assert.ok(auto.residentTaxMonthly > 0, 'resident tax should be estimated, not zero')
  // take-home is always below gross and the ratio is a sane fraction
  assert.ok(auto.takeHomeMonthly < 350_000)
  assert.ok(auto.takeHomeRatio > 0.6 && auto.takeHomeRatio < 0.95)
  // company cost sits above gross because it carries the employer insurance share
  assert.ok(auto.employerCostMonthly > 350_000)

  const overridden = payroll({ residentTaxMonthlyOverride: 0 })
  assert.equal(overridden.residentTaxIsEstimated, false)
  assert.equal(overridden.residentTaxMonthly, 0)
  assert.ok(overridden.takeHomeMonthly > auto.takeHomeMonthly)
})

test('allowances follow payroll treatment: commuting is tax-free up to 15万円 but counts for insurance, taxable ones count for both, reimbursements for neither', () => {
  const base = payroll()
  // no allowances = exactly the previous behaviour
  assert.equal(base.grossMonthly, 350_000)
  assert.equal(base.insuranceBase, 350_000)
  assert.equal(base.taxableMonthly, 350_000)

  // 通勤手当 inside the limit: paid, not taxed, but part of 報酬 / 賃金 (雇用保険 = 365,000 × 0.5%)
  const commute = payroll({ commutingAllowance: 15_000 })
  assert.equal(runtime.ALLOWANCE_PARAMETERS.commutingNonTaxableMonthlyLimit, 150_000)
  assert.equal(commute.commutingNonTaxable, 15_000)
  assert.equal(commute.commutingTaxable, 0)
  assert.equal(commute.grossMonthly, 365_000)
  assert.equal(commute.taxableMonthly, 350_000)
  assert.equal(commute.insuranceBase, 365_000)
  assert.equal(commute.employee.employment, 1_825)
  assert.equal(commute.takeHomeMonthly, 365_000 - commute.employee.total - commute.incomeTaxMonthly - commute.residentTaxMonthly)

  // the same amount as a taxable allowance is taxed
  const taxable = payroll({ taxableAllowance: 15_000 })
  assert.equal(taxable.taxableMonthly, 365_000)
  assert.equal(taxable.insuranceBase, 365_000)
  assert.ok(taxable.incomeTaxMonthly > commute.incomeTaxMonthly)
  assert.ok(taxable.residentTaxMonthly > commute.residentTaxMonthly)

  // above the monthly limit the excess is taxable, and the whole amount still moves the insurance grade
  const large = payroll({ commutingAllowance: 200_000 })
  assert.equal(large.commutingNonTaxable, 150_000)
  assert.equal(large.commutingTaxable, 50_000)
  assert.equal(large.taxableMonthly, 400_000)
  assert.equal(large.insuranceBase, 550_000)
  assert.equal(large.healthGrade.monthly, runtime.findStandardGrade(550_000, runtime.HEALTH_STANDARD_GRADES).monthly)

  // a cost reimbursement is paid out and costs the company, but touches neither tax nor insurance
  const reimbursed = payroll({ otherNonTaxableAllowance: 30_000 })
  assert.equal(reimbursed.grossMonthly, 380_000)
  assert.equal(reimbursed.insuranceBase, 350_000)
  assert.deepEqual(reimbursed.employee, base.employee)
  assert.deepEqual(reimbursed.employer, base.employer)
  assert.equal(reimbursed.incomeTaxMonthly, base.incomeTaxMonthly)
  assert.equal(reimbursed.residentTaxMonthly, base.residentTaxMonthly)
  assert.equal(reimbursed.takeHomeMonthly, base.takeHomeMonthly + 30_000)
  assert.equal(reimbursed.employerCostMonthly, base.employerCostMonthly + 30_000)

  // junk allowance input never leaks negative or non-finite numbers
  const junk = payroll({ commutingAllowance: -5, taxableAllowance: Number.NaN, otherNonTaxableAllowance: -1 })
  assert.equal(junk.grossMonthly, 350_000)
  assert.deepEqual(junk.employee, base.employee)
})

test('allowances are rows of the payslip, listed only when they have a value', () => {
  assert.deepEqual(runtime.calculatePay(payInput(), payLabels).monthly.payments.map((row) => row.label), ['base'])

  const full = runtime.calculatePay(payInput({ commutingAllowance: 160_000, taxableAllowance: 20_000, otherNonTaxableAllowance: 30_000 }), payLabels)
  assert.deepEqual(full.monthly.payments.map((row) => row.label), ['base', 'commutingNonTaxable', 'commutingTaxable', 'taxableAllowance', 'otherAllowance'])
  // 支給合計 is everything paid (allowances included), never the base salary alone
  assert.equal(full.monthly.totalPayment, 560_000)

  const view = read('../src/views/PayView.vue')
  for (const key of ['commutingAllowance', 'taxableAllowance', 'otherNonTaxableAllowance']) {
    assert.match(view, new RegExp(`allowance\\('${key}'\\)`))
  }
})

test('the company cost is the pay plus every employer-side premium, and its rows add up to the total', () => {
  const employee = payInput({ commutingAllowance: 12_340, otherNonTaxableAllowance: 30_000 })
  // 1000万 does not divide by 12, so the annual column must come from the annual figure
  const executive = payInput({ kind: 'executive', amount: 10_000_000, age: 45, includeCare: true })
  for (const input of [employee, executive]) {
    const result = runtime.calculatePay(input, payLabels)
    const total = (key) => result.companyRows.reduce((sum, row) => sum + row[key], 0)
    assert.equal(total('monthly'), result.companyCostMonthly)
    assert.equal(total('annual'), result.companyCostAnnual)
  }
  const labelsOf = (input) => runtime.calculatePay(input, payLabels).companyRows.map((row) => row.label)
  assert.deepEqual(labelsOf(employee), ['companyPay', 'companyHealth', 'companyPension', 'companyChild', 'companyEmployment'])
  // executives have no 雇用保険
  assert.deepEqual(labelsOf(executive), ['companyPay', 'companyHealth', 'companyPension', 'companyChild'])
})

test('the executive tax-and-insurance total can include the employer share, off by default', () => {
  const view = read('../src/views/PayView.vue')
  assert.match(view, /const include = reactive\(\{ monthly: true, annual: true, company: true, cost: true, employer: false \}\)/)
  assert.match(view, /kind\.value !== 'executive' \|\| !include\.cost/)
  assert.match(view, /v-model="include\.employer"/)
  assert.match(view, /include\.employer \? r\.employerInsuranceAnnual : 0/)
})

test('the monthly and the annual table can each be left out; CSV and PDF follow what is ticked', () => {
  const view = read('../src/views/PayView.vue')
  assert.match(view, /v-model="include\.monthly"/)
  assert.match(view, /v-model="include\.annual"/)
  assert.match(view, /@click="downloadPdf"/)
  assert.match(view, /@click="downloadAsCsv"/)
  assert.match(view, /sections\.value\.map/)
  // phones hand the same PDF to the share sheet
  assert.match(view, /navigator\.share\(\{ files: \[file\] \}\)/)
})

test('executive compensation derives the monthly salary from a single annual input, with no company profit or corporate tax involved', () => {
  const auto = runtime.calculateExecutiveCompensation(6_000_000, '東京都', true, null)
  assert.equal(auto.annualCompensation, 6_000_000)
  assert.equal(auto.monthlyCompensation, 500_000)
  assert.equal(auto.residentTaxIsEstimated, true)
  assert.equal('corporateTax' in auto, false)
  assert.equal('profitBeforeTax' in auto, false)
  assert.equal('isDeficit' in auto, false)

  // monthly figures times 12 must land within a few yen of the annual figures (integer rounding only)
  assert.ok(Math.abs(auto.employeeInsuranceMonthly * 12 - auto.employeeInsuranceAnnual) <= 12)
  assert.ok(Math.abs(auto.incomeTaxMonthly * 12 - auto.incomeTaxAnnual) <= 12)
  assert.ok(Math.abs(auto.residentTaxMonthly * 12 - auto.residentTaxAnnual) <= 12)
  assert.ok(Math.abs(auto.takeHomeMonthly * 12 - auto.takeHomeAnnual) <= 24)
  assert.equal(auto.companyCostMonthly, auto.monthlyCompensation + auto.employerInsuranceMonthly)
  assert.equal(auto.companyCostAnnual, auto.annualCompensation + auto.employerInsuranceAnnual)
  assert.equal(auto.takeHomeMonthly, auto.monthlyCompensation - auto.employeeInsuranceMonthly - auto.incomeTaxMonthly - auto.residentTaxMonthly)
  assert.ok(auto.takeHomeMonthly > 0 && auto.takeHomeMonthly < auto.monthlyCompensation)

  // executives carry no employment insurance (雇用保険)
  assert.equal(auto.employeeInsuranceMonthly, runtime.calculateInsurance(500_000, '東京都', true, false).employee.total)

  // 健康保険 and 厚生年金 must be reported separately, not just lumped into one "social insurance" figure
  assert.equal(auto.healthInsuranceMonthly + auto.pensionInsuranceMonthly, auto.employeeInsuranceMonthly)
  assert.equal(auto.healthInsuranceAnnual + auto.pensionInsuranceAnnual, auto.employeeInsuranceAnnual)
  assert.ok(auto.healthInsuranceMonthly > 0 && auto.pensionInsuranceMonthly > 0)
  const insuranceBreakdown = runtime.calculateInsurance(500_000, '東京都', true, false)
  assert.equal(auto.pensionInsuranceMonthly, insuranceBreakdown.employee.pension)
  assert.equal(auto.healthInsuranceMonthly, insuranceBreakdown.employee.health + insuranceBreakdown.employee.care + insuranceBreakdown.employee.childSupport)

  const overridden = runtime.calculateExecutiveCompensation(6_000_000, '東京都', true, 0)
  assert.equal(overridden.residentTaxIsEstimated, false)
  assert.equal(overridden.residentTaxAnnual, 0)
  assert.equal(overridden.residentTaxMonthly, 0)

  // zero/invalid input never goes negative or non-finite
  for (const bad of [0, -1, Number.NaN]) {
    const safe = runtime.calculateExecutiveCompensation(bad, '東京都', true, null)
    assert.ok(Number.isFinite(safe.takeHomeMonthly) && safe.takeHomeMonthly >= 0)
  }
})

test('dependents lower taxable income (not the bracket rate) for both salary and executive tools', () => {
  const noDependents = payroll()
  const withDependents = payroll({ dependentCount: 2 })
  // same gross, same insurance, same tax brackets -> strictly less tax, strictly more take-home
  assert.ok(withDependents.incomeTaxMonthly < noDependents.incomeTaxMonthly)
  assert.ok(withDependents.residentTaxMonthly < noDependents.residentTaxMonthly)
  assert.ok(withDependents.takeHomeMonthly > noDependents.takeHomeMonthly)
  assert.equal(withDependents.employee.total, noDependents.employee.total, 'insurance premiums do not depend on dependents')

  // the deduction constants are exactly 380,000 (income tax) / 330,000 (resident tax) per dependent
  assert.equal(runtime.dependentIncomeTaxDeduction(2), 760_000)
  assert.equal(runtime.dependentResidentTaxDeduction(2), 660_000)
  assert.equal(runtime.dependentIncomeTaxDeduction(0), 0)
  assert.equal(runtime.dependentIncomeTaxDeduction(-3), 0, 'negative counts never subtract')

  // executive tool: same non-negotiable-rate-table, lower-taxable-income behaviour
  const execNoDependents = runtime.calculateExecutiveCompensation(6_000_000, '東京都', true, null, 0)
  const execWithDependents = runtime.calculateExecutiveCompensation(6_000_000, '東京都', true, null, 2)
  assert.ok(execWithDependents.incomeTaxAnnual < execNoDependents.incomeTaxAnnual)
  assert.ok(execWithDependents.residentTaxAnnual < execNoDependents.residentTaxAnnual)
  assert.ok(execWithDependents.takeHomeAnnual > execNoDependents.takeHomeAnnual)
  assert.equal(execWithDependents.healthInsuranceAnnual, execNoDependents.healthInsuranceAnnual)
  assert.equal(execWithDependents.pensionInsuranceAnnual, execNoDependents.pensionInsuranceAnnual)

  // defaulting to 0 dependents must reproduce the pre-existing behaviour exactly
  const execDefaulted = runtime.calculateExecutiveCompensation(6_000_000, '東京都', true, null)
  assert.equal(execDefaulted.incomeTaxAnnual, execNoDependents.incomeTaxAnnual)
})

test('stay records reject bad dates, count leap years, merge overlaps, and export CSV', () => {
  assert.equal(runtime.validateTravelPeriod('2026-03-10', '2026-03-09'), false)
  assert.equal(runtime.travelDays('bad', '2026-03-09'), 0)
  assert.equal(runtime.inJapanDaysBetween('2026-01-01', '2026-01-10'), 8)
  const records = [
    { id: '1', exitDate: '2024-02-01', entryDate: '2024-02-10', exitPort: 'NRT', entryPort: 'HND', note: 'one' },
    { id: '2', exitDate: '2024-02-05', entryDate: '2024-02-15', exitPort: 'NRT', entryPort: 'KIX', note: '"two"' },
  ]
  const summary = runtime.summarizeStayByYear(records)[0]
  assert.equal(summary.daysInYear, 366)
  assert.equal(summary.awayDays, 15)
  assert.equal(summary.inJapanDays, 351)
  assert.match(runtime.recordsToCsv(records), /^﻿/)
  assert.match(runtime.recordsToCsv(records), /""two""/)
})

test('salary and executive pay are one tool, and the old addresses redirect to it', () => {
  const tools = read('../src/data/tools.ts')
  const router = read('../src/router/index.ts')

  for (const removed of ['business-readiness', 'home-purchase', 'company-payroll', "status: 'upcoming'", "id: 'pension", "id: 'standard-remuneration'", '/tools/salary', '/tools/executive-compensation']) {
    assert.doesNotMatch(tools, new RegExp(removed))
  }
  assert.equal((tools.match(/route: '\/tools\/pay'/g) ?? []).length, 1)
  assert.match(router, /path: 'tools\/pay', name: 'pay', component/)
  assert.match(router, /tools\/stay-days'/)
  for (const legacy of ['salary', 'payroll', 'standard-remuneration']) {
    assert.match(router, new RegExp(`path: 'tools/${legacy}', redirect: '/tools/pay'`))
  }
  assert.match(router, /path: 'tools\/executive-compensation', redirect: '\/tools\/pay\?type=executive'/)
  assert.match(router, /path: 'tools\/pension', redirect:/)
  // the page honours that preset
  assert.match(read('../src/views/PayView.vue'), /query\.type === 'executive'/)
})

test('the pay page takes 万円 amounts and dependents, with no company-profit or corporate-tax code', () => {
  const view = read('../src/views/PayView.vue')
  assert.match(view, /parseIncomeManYenInput/)
  assert.match(view, /copy\.common\.wan/)
  assert.match(view, /form\.dependentCount/)
  assert.match(view, /copy\.common\.dependents/)
  assert.doesNotMatch(view, /window\.print\(\)|companyProfit|corporateTax/)

  // company profit / corporate tax were removed entirely, not just hidden in the UI
  for (const source of [read('../src/utils/financialCalculator.ts'), read('../src/types/financial.ts')]) {
    assert.doesNotMatch(source, /corporateTax|CorporateTax|companyProfit|estimateCorporateTax|calculateExecutiveScenario/)
  }
})

test('the document renders a real 給与明細 payslip table, not a card list', () => {
  const sheet = read('../src/components/pay/PayDocument.vue')
  const stylesSource = read('../src/styles/index.css')
  assert.match(stylesSource, /\.payslip-table\b/)
  assert.match(stylesSource, /\.payslip-table tfoot \.payslip-net/)
  assert.match(sheet, /class="payslip-table"/)
  assert.match(sheet, /<thead>/)
  for (const word of ['paymentItem', 'deductionItem', 'totalPayment', 'totalDeduction', 'netPay']) {
    assert.match(sheet, new RegExp(`words\\.${word}`))
  }
  assert.match(sheet, /class="payslip-net"/)
})

test('the payslip PDF is a real generated file: lazy-loaded libs, CJK-safe raster, text set via textContent', () => {
  const pdfUtil = read('../src/utils/payslipPdf.ts')
  const pkg = JSON.parse(read('../package.json'))
  assert.ok(pkg.dependencies.jspdf && pkg.dependencies.html2canvas, 'jspdf + html2canvas must be declared dependencies')
  // heavy libs only load on click, never in the main bundle
  assert.match(pdfUtil, /import\('html2canvas'\)/)
  assert.match(pdfUtil, /import\('jspdf'\)/)
  assert.doesNotMatch(pdfUtil, /^import .* from '(jspdf|html2canvas)'/m)
  // rasterised (no CJK font embedding) and injection-safe
  assert.match(pdfUtil, /html2canvas\(sheet/)
  assert.doesNotMatch(pdfUtil, /innerHTML/)
  assert.match(pdfUtil, /sheet\.remove\(\)/, 'the off-screen sheet must always be cleaned up')
})

test('download file names read as customer documents, e.g. 役员报酬_每月支付明细_600万円_20260926.pdf', () => {
  assert.equal(runtime.buildFilename(['役员报酬', '每月支付明细', '600万円', '20260926'], 'pdf'), '役员报酬_每月支付明细_600万円_20260926.pdf')
  // characters an operating system rejects and stray whitespace never reach the name; empty parts are skipped
  assert.equal(runtime.buildFilename(['a/b', ' c:d ', '', 'e f'], 'csv'), 'ab_cd_ef.csv')
  assert.equal(runtime.localDateStamp(new Date(2026, 8, 6)), '20260906')
  assert.equal(runtime.issueDate(new Date(2026, 8, 6)), '2026/09/06')

  const view = read('../src/views/PayView.vue')
  assert.match(view, /buildFilename\(\[/)
  assert.match(view, /\$\{formatIncomeManYen\(amount\.value\)\}万円/)
  // the CSV and the PDF share one name, differing only in the extension
  assert.match(view, /\], extension\)/)
})

test('customer-facing output carries no explanatory notes or disclaimers; 概算 stays as a label on the tax rows', () => {
  const sources = [read('../src/views/PayView.vue'), read('../src/components/pay/PayDocument.vue')]
  for (const source of sources) {
    assert.doesNotMatch(source, /FinancialDisclaimer|<el-alert|residentHint|personalOnlyNote|employerBurdenNote|footnotes/)
  }
  assert.doesNotMatch(read('../src/data/practicalToolMessages.ts'), /residentHint|personalOnlyNote|employerBurdenNote/)
  assert.doesNotMatch(read('../src/data/financialParameters.ts'), /FINANCIAL_DISCLAIMER/)
  assert.equal(existsSync(new URL('../src/components/practical/FinancialDisclaimer.vue', import.meta.url)), false)

  // 概算 travels in the row label (screen, CSV and PDF) because there is no footnote to carry it
  const residentRow = (result) => result.monthly.deductions.at(-1)
  assert.equal(residentRow(runtime.calculatePay(payInput(), payLabels)).label, 'residentTax（estimated）')
  assert.deepEqual(residentRow(runtime.calculatePay(payInput({ residentTaxMonthly: 12_000 }), payLabels)), { label: 'residentTax', value: 12_000 })
})

test('printing the pay page puts only the document on paper', () => {
  const view = read('../src/views/PayView.vue')
  for (const control of ['pay-inputs', 'pay-toolbar', 'pay-bar']) {
    assert.match(view, new RegExp(`class="${control} no-print"`), `${control} must not be printed`)
  }
  const sheet = read('../src/components/pay/PayDocument.vue')
  assert.match(sheet, /@media print/)
  assert.match(sheet, /break-inside: avoid/)
})

test('select / picker panels stay inside their own border and shadow', () => {
  const styles = read('../src/styles/index.css')
  // The panel is two boxes: the outer .el-popper draws border + shadow, the inner box the white
  // background. Their corners must share one curve...
  assert.match(styles, /^\.el-popper \{ border-radius: var\(--radius-sm\); \}$/m)
  // ...and their widths must agree. Every Element Plus popper carries role="tooltip", and the inner
  // select box gets min-width = the select's width, so a 420px cap on ALL poppers let a select wider
  // than 420px overflow its own white background and shadow. Only real (dark) tooltips are capped that hard.
  assert.doesNotMatch(styles, /\.el-popper\[role="tooltip"\] \{[^}]*min\(420px/)
  assert.match(styles, /\.el-popper\.is-dark\[role="tooltip"\] \{ max-width: min\(420px, calc\(100vw - 32px\)\); \}/)
  // the focus ring is a real border colour, never an inset box-shadow that can paint past the box
  const focusRule = styles.match(/\.el-input__wrapper\.is-focus, \.el-select__wrapper\.is-focused \{[^}]*\}/)?.[0] ?? ''
  assert.match(focusRule, /border-color/)
  assert.doesNotMatch(focusRule, /box-shadow/)
})

test('printing the page (Cmd+P) no longer prints the app shell or splits a panel in half', () => {
  const styles = read('../src/styles/index.css')
  const printBlock = styles.slice(styles.indexOf('@media print'), styles.indexOf('@media (prefers-reduced-motion'))
  assert.match(styles, /@page \{ size: A4 portrait; margin: 18mm 12mm; \}/)
  assert.ok(printBlock.length > 0)
  // sticky translucent header / mobile menu / footer / toasts are dropped from paper
  for (const selector of ['.site-header', '.toolbox-footer', '.mobile-panel', '.el-message', '.no-print']) {
    assert.ok(printBlock.includes(selector), `${selector} must be hidden when printing`)
  }
  assert.match(printBlock, /\.app-shell \{ display: block; min-height: 0; \}/)
  // a card title must never be stranded at the bottom of a page while its table starts the next
  assert.match(printBlock, /break-inside:\s*avoid/)
  for (const selector of ['.el-card', '.practical-panel', '.payslip-wrap']) {
    assert.ok(printBlock.includes(selector), `${selector} must not be split across pages`)
  }
})

test('payslipToCsv mirrors the on-screen payslip table (payment/deduction side by side, subtotal, net pay)', () => {
  const data = {
    title: '役员报酬模拟 · 每月支付明细',
    headers: ['支给项目', '金额', '控除项目', '金额'],
    payments: [{ label: '基本给', value: 500_000 }],
    deductions: [
      { label: '健康保险', value: 29_250 },
      { label: '厚生年金', value: 45_750 },
      { label: '所得税', value: 15_350 },
      { label: '住民税', value: 25_667 },
    ],
    totalPaymentLabel: '支给合计', totalPayment: 500_000,
    totalDeductionLabel: '控除合计', totalDeduction: 116_017,
    netPayLabel: '差引支给额（实际到手）', netPay: 383_983,
  }
  const csv = runtime.payslipToCsv(data)
  assert.match(csv, /^\uFEFF/)
  const lines = csv.slice(1).split('\n')
  // header + 4 body rows (payment padded to the longer deduction side) + subtotal + net = 7 lines
  assert.equal(lines.length, 7)
  assert.equal(lines[0], '"支给项目","金额","控除项目","金额"')
  assert.equal(lines[1], '"基本给","500000","健康保险","29250"')
  // payment side is blank once its single row is used, deduction side keeps listing
  assert.equal(lines[2], '"","","厚生年金","45750"')
  assert.equal(lines[3], '"","","所得税","15350"')
  assert.equal(lines[4], '"","","住民税","25667"')
  assert.equal(lines[5], '"支给合计","500000","控除合计","116017"')
  assert.equal(lines[6], '"差引支给额（实际到手）","","","383983"')

  // embedded quote characters must still be escaped per RFC 4180
  const escaped = runtime.payslipToCsv({ ...data, payments: [{ label: 'x "y"', value: 1 }], deductions: [] })
  assert.match(escaped, /""y""/)
})

test('the merged pay page gives the same figures as the salary and executive calculators', () => {
  const input = payInput({ commutingAllowance: 12_340, taxableAllowance: 20_000, otherNonTaxableAllowance: 30_000 })

  const employee = runtime.calculatePay(input, payLabels)
  const expected = runtime.calculatePayroll({ ...input, monthlySalary: input.amount, residentTaxMonthlyOverride: null })
  assert.equal(employee.monthly.netPay, expected.takeHomeMonthly)
  assert.equal(employee.annual.netPay, expected.annualTakeHome)
  assert.equal(employee.monthly.totalPayment - employee.monthly.totalDeduction, employee.monthly.netPay)
  assert.equal(employee.annual.totalPayment - employee.annual.totalDeduction, employee.annual.netPay)

  // Executives have no 雇用保険 and no allowances, even if the employee fields were filled in.
  const executive = runtime.calculatePay({ ...input, kind: 'executive', amount: 6_000_000, age: 45, includeCare: true }, payLabels)
  const reference = runtime.calculateExecutiveCompensation(6_000_000, '大阪府', true, null, 0)
  assert.equal(executive.monthly.netPay, reference.takeHomeMonthly)
  assert.equal(executive.annual.netPay, reference.takeHomeAnnual)
  assert.deepEqual(executive.monthly.payments.map((row) => row.label), ['base'])
  assert.ok(!executive.monthly.deductions.some((row) => row.label === 'employment'))

  assert.equal(runtime.calculatePay({ ...input, amount: 0 }, payLabels), null)
})

test('trip dates can be typed the quick way', () => {
  for (const typed of ['20260105', '2026/1/5', '2026-01-05', '2026.1.5', '2026年1月5日', '２０２６／０１／０５', ' 2026/01/05 ']) {
    assert.equal(runtime.parseTypedDate(typed), '2026-01-05', typed)
  }
  for (const wrong of ['', '2026', '202615', '2026/13/01', '2026/02/30', 'abc']) {
    assert.equal(runtime.parseTypedDate(wrong), null, wrong)
  }
})

test('rows pasted from a spreadsheet become one trip per line', () => {
  const text = '离境日\t再入境日\t备注\n2026/1/5\t2026/1/20\t回国探亲\r\n\n20260301 → 20260308\n2026-05-01,2026-05-06,出差, 上海\n2026年7月1日'
  assert.deepEqual(runtime.parsePastedTrips(text), [
    { exit: '2026/01/05', entry: '2026/01/20', note: '回国探亲' },
    { exit: '2026/03/01', entry: '2026/03/08', note: '' },
    { exit: '2026/05/01', entry: '2026/05/06', note: '出差, 上海' },
    { exit: '2026/07/01', entry: '', note: '' },
  ])
  assert.deepEqual(runtime.parsePastedTrips('只是一段文字'), [])
})

test('the stay page takes many trips at once instead of one click per record', () => {
  const view = read('../src/views/StayDaysView.vue')
  const grid = read('../src/components/stay/TripEntryGrid.vue')
  assert.match(view, /<TripEntryGrid @save="addTrips" \/>/)
  assert.doesNotMatch(view, /openAdd|addingRecord/)
  // an empty row is always waiting below the last one in use
  assert.match(grid, /if \(!last \|\| !isBlank\(last\)\) rows\.value\.push\(newRow\(\)\)/)
  assert.match(grid, /parsePastedTrips/)
})
