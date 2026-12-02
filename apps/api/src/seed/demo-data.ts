import { randomUUID } from 'node:crypto'
import { format, startOfMonth, subMonths } from 'date-fns'
import type { AccountType, CategoryIconKey, ColumnMapping } from 'shared-types'

/**
 * Deterministic demo dataset generator (see demo-seed.ts for the CLI that
 * inserts it). All randomness flows through one seeded PRNG created inside
 * buildDemoDataset, so every run produces the identical dataset. Dates are
 * anchored to "today" (rolling 12-month window) rather than fixed absolute
 * dates, so the data always lands inside the app's default date-range
 * presets — re-seeding on different days shifts the window but keeps the
 * shape; re-seeding on the same day is byte-for-byte identical.
 *
 * The GBP account deliberately has no FX rate to the home currency (USD), so
 * it exercises the "excluded from net worth" warnings on Home. The one
 * future-dated transaction exercises the hero-vs-series difference (the
 * point-in-time net worth includes it; the series does not).
 */

/** Preset category names this generator references — seed.sql must have run. */
export const REQUIRED_PRESET_CATEGORIES = [
  'Groceries',
  'Dining',
  'Rent',
  'Utilities',
  'Transport',
  'Salary',
  'Transfers',
  'Entertainment',
  'Health',
  'Shopping',
  'Travel',
  'Insurance',
  'Subscriptions',
  'Reimbursement',
  'Investment',
] as const

/** mulberry32 — tiny deterministic PRNG: same seed, same sequence, everywhere. */
function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface DemoAccount {
  id: string
  name: string
  type: AccountType
  institution: string | null
  currencyCode: string
  startingBalance: number
  balanceAsOf: string
}

export interface DemoTransaction {
  id: string
  accountId: string
  date: string
  amount: number
  currencyCode: string
  description: string
  /** Preset or custom category name — resolved to an id at insert time. */
  category: string | null
}

export interface DemoGroup {
  id: string
  label: string | null
  kind: 'link' | 'transfer'
  transactionIds: string[]
}

/** A person's share of a transaction, signed like a balance: + they owe the user, − they paid the user back. */
export interface DemoShare {
  transactionId: string
  contactName: string
  amount: number
}

export interface DemoMonthSplit {
  transactionId: string
  startMonth: string
  numMonths: number
}

export interface DemoImportProfile {
  id: string
  accountId: string
  name: string
  hasHeader: boolean
  delimiter: string
  dateFormat: string
  columnMapping: ColumnMapping
}

export interface DemoDataset {
  displayName: string
  accounts: DemoAccount[]
  customCategories: { name: string; icon: CategoryIconKey }[]
  transactions: DemoTransaction[]
  groups: DemoGroup[]
  contacts: string[]
  shares: DemoShare[]
  monthSplits: DemoMonthSplit[]
  importProfile: DemoImportProfile | null
}

const GROCERY_DESCRIPTIONS = ['Trader Joe\u2019s Run', 'Whole Foods Weekly Shop', 'Safeway Groceries', 'Costco Haul'] as const
const DINING_DESCRIPTIONS = ['Lunch \u2014 Sweetgreen', 'Dinner \u2014 Ramen Nagi', 'Brunch \u2014 Cafe Luna', 'Dinner \u2014 Pizzeria Bianco', 'Takeout \u2014 Thai', 'Lunch \u2014 Deli Corner'] as const
const TRANSPORT_DESCRIPTIONS = ['Metro Card Top-Up', 'Uber Ride', 'Lyft \u2014 Airport Run', 'Gas Station Fill-Up', 'Parking Garage'] as const
const COFFEE_DESCRIPTIONS = ['Blue Bottle Latte', 'Starbucks Coffee', 'Corner Cafe Espresso', 'Drip Coffee \u2014 Office'] as const
const SHOPPING_DESCRIPTIONS = ['Amazon Order', 'Uniqlo Haul', 'IKEA Trip', 'Best Buy \u2014 Cables', 'Running Shoes \u2014 Decathlon'] as const
const ENTERTAINMENT_DESCRIPTIONS = ['Cinema Tickets', 'Concert \u2014 Local Band', 'Board Game Night', 'Museum Entry'] as const
const HEALTH_DESCRIPTIONS = ['Pharmacy \u2014 Basics', 'Dentist Checkup', 'Physio Session'] as const
const TRAVEL_DESCRIPTIONS = ['Flight \u2014 Lisbon', 'Hotel \u2014 Lisbon', 'Airbnb \u2014 Weekend Trip', 'Train Tickets'] as const
const GADGET_DESCRIPTIONS = ['Mechanical Keyboard', 'USB-C Dock', 'Noise-Cancelling Earbuds', 'Standing-Desk Mat'] as const
const MONTHS_BACK = 12

