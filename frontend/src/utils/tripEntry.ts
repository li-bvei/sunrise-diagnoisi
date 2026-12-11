import { parseIsoDate } from '@/utils/stayCalculator'

export interface TripRow {
  exit: string
  entry: string
  note: string
}

const DATE_IN_TEXT = /\d{4}\s*[-/.年]\s*\d{1,2}\s*[-/.月]\s*\d{1,2}\s*日?|(?<!\d)\d{8}(?!\d)/g

/** Accepts what people type: 20260105, 2026/1/5, 2026-01-05, 2026年1月5日, full-width digits. Returns YYYY-MM-DD or null. */
export function parseTypedDate(value: string): string | null {
  const text = value.normalize('NFKC').trim()
  const match = /^(\d{4})(\d{2})(\d{2})$/.exec(text) ?? /^(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?$/.exec(text)
  if (!match) return null
  const iso = `${match[1]}-${match[2]!.padStart(2, '0')}-${match[3]!.padStart(2, '0')}`
  return parseIsoDate(iso) ? iso : null
}

/** 2026-01-05 → 2026/01/05, the way it is shown in the input boxes. Unreadable text is left as typed. */
export function tidyDate(value: string): string {
  return parseTypedDate(value)?.replace(/-/g, '/') ?? value
}

/**
 * Rows copied from a spreadsheet or a chat: one trip per line, the first two dates are 離境 and 再入境,
 * whatever else is on the line is the note. Lines without any date (headers, blank lines) are skipped.
 */
export function parsePastedTrips(text: string): TripRow[] {
  return text.split(/\r?\n/).flatMap((raw) => {
    const line = raw.normalize('NFKC')
    const dates = line.match(DATE_IN_TEXT)
    if (!dates) return []
    let used = 0
    const note = line
      .replace(DATE_IN_TEXT, (found) => (used++ < 2 ? ' ' : found))
      .replace(/^[\s,、→>~〜–—-]+|[\s,、→>~〜–—-]+$/g, '')
      .replace(/\s+/g, ' ')
    return [{ exit: tidyDate(dates[0]!), entry: dates[1] ? tidyDate(dates[1]) : '', note }]
  })
}
