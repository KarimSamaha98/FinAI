/** Deterministic sample data for stories (shapes from shared-types). */
import type { Account, AccountSummary, Category, CategoryIconKey, DisplayRow } from 'shared-types'

const NOW = '2026-11-28T12:00:00.000Z'
const USER = '00000000-0000-4000-8000-000000000001'

function id(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
}

function category(n: number, name: string, icon: CategoryIconKey): Category {
  return { id: id(100 + n), userId: USER, name, icon, isArchived: false, sortOrder: n, createdAt: NOW }
}

export const categories: Category[] = [
  category(1, 'Groceries', 'cart'),
  category(2, 'Dining', 'utensils'),
  category(3, 'Coffee', 'coffee'),
  category(4, 'Rent', 'home'),
  category(5, 'Utilities', 'bolt'),
  category(6, 'Salary', 'tag'),
]

function account(n: number, name: string, type: Account['type'], institution: string | null, cardColor: string, currencyCode = 'USD'): Account {
  return {
    id: id(200 + n),
    userId: USER,
    name,
    type,
    institution,
    currencyCode,
    startingBalance: 0,
    balanceAsOf: '2026-01-01',
    balanceUpdatedAt: NOW,
    isArchived: false,
    cardColor,
    cardImageUrl: null,
    createdAt: NOW,
    updatedAt: NOW,
  }
}

export const accounts: Account[] = [
  account(1, 'Everyday Checking', 'checking', 'Chase', '#475569'),
  account(2, 'Visa Platinum', 'credit', 'Chase', '#dc2626'),
  account(3, 'Brokerage', 'investment', 'Vanguard', '#15803d'),
  account(4, 'EUR Cash Wallet', 'cash', null, '#0f766e', 'EUR'),
]

export const accountSummaries: AccountSummary[] = accounts.map((a, i) => ({
  ...a,
  balance: [18754.99, -3429.38, 17700, 111.02][i],
  balanceCurrencyCode: a.currencyCode,
  homeBalance: [18754.99, -3429.38, 17700, 120.4][i],
  lastTransactionDate: '2026-11-28',
  lastTransactionUpdatedAt: NOW,
  lastBalanceUpdatedAt: NOW,
}))

function row(n: number, date: string, description: string, amount: number, categoryIndex: number | null, accountIndex = 0, extra: Partial<DisplayRow> = {}): DisplayRow {
  const accountId = accounts[accountIndex].id
  return {
    kind: 'plain',
    date,
    amount,
    currencyCode: 'USD',
    description,
    categoryId: categoryIndex === null ? null : categories[categoryIndex].id,
    accountIds: [accountId],
    anchorAccountId: accountId,
    sourceTransactionIds: [id(300 + n)],
    reconciliationGroupId: null,
    monthSplitId: null,
    convertedValue: amount,
    rateSource: 'auto',
    flagged: false,
    people: null,
    transfer: null,
    ...extra,
  }
}

export const rows: DisplayRow[] = [
  row(1, '2026-11-28', 'Whole Foods Weekly Shop', -54.71, 0),
  row(2, '2026-11-26', 'Lunch — Deli Corner', -20.35, 1, 1),
  row(3, '2026-11-25', 'Blue Bottle Latte', -5.7, 2),
  row(4, '2026-11-20', 'Amazon Order', -107.82, null, 1),
  row(5, '2026-11-02', 'Rent — 123 Main St', -1800, 3),
  row(6, '2026-11-01', 'Salary — Acme Corp', 5200, 5),
  row(7, '2026-11-24', 'Dinner split with Sam', -18.4, 1, 0, { kind: 'reconciliation_net', reconciliationGroupId: id(400) }),
]
