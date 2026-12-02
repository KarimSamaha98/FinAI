const formatterCache = new Map<string, Intl.NumberFormat>()

function formatterFor(currencyCode: string): Intl.NumberFormat {
  let formatter = formatterCache.get(currencyCode)
  if (!formatter) {
    formatter = new Intl.NumberFormat(undefined, { style: 'currency', currency: currencyCode })
    formatterCache.set(currencyCode, formatter)
  }
  return formatter
}

export function formatCurrency(amount: number, currencyCode: string): string {
  try {
    return formatterFor(currencyCode).format(amount)
  } catch {
    // Unknown/malformed currency code — fall back to a plain numeric label
    // rather than throwing, since this is only ever used for display.
    return `${amount.toFixed(2)} ${currencyCode}`
  }
}

export const PRIVATE_DOTS = '••••••'

/** The currency's symbol as formatCurrency shows it ("CA$", "€"), or the code if unknown. */
export function currencySymbol(currencyCode: string): string {
  try {
    const parts = formatterFor(currencyCode).formatToParts(0)
    return parts.find((part) => part.type === 'currency')?.value ?? currencyCode
  } catch {
    return currencyCode
  }
}

/**
 * A hidden amount: the currency symbol and a fixed run of dots ("CA$ ••••••").
 * The same for every value, with no sign, so nothing about the amount leaks.
 */
export function maskedCurrency(currencyCode: string): string {
  return `${currencySymbol(currencyCode)} ${PRIVATE_DOTS}`
}

const compactCache = new Map<string, Intl.NumberFormat>()

/** Short currency label for chart axes: "$1.2K", "€300", "−CA$4K". */
export function formatCompactCurrency(amount: number, currencyCode: string): string {
  try {
    let formatter = compactCache.get(currencyCode)
    if (!formatter) {
      formatter = new Intl.NumberFormat(undefined, { style: 'currency', currency: currencyCode, notation: 'compact', maximumFractionDigits: 1 })
      compactCache.set(currencyCode, formatter)
    }
    return formatter.format(amount)
  } catch {
    return `${Math.round(amount)} ${currencyCode}`
  }
}

const wholeCache = new Map<string, Intl.NumberFormat>()

/** Currency rounded to whole units, for secondary figures in tight spaces: "$1,235". */
export function formatCurrencyWhole(amount: number, currencyCode: string): string {
  try {
    let formatter = wholeCache.get(currencyCode)
    if (!formatter) {
      formatter = new Intl.NumberFormat(undefined, { style: 'currency', currency: currencyCode, maximumFractionDigits: 0, minimumFractionDigits: 0 })
      wholeCache.set(currencyCode, formatter)
    }
    return formatter.format(amount)
  } catch {
    return `${Math.round(amount)} ${currencyCode}`
  }
}
