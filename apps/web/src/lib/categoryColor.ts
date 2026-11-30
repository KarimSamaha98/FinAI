import type { Category } from 'shared-types'

const SERIES_COUNT = 8

/** Stable per-category colour from the 8-hue categorical palette (by the category's position in the user's order); tints the category tile on the transaction card. */
export function categoryColor(categoryId: string | null, categories: Category[]): string | undefined {
  if (!categoryId) return undefined
  const index = categories.findIndex((c) => c.id === categoryId)
  if (index === -1) return undefined
  return `var(--series-${(index % SERIES_COUNT) + 1})`
}
