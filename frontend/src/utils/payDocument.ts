import { HEALTH_STANDARD_GRADES, PENSION_STANDARD_GRADES } from '@/data/financialParameters'
import type { PayslipData, PayslipRow } from '@/utils/csv'
import type { InsuranceBreakdown, StandardRemunerationGrade } from '@/types/financial'
import { calculateExecutiveCompensation, calculateInsurance, calculatePayroll, findStandardGrade } from '@/utils/financialCalculator'

export type PayKind = 'employee' | 'executive'

export interface PayInput {
  kind: PayKind
  /** Employee: monthly base salary. Executive: annual compensation. Both in yen. */
  amount: number
  age: number
  prefecture: string
  includeCare: boolean
  dependentCount: number
  /** The three allowances apply to employees only. */
  commutingAllowance: number
  taxableAllowance: number
  otherNonTaxableAllowance: number
  /** Monthly resident tax typed by hand; null means estimate it. */
  residentTaxMonthly: number | null
}

export interface PayLabels {
  base: string
  commutingNonTaxable: string
  commutingTaxable: string
  taxableAllowance: string
  otherAllowance: string
  health: string
  pension: string
  employment: string
  incomeTax: string
  residentTax: string
  estimated: string
  companyPay: string
  companyHealth: string
  companyPension: string
  companyChild: string
  companyEmployment: string
}

export interface CompanyRow {
  label: string
  monthly: number
  annual: number
}

export interface PayPeriod {
  payments: PayslipRow[]
  deductions: PayslipRow[]
  totalPayment: number
  totalDeduction: number
  netPay: number
}

export interface PayResult {
  monthly: PayPeriod
  annual: PayPeriod
  residentTaxMonthly: number
  employerInsuranceAnnual: number
  /** What the company pays out: the salary itself, then each premium it pays on top. */
  companyRows: CompanyRow[]
  companyCostMonthly: number
  companyCostAnnual: number
  healthGrade: StandardRemunerationGrade
  pensionGrade: StandardRemunerationGrade
  /** Room left before the next health-insurance grade; null at the top grade. */
  toNextGrade: number | null
}

const sum = (rows: PayslipRow[]) => rows.reduce((total, row) => total + row.value, 0)

function period(payments: PayslipRow[], deductions: PayslipRow[], netPay: number): PayPeriod {
  return { payments, deductions, totalPayment: sum(payments), totalDeduction: sum(deductions), netPay }
}

function companyRows(payMonthly: number, payAnnual: number, employer: InsuranceBreakdown, labels: PayLabels): CompanyRow[] {
  const premium = (label: string, monthly: number) => ({ label, monthly, annual: monthly * 12 })
  return [
    { label: labels.companyPay, monthly: payMonthly, annual: payAnnual },
    ...[
      premium(labels.companyHealth, employer.health + employer.care + employer.childSupport),
      premium(labels.companyPension, employer.pension),
      premium(labels.companyChild, employer.childContribution),
      premium(labels.companyEmployment, employer.employment),
    ].filter((row) => row.monthly > 0),
  ]
}

const roomToNext = (grade: StandardRemunerationGrade, base: number) => (grade.upper === null ? null : Math.max(0, grade.upper - base))

