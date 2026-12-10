import { isGenericDescription, merchantKey, type Transaction } from 'shared-types'

/** Transactions in one merchant group that share an exact amount. */
export interface AmountGroup {
  /** Selection key, unique across the page. */
  id: string
  amount: number
  currencyCode: string
  transactionIds: string[]
  firstDate: string
  lastDate: string
  suggestedCategoryId: string | null
}

/** Uncategorized transactions that look like the same merchant. */
export interface MerchantGroup {
  /** Selection key, unique across the page. */
  id: string
  key: string
  /** The most common spelling of the description, shown as the group's name. */
  label: string
  /** Other spellings folded into the group, most common first. */
  variants: string[]
  transactionIds: string[]
  /** Net amount, in the group's most common currency. */
  total: number
  currencyCode: string
  firstDate: string
  lastDate: string
  /** E-transfers, deposits, interest…: the same description can mean different things, so it opens split by amount. */
  isGeneric: boolean
  /** Exact amounts, most frequent first. */
  amounts: AmountGroup[]
  suggestedCategoryId: string | null
}

/** Most frequent value; ties go to whichever was seen first. */
function mostCommon<T>(values: T[]): T | null {
  const counts = new Map<T, number>()
  let best: T | null = null
  let bestCount = 0
  for (const value of values) {
    const count = (counts.get(value) ?? 0) + 1
    counts.set(value, count)
    if (count > bestCount) {
      best = value
      bestCount = count
    }
  }
  return best
}

/**
 * What the user picked before for this merchant (and, more specifically, this
 * merchant at this amount): the most frequent category among their already
 * categorized transactions, newest first on ties.
 */
function buildSuggestions(categorized: Transaction[]) {
  const byKey = new Map<string, string[]>()
  const byKeyAmount = new Map<string, string[]>()
  const newestFirst = [...categorized].sort((a, b) => b.date.localeCompare(a.date))
  for (const t of newestFirst) {
    if (!t.categoryId) continue
    const key = merchantKey(t.description)
    const ka = `${key}|${t.amount}`
    byKey.set(key, [...(byKey.get(key) ?? []), t.categoryId])
    byKeyAmount.set(ka, [...(byKeyAmount.get(ka) ?? []), t.categoryId])
  }
  return {
    forMerchant: (key: string) => mostCommon(byKey.get(key) ?? []),
    forAmount: (key: string, amount: number) => mostCommon(byKeyAmount.get(`${key}|${amount}`) ?? []) ?? mostCommon(byKey.get(key) ?? []),
  }
}

/**
 * Groups uncategorized transactions by merchant (see merchantKey), largest
 * group first, each split into its exact amounts. `categorized` supplies the
 * suggestions; categories no longer active are skipped by the caller.
 */
export function buildMerchantGroups(uncategorized: Transaction[], categorized: Transaction[]): MerchantGroup[] {
  const suggest = buildSuggestions(categorized)
  const byKey = new Map<string, Transaction[]>()
  for (const t of uncategorized) {
    const key = merchantKey(t.description)
    const list = byKey.get(key)
    if (list) list.push(t)
    else byKey.set(key, [t])
  }

  const groups: MerchantGroup[] = []
  for (const [key, list] of byKey) {
    const currencyCode = mostCommon(list.map((t) => t.currencyCode)) ?? list[0].currencyCode
    const spellings = new Map<string, number>()
    for (const t of list) spellings.set(t.description.trim(), (spellings.get(t.description.trim()) ?? 0) + 1)
    const [label, ...variants] = [...spellings.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s)

    const byAmount = new Map<string, Transaction[]>()
    for (const t of list) {
      const amountKey = `${t.currencyCode}|${t.amount}`
      byAmount.set(amountKey, [...(byAmount.get(amountKey) ?? []), t])
    }
    const amounts: AmountGroup[] = [...byAmount.values()]
      .map((rows) => {
        const dates = rows.map((t) => t.date).sort()
        return {
          id: `a:${key}|${rows[0].currencyCode}|${rows[0].amount}`,
          amount: rows[0].amount,
          currencyCode: rows[0].currencyCode,
          transactionIds: rows.map((t) => t.id),
          firstDate: dates[0],
          lastDate: dates[dates.length - 1],
          suggestedCategoryId: suggest.forAmount(key, rows[0].amount),
        }
      })
      .sort((a, b) => b.transactionIds.length - a.transactionIds.length || Math.abs(b.amount) - Math.abs(a.amount))

    const dates = list.map((t) => t.date).sort()
    groups.push({
      id: `g:${key}`,
      key,
      label,
      variants,
      transactionIds: list.map((t) => t.id),
      total: list.filter((t) => t.currencyCode === currencyCode).reduce((sum, t) => sum + t.amount, 0),
      currencyCode,
      firstDate: dates[0],
      lastDate: dates[dates.length - 1],
      isGeneric: isGenericDescription(key) && amounts.length > 1,
      amounts,
      suggestedCategoryId: suggest.forMerchant(key),
    })
  }

  return groups.sort((a, b) => b.transactionIds.length - a.transactionIds.length || a.label.localeCompare(b.label))
}
