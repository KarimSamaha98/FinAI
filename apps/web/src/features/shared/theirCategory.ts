import { CategoryIconKeySchema, type Category, type CategoryIconKey } from 'shared-types'
import { categoryColor } from '../../lib/categoryColor'

/** A card's category tile: a category (the user's own, or someone else's in grey). */
export interface CardCategory {
  label: string
  icon: CategoryIconKey | null
  tint?: string
}

/**
 * Someone else's category as the user sees it: categories are per user, so
 * the user's own category of the same name (its icon and colour) when they
 * have one; otherwise their icon in neutral grey; null when uncategorized.
 */
export function theirCategory(name: string | null, icon: string | null, categories: Category[]): CardCategory | null {
  if (!name) return null
  const mine = categories.find((c) => c.name.toLowerCase() === name.toLowerCase())
  if (mine) return { label: mine.name, icon: mine.icon, tint: categoryColor(mine.id, categories) }
  const parsed = CategoryIconKeySchema.safeParse(icon)
  return { label: name, icon: parsed.success ? parsed.data : null }
}