/** One result shape for both kinds, so the screen, the PDF and the CSV never need to know which it is. */
export function calculatePay(input: PayInput, labels: PayLabels): PayResult | null {
  if (!(input.amount > 0)) return null
  // 概算 travels in the row label: the document has no footnotes to carry it.
  const residentLabel = input.residentTaxMonthly === null ? `${labels.residentTax}（${labels.estimated}）` : labels.residentTax

  if (input.kind === 'executive') {
    const r = calculateExecutiveCompensation(
      input.amount, input.prefecture, input.includeCare,
      input.residentTaxMonthly === null ? null : input.residentTaxMonthly * 12, input.dependentCount,
    )
    const healthGrade = findStandardGrade(r.monthlyCompensation, HEALTH_STANDARD_GRADES)
    return {
      monthly: period(
        [{ label: labels.base, value: r.monthlyCompensation }],
        [
          { label: labels.health, value: r.healthInsuranceMonthly },
          { label: labels.pension, value: r.pensionInsuranceMonthly },
          { label: labels.incomeTax, value: r.incomeTaxMonthly },
          { label: residentLabel, value: r.residentTaxMonthly },
        ],
        r.takeHomeMonthly,
      ),
      annual: period(
        [{ label: labels.base, value: r.annualCompensation }],
        [
          { label: labels.health, value: r.healthInsuranceAnnual },
          { label: labels.pension, value: r.pensionInsuranceAnnual },
          { label: labels.incomeTax, value: r.incomeTaxAnnual },
          { label: residentLabel, value: r.residentTaxAnnual },
        ],
        r.takeHomeAnnual,
      ),
      residentTaxMonthly: r.residentTaxMonthly,
      employerInsuranceAnnual: r.employerInsuranceAnnual,
      companyRows: companyRows(
        r.monthlyCompensation, r.annualCompensation,
        calculateInsurance(r.monthlyCompensation, input.prefecture, input.includeCare, false).employer, labels,
      ),
      companyCostMonthly: r.companyCostMonthly,
      companyCostAnnual: r.companyCostAnnual,
      healthGrade,
      pensionGrade: findStandardGrade(r.monthlyCompensation, PENSION_STANDARD_GRADES),
      toNextGrade: roomToNext(healthGrade, r.monthlyCompensation),
    }
  }

  const r = calculatePayroll({
    monthlySalary: input.amount, age: input.age, prefecture: input.prefecture, includeCare: input.includeCare,
    dependentCount: input.dependentCount, commutingAllowance: input.commutingAllowance,
    taxableAllowance: input.taxableAllowance, otherNonTaxableAllowance: input.otherNonTaxableAllowance,
    residentTaxMonthlyOverride: input.residentTaxMonthly,
  })
  const payments = [
    { label: labels.base, value: input.amount },
    ...[
      { label: labels.commutingNonTaxable, value: r.commutingNonTaxable },
      { label: labels.commutingTaxable, value: r.commutingTaxable },
      { label: labels.taxableAllowance, value: input.taxableAllowance },
      { label: labels.otherAllowance, value: input.otherNonTaxableAllowance },
    ].filter((row) => row.value > 0),
  ]
  const deductions = [
    { label: labels.health, value: r.employee.health + r.employee.care + r.employee.childSupport },
    { label: labels.pension, value: r.employee.pension },
    { label: labels.employment, value: r.employee.employment },
    { label: labels.incomeTax, value: r.incomeTaxMonthly },
    { label: residentLabel, value: r.residentTaxMonthly },
  ]
  // No bonus is modelled yet, so a year is twelve identical months.
  const perYear = (rows: PayslipRow[]) => rows.map((row) => ({ ...row, value: row.value * 12 }))
  return {
    monthly: period(payments, deductions, r.takeHomeMonthly),
    annual: period(perYear(payments), perYear(deductions), r.annualTakeHome),
    residentTaxMonthly: r.residentTaxMonthly,
    employerInsuranceAnnual: r.employer.total * 12,
    companyRows: companyRows(r.grossMonthly, r.grossMonthly * 12, r.employer, labels),
    companyCostMonthly: r.employerCostMonthly,
    companyCostAnnual: r.employerCostAnnual,
    healthGrade: r.healthGrade,
    pensionGrade: r.pensionGrade,
    toNextGrade: roomToNext(r.healthGrade, r.insuranceBase),
  }
}

export interface PayslipWords {
  paymentItem: string
  amount: string
  deductionItem: string
  totalPayment: string
  totalDeduction: string
  netPay: string
}

/** The CSV shape of one period. */
export function toPayslipData(value: PayPeriod, title: string, words: PayslipWords): PayslipData {
  return {
    title,
    headers: [words.paymentItem, words.amount, words.deductionItem, words.amount],
    payments: value.payments,
    deductions: value.deductions,
    totalPaymentLabel: words.totalPayment, totalPayment: value.totalPayment,
    totalDeductionLabel: words.totalDeduction, totalDeduction: value.totalDeduction,
    netPayLabel: words.netPay, netPay: value.netPay,
  }
}
