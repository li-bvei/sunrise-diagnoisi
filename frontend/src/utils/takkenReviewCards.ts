import type { TakkenReviewCard, TakkenReviewTable } from '@/types/takken'

/**
 * Recall cards (front: 题目／变形题／复述提示, back: 正解／易混考点…) keyed by question id. They live in their
 * own file, loaded as a separate chunk with the takken pages, and never touch the question bank in MySQL.
 */
interface TakkenReviewCardFile {
  tables: Record<string, TakkenReviewTable>
  cards: Record<string, TakkenReviewCard>
}

let file: TakkenReviewCardFile = { tables: {}, cards: {} }

export async function loadTakkenReviewCards(): Promise<void> {
  try {
    file = (await import('@/data/takken-review-cards.json')).default as unknown as TakkenReviewCardFile
  } catch {
    // Practice still works with the original question and explanation.
  }
}

export function takkenReviewCard(questionId: string): TakkenReviewCard | undefined {
  return file.cards[questionId]
}

export function takkenReviewTable(card: TakkenReviewCard | undefined): TakkenReviewTable | undefined {
  return card?.table ? file.tables[card.table] : undefined
}

export function allTakkenReviewCards(): Record<string, TakkenReviewCard> {
  return file.cards
}

export function allTakkenReviewTables(): Record<string, TakkenReviewTable> {
  return file.tables
}