export function buildDemoDataset(reference = new Date()): DemoDataset {
  const rng = mulberry32(1337)
  const pick = <T>(items: readonly T[]): T => items[Math.floor(rng() * items.length)]
  const times = (min: number, max: number): number => min + Math.floor(rng() * (max - min + 1))
  const money = (min: number, max: number): number => Math.round((min + rng() * (max - min)) * 100) / 100
  const iso = (d: Date): string => format(d, 'yyyy-MM-dd')

  /** ISO date `daysIn` months back; day capped at the month's end (and at today for the current month, so nothing is accidentally future-dated). */
  const dayInMonth = (monthsAgo: number, day: number): string => {
    const base = startOfMonth(subMonths(reference, monthsAgo))
    const lastDay = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate()
    const capped = monthsAgo === 0 ? Math.min(day, reference.getDate(), lastDay) : Math.min(day, lastDay)
    return iso(new Date(base.getFullYear(), base.getMonth(), capped))
  }
  const monthLabel = (monthsAgo: number): string => format(subMonths(reference, monthsAgo), 'MMM yyyy')

  // 13 months back: every transaction in the 12-month window counts toward balances.
  const balanceAsOf = iso(subMonths(reference, 13))

  const checking: DemoAccount = {
    id: randomUUID(),
    name: 'Everyday Checking',
    type: 'checking',
    institution: 'Chase',
    currencyCode: 'USD',
    startingBalance: 2500,
    balanceAsOf,
  }
  const savings: DemoAccount = {
    id: randomUUID(),
    name: 'Online Savings',
    type: 'checking',
    institution: 'Ally',
    currencyCode: 'USD',
    startingBalance: 8000,
    balanceAsOf,
  }
  const visa: DemoAccount = {
    id: randomUUID(),
    name: 'Visa Platinum',
    type: 'credit',
    institution: 'Chase',
    currencyCode: 'USD',
    startingBalance: -450,
    balanceAsOf,
  }
  const brokerage: DemoAccount = {
    id: randomUUID(),
    name: 'Brokerage',
    type: 'investment',
    institution: 'Vanguard',
    currencyCode: 'USD',
    startingBalance: 12000,
    balanceAsOf,
  }
  const tfsa: DemoAccount = {
    id: randomUUID(),
    name: 'TFSA',
    type: 'investment',
    institution: 'Wealthsimple',
    currencyCode: 'CAD',
    // Born 6 months in — a visible "step" in the net-worth line at its starting balance.
    startingBalance: 6000,
    balanceAsOf: iso(subMonths(reference, 6)),
  }
  const eurWallet: DemoAccount = {
    id: randomUUID(),
    name: 'EUR Cash Wallet',
    type: 'cash',
    institution: null,
    currencyCode: 'EUR',
    startingBalance: 300,
    balanceAsOf,
  }
  const gbpLegacy: DemoAccount = {
    id: randomUUID(),
    name: 'Legacy GBP Account',
    type: 'other',
    institution: 'Barclays',
    currencyCode: 'GBP',
    startingBalance: 500,
    balanceAsOf,
  }
  const accounts: DemoAccount[] = [checking, savings, visa, brokerage, tfsa, eurWallet, gbpLegacy]

  const customCategories: { name: string; icon: CategoryIconKey }[] = [
    { name: 'Coffee', icon: 'coffee' },
    { name: 'Gadgets', icon: 'laptop' },
  ]

  const transactions: DemoTransaction[] = []
  const add = (
    account: DemoAccount,
    date: string,
    amount: number,
    description: string,
    category: string | null,
  ): DemoTransaction => {
    const t: DemoTransaction = { id: randomUUID(), accountId: account.id, date, amount, currencyCode: account.currencyCode, description, category }
    transactions.push(t)
    return t
  }

  // ── 12 months of recurring activity ─────────────────────────────────────
  for (let monthsAgo = MONTHS_BACK - 1; monthsAgo >= 0; monthsAgo--) {
    add(checking, dayInMonth(monthsAgo, 1), 5200, 'Salary — Acme Corp', 'Salary')
    add(checking, dayInMonth(monthsAgo, 2), -1800, 'Rent — 123 Main St', 'Rent')
    add(checking, dayInMonth(monthsAgo, times(5, 9)), -money(88, 165), 'Electricity Bill', 'Utilities')
    add(checking, dayInMonth(monthsAgo, 8), -59.99, 'Fiber Internet', 'Utilities')
    add(checking, dayInMonth(monthsAgo, 12), -45, 'Mobile Plan', 'Utilities')
    add(checking, dayInMonth(monthsAgo, 3), -10.99, 'Spotify', 'Subscriptions')
    add(checking, dayInMonth(monthsAgo, 14), -15.49, 'Netflix', 'Subscriptions')
    add(checking, dayInMonth(monthsAgo, 18), -85, 'Car Insurance', 'Insurance')

    // Groceries roughly every 10-16 days
    for (let day = times(2, 6); day <= 27; day += times(10, 16)) {
      add(checking, dayInMonth(monthsAgo, day), -money(45, 115), pick(GROCERY_DESCRIPTIONS), 'Groceries')
    }
    // Coffee (custom category)
    for (let i = 0, n = times(3, 6); i < n; i++) {
      add(checking, dayInMonth(monthsAgo, times(1, 27)), -money(4, 9), pick(COFFEE_DESCRIPTIONS), 'Coffee')
    }
    // Dining, split across checking and the credit card
    for (let i = 0, n = times(5, 8); i < n; i++) {
      const account = rng() < 0.55 ? checking : visa
      add(account, dayInMonth(monthsAgo, times(1, 27)), -money(12, 62), pick(DINING_DESCRIPTIONS), 'Dining')
    }
    // Transport
    for (let i = 0, n = times(3, 5); i < n; i++) {
      add(checking, dayInMonth(monthsAgo, times(1, 27)), -money(3, 28), pick(TRANSPORT_DESCRIPTIONS), 'Transport')
    }
    // Shopping, occasionally on the card
    for (let i = 0, n = times(1, 3); i < n; i++) {
      const account = rng() < 0.4 ? visa : checking
      add(account, dayInMonth(monthsAgo, times(1, 27)), -money(20, 180), pick(SHOPPING_DESCRIPTIONS), 'Shopping')
    }
    // Occasional entertainment / health
    if (rng() < 0.6) add(checking, dayInMonth(monthsAgo, times(1, 27)), -money(15, 70), pick(ENTERTAINMENT_DESCRIPTIONS), 'Entertainment')
    if (rng() < 0.35) add(checking, dayInMonth(monthsAgo, times(1, 27)), -money(20, 90), pick(HEALTH_DESCRIPTIONS), 'Health')

    // Monthly savings + brokerage transfers (out of checking, in at the destination)
    const savingsDate = dayInMonth(monthsAgo, 25)
    add(checking, savingsDate, -500, 'Savings Transfer', 'Transfers')
    add(savings, savingsDate, 500, 'Savings Transfer', 'Transfers')
    const brokerageDate = dayInMonth(monthsAgo, 27)
    add(checking, brokerageDate, -500, 'Brokerage Transfer', 'Transfers')
    add(brokerage, brokerageDate, 500, 'Brokerage Transfer', 'Transfers')

    // TFSA (CAD) — exists only from 6 months back
    if (monthsAgo <= 6) {
      add(tfsa, dayInMonth(monthsAgo, 5), 300, 'TFSA Contribution', 'Investment')
    }
    if (monthsAgo === 5 || monthsAgo === 2) {
      add(tfsa, dayInMonth(monthsAgo, 20), 45.2, 'Dividend \u2014 Wealthsimple', 'Investment')
    }
  }

  // ── One-off events ─────────────────────────────────────────────────────
  // EUR trip on the cash wallet (multi-currency + FX in net worth)
  for (let i = 0; i < 6; i++) {
    add(eurWallet, dayInMonth(5, times(2, 25)), -money(15, 70), pick(DINING_DESCRIPTIONS), 'Dining')
  }
  // Trips on the card
  for (let i = 0; i < 3; i++) add(visa, dayInMonth(9, times(3, 24)), -money(180, 650), pick(TRAVEL_DESCRIPTIONS), 'Travel')
  for (let i = 0; i < 2; i++) add(visa, dayInMonth(5, times(2, 20)), -money(120, 400), pick(TRAVEL_DESCRIPTIONS), 'Travel')
  // Gadgets (custom category)
  add(visa, dayInMonth(8, times(5, 20)), -189.99, pick(GADGET_DESCRIPTIONS), 'Gadgets')
  add(visa, dayInMonth(2, times(5, 20)), -249, pick(GADGET_DESCRIPTIONS), 'Gadgets')
  // Annual insurance, month-split across 12 months (never reconciled — mutual exclusivity)
  const insurance = add(checking, dayInMonth(4, 20), -1200, 'Annual Travel Insurance', 'Insurance')
  const monthSplits: DemoMonthSplit[] = [
    { transactionId: insurance.id, startMonth: iso(startOfMonth(subMonths(reference, 4))), numMonths: 12 },
  ]
  // Future-dated reimbursement — included in the point-in-time net worth, excluded from the series
  add(checking, iso(subMonths(reference, -1)), 250, 'Tax Refund — Expected', 'Reimbursement')

  // ── Groups: links and transfers ────────────────────────────────────────
  const byDescription = (description: string, monthsAgo: number): DemoTransaction[] =>
    transactions.filter((t) => t.description === description && t.date >= iso(startOfMonth(subMonths(reference, monthsAgo))) && t.date < iso(startOfMonth(subMonths(reference, monthsAgo - 1))))
  const group = (label: string | null, members: DemoTransaction[], kind: DemoGroup['kind'] = 'link'): DemoGroup => ({
    id: randomUUID(),
    label,
    kind,
    transactionIds: members.map((t) => t.id),
  })

  const groups: DemoGroup[] = []
  // A purchase and its refund, linked: nets to the part kept.
  const jacket = add(checking, dayInMonth(2, 6), -180, 'Winter Jacket', 'Shopping')
  const jacketRefund = add(checking, dayInMonth(2, 12), 180, 'Winter Jacket — Refund', 'Shopping')
  groups.push(group('Returned jacket', [jacket, jacketRefund]))

  // ── People: a dinner shared four ways ──────────────────────────────────
  // Paid 160; Alex, Sam and Jordan owe 40 each. Alex and Sam paid back
  // (each e-transfer is theirs, wholly), so only Jordan still owes.
  const contacts = ['Alex', 'Sam', 'Jordan']
  const dinner = add(checking, dayInMonth(3, 14), -160, 'Dinner with Alex, Sam & Jordan', 'Dining')
  const alexPaid = add(checking, dayInMonth(3, 16), 40, 'E-transfer from Alex', 'Reimbursement')
  const samPaid = add(checking, dayInMonth(3, 17), 40, 'E-transfer from Sam', 'Reimbursement')
  const shares: DemoShare[] = [
    { transactionId: dinner.id, contactName: 'Alex', amount: 40 },
    { transactionId: dinner.id, contactName: 'Sam', amount: 40 },
    { transactionId: dinner.id, contactName: 'Jordan', amount: 40 },
    { transactionId: alexPaid.id, contactName: 'Alex', amount: -40 },
    { transactionId: samPaid.id, contactName: 'Sam', amount: -40 },
  ]
  // Credit-card payment pair (cross-account)
  const cardPaymentOut = add(checking, dayInMonth(2, 22), -200, 'Visa Payment', 'Transfers')
  const cardPaymentIn = add(visa, dayInMonth(2, 22), 200, 'Visa Payment', 'Transfers')
  groups.push(group('Credit card payment', [cardPaymentOut, cardPaymentIn], 'transfer'))
  // The two most recent savings + brokerage transfer pairs
  for (const monthsAgo of [1, 0]) {
    groups.push(group(`Savings Transfer — ${monthLabel(monthsAgo)}`, byDescription('Savings Transfer', monthsAgo), 'transfer'))
    groups.push(group(`Brokerage Transfer — ${monthLabel(monthsAgo)}`, byDescription('Brokerage Transfer', monthsAgo), 'transfer'))
  }

  // ── One import profile, on the checking account ────────────────────────
  // Matches a headerless CIBC credit-card export (the format
  // scripts/generate-import-csv.ts also emits), so a sample statement can be
  // imported with zero setup: date, "description", expense, income, card#.
  const columnMapping: ColumnMapping = {
    date: { type: 'index', value: 0 },
    description: { type: 'index', value: 1 },
    amount: {
      mode: 'dual',
      expenseColumn: { type: 'index', value: 2 },
      incomeColumn: { type: 'index', value: 3 },
    },
    currency: { mode: 'fixed', code: 'CAD' },
  }
  const importProfile: DemoImportProfile = {
    id: randomUUID(),
    accountId: checking.id,
    name: 'CIBC card export',
    hasHeader: false,
    delimiter: ',',
    dateFormat: 'yyyy-MM-dd',
    columnMapping,
  }

  return {
    displayName: 'Demo User',
    accounts,
    customCategories,
    transactions,
    groups,
    contacts,
    shares,
    monthSplits,
    importProfile,
  }
}
