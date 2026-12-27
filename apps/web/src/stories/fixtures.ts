/** Deterministic sample data for stories (shapes from shared-types). */
import type { Account, AccountSummary, Category, CategoryIconKey, Contact, ContactInvite, DisplayRow, ExpenseGroupSummary, NotificationItem, InvitePreview, LinkedPaymentItem, PeopleSummary, PersonDetail, PersonShareItem, PersonSummary, SettleUpCandidate, SplitGroup } from 'shared-types'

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
    group: null,
    fullAmount: null,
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

// ── People ────────────────────────────────────────────────────────────────

function contact(n: number, displayName: string): Contact {
  return { id: id(500 + n), displayName, link: null, invite: null, createdAt: NOW }
}

export const contacts: Contact[] = [contact(1, 'Sam Lee'), contact(2, 'Priya Patel'), contact(3, 'Alex Martin')]
const [sam, priya] = contacts

const split = (...people: Contact[]) => ({ role: 'split' as const, names: people.map((p) => p.displayName), contactIds: people.map((p) => p.id) })
const from = (person: Contact) => ({ role: 'payment' as const, names: [person.displayName], contactIds: [person.id] })

/** A $90 dinner split three ways with Sam and Priya ($30 each). */
export const dinner = row(11, '2026-11-22', 'Dinner at Lucia', -90, 1, 1, { people: split(sam, priya) })
/** Sam paying the user back: money in that's all Sam's. */
export const samPayment = row(12, '2026-11-25', 'E-transfer from Sam Lee', 75, null, 0, { people: from(sam) })
export const tickets = row(13, '2026-11-18', 'Concert tickets', -90, null, 1, { people: split(sam) })
export const groceries = row(14, '2026-11-25', 'Costco run', -64, 0, 0, { people: split(sam) })

function shareItem(n: number, r: DisplayRow, amount: number): PersonShareItem {
  return { shareId: id(600 + n), transactionId: r.sourceTransactionIds[0], date: r.date, description: r.description, currencyCode: 'USD', amount, kind: amount < 0 ? 'payment' : 'split', match: null, record: false, recordedByYou: true, inTheirAccounts: false }
}

/** Sam: 32 (Costco) + 30 (dinner) + 45 (tickets) − 75 (e-transfer) = 32. */
export const samSummary: PersonSummary = { contact: sam, homeCurrencyCode: 'USD', net: 32, balances: [{ currencyCode: 'USD', amount: 32 }] }
export const priyaSummary: PersonSummary = { contact: priya, homeCurrencyCode: 'USD', net: 30, balances: [{ currencyCode: 'USD', amount: 30 }] }

export const samDetail: PersonDetail = {
  summary: samSummary,
  shares: [shareItem(1, groceries, 32), shareItem(4, samPayment, -75), shareItem(2, dinner, 30), shareItem(3, tickets, 45)],
  linkedShares: [],
  linkedPayments: [],
  transactions: [samPayment, groceries, dinner, tickets],
}

/**
 * Sam as a connected Frugal user: on top of the user's own shares, Sam split
 * a $60 cab with the user (−$30: the user owes Sam for it). Sam recorded the
 * $75 e-transfer too, and the two are matched (it counts once). Sam also
 * recorded a $2 payback the user hasn't linked yet: it already counts.
 * 32 − 30 − 2 = 0.
 */
/** A payback Sam recorded (an e-transfer of $2 to the user) that the user hasn't linked to their own transaction yet. It already counts: 2 − 2 = 0. */
export const samRecordedPayback: LinkedPaymentItem = {
  shareId: id(711),
  date: '2026-11-28',
  description: 'E-transfer to Demo',
  currencyCode: 'USD',
  transactionAmount: -2,
  amount: -2,
  categoryName: null,
  categoryIcon: null,
  inTheirAccounts: true,
}

export const linkedSam: Contact = { ...sam, link: { status: 'connected', username: 'samlee', frugalName: 'Sam Lee' } }
export const linkedSamDetail: PersonDetail = {
  ...samDetail,
  shares: samDetail.shares.map((s) => (s.kind === 'payment' ? { ...s, match: 'matched' as const } : s)),
  summary: { ...samSummary, contact: linkedSam, net: 0, balances: [] },
  linkedShares: [
    { shareId: id(701), date: '2026-11-26', description: 'Uber to the airport', currencyCode: 'USD', transactionAmount: -60, amount: -30, categoryName: 'Transport', categoryIcon: 'car', payerPart: 30, othersPart: 0 },
  ],
  linkedPayments: [samRecordedPayback],
}

/** Sam with the user's request still waiting: usable, nothing in sync yet. */
export const pendingSam: Contact = { ...sam, link: { status: 'pending', username: 'samlee', frugalName: 'Sam Lee' } }
export const pendingSamDetail: PersonDetail = { ...samDetail, summary: { ...samSummary, contact: pendingSam } }

/** Notifications: a request to answer; new updates (a split, a pay-back, group activity, an answer to the user's request); a request the user accepted; one answer already seen. */
export const notificationItems: NotificationItem[] = [
  { kind: 'connection_request', requestId: id(801), from: { username: 'morgan', displayName: 'Morgan Lee' }, createdAt: '2026-11-27T10:00:00.000Z' },
  {
    kind: 'shared_with_you',
    shareId: id(804),
    from: { username: 'samlee', displayName: 'Sam Lee' },
    contactId: sam.id,
    description: 'Concert tickets',
    date: '2026-11-26',
    currencyCode: 'USD',
    amount: 45,
    total: 90,
    at: '2026-11-26T18:00:00.000Z',
    seen: false,
  },
  {
    kind: 'paid_you_back',
    shareId: id(805),
    from: { username: 'samlee', displayName: 'Sam Lee' },
    contactId: sam.id,
    description: 'E-transfer to Alex',
    date: '2026-11-26',
    currencyCode: 'USD',
    amount: 30,
    at: '2026-11-26T12:00:00.000Z',
    seen: false,
  },
  {
    kind: 'group_entry',
    entryId: id(808),
    groupId: id(901),
    groupName: 'Lisbon trip',
    by: 'Riley Chen',
    entryKind: 'payment',
    description: 'Cash',
    currencyCode: 'EUR',
    amount: 40,
    at: '2026-11-26T11:00:00.000Z',
    seen: false,
  },
  {
    kind: 'group_entry',
    entryId: id(809),
    groupId: id(901),
    groupName: 'Lisbon trip',
    by: 'Riley Chen',
    entryKind: 'cost',
    description: 'Fado dinner',
    currencyCode: 'EUR',
    amount: 180,
    at: '2026-11-26T10:00:00.000Z',
    seen: false,
  },
  { kind: 'group_added_you', memberId: id(810), groupId: id(902), groupName: 'Ski weekend', by: 'Sam Lee', at: '2026-11-21T09:00:00.000Z', seen: true },
  { kind: 'connection_answer', requestId: id(802), to: { username: 'samlee', displayName: 'Sam Lee' }, accepted: true, viaInvite: false, at: '2026-11-26T09:00:00.000Z', seen: false },
  { kind: 'connection_answer', requestId: id(807), to: { username: 'jordan', displayName: 'Jordan Reyes' }, accepted: true, viaInvite: true, at: '2026-11-25T18:00:00.000Z', seen: false },
  { kind: 'connection_accepted_by_you', requestId: id(806), from: { username: 'priyap', displayName: 'Priya Patel' }, contactId: priya.id, at: '2026-11-20T08:00:00.000Z', seen: true },
  { kind: 'connection_answer', requestId: id(803), to: { username: 'alexk', displayName: 'Alex Kim' }, accepted: false, viaInvite: false, at: '2026-11-12T16:00:00.000Z', seen: true },
]

/** Sam isn't on Frugal yet: the user's open invite link for them. */
export const samInvite: ContactInvite = { token: 'q3V9xTn2bLpA7cKe1RfGh8sWmZ0yD4uJ', createdAt: NOW }
export const invitedSam: Contact = { ...sam, invite: samInvite }

/** What Sam sees opening the link: the user (Demo User) split three costs with them. */
export const samInvitePreview: InvitePreview = {
  status: 'open',
  inviterName: 'Demo User',
  inviterUsername: 'demo',
  contactName: 'Sam Lee',
  items: [
    { date: '2026-11-25', description: 'Costco run', currencyCode: 'USD', total: 64, yourPart: 32, categoryName: 'Groceries', categoryIcon: 'cart', kind: 'split' },
    { date: '2026-11-22', description: 'Dinner at Lucia', currencyCode: 'USD', total: 90, yourPart: 30, categoryName: 'Dining', categoryIcon: 'utensils', kind: 'split' },
    { date: '2026-11-18', description: 'Concert tickets', currencyCode: 'USD', total: 90, yourPart: 45, categoryName: null, categoryIcon: null, kind: 'split' },
  ],
  totalCount: 3,
  yourShare: [{ currencyCode: 'USD', amount: 107 }],
}

export const peopleSummary: PeopleSummary = { homeCurrencyCode: 'USD', people: [samSummary, priyaSummary] }

export const dinnerSplit: SplitGroup = {
  transaction: { id: id(311), date: dinner.date, description: dinner.description, amount: -90, currencyCode: 'USD', accountId: accounts[1].id, categoryId: categories[1].id },
  myShare: -30,
  shares: [
    { shareId: id(602), contactId: sam.id, contactName: sam.displayName, amount: 30, kind: 'split', record: false },
    { shareId: id(604), contactId: priya.id, contactName: priya.displayName, amount: 30, kind: 'split', record: false },
  ],
  payback: null,
}

/** Sam's e-transfer: Sam paid the user back. Sam isn't on Frugal, so only the user's record counts. */
export const samPaymentSplit: SplitGroup = {
  transaction: { id: id(312), date: samPayment.date, description: samPayment.description, amount: 75, currencyCode: 'USD', accountId: accounts[0].id, categoryId: null },
  myShare: 0,
  shares: [{ shareId: id(605), contactId: sam.id, contactName: sam.displayName, amount: -75, kind: 'payment', record: false }],
  payback: { connected: false, theirs: null },
}

/** The same e-transfer with Sam connected, and Sam's record of it linked: confirmed by both. */
export const samPaymentConfirmed: SplitGroup = {
  ...samPaymentSplit,
  payback: { connected: true, theirs: { date: samPayment.date, description: 'Interac e-Transfer to Demo', transactionAmount: -75 } },
}

/** The user paying Sam back $30; Sam is connected but hasn't recorded it yet: only you recorded it. */
export const paidSamBack: SplitGroup = {
  transaction: { id: id(313), date: '2026-11-29', description: 'E-transfer to Sam Lee', amount: -30, currencyCode: 'USD', accountId: accounts[0].id, categoryId: null },
  myShare: -30,
  shares: [{ shareId: id(606), contactId: sam.id, contactName: sam.displayName, amount: 30, kind: 'payment', record: false }],
  payback: { connected: true, theirs: null },
}

export const paymentCandidates: SettleUpCandidate[] = [
  { id: id(320), date: '2026-11-27', description: 'E-transfer from Priya Patel', amount: 30, currencyCode: 'USD', accountId: accounts[0].id, accountName: accounts[0].name },
  { id: id(321), date: '2026-11-15', description: 'Cash deposit', amount: 20, currencyCode: 'USD', accountId: accounts[0].id, accountName: accounts[0].name },
]

/** The user's groups (Shared page, Home): one they're owed in, one they owe in, one archived. */
export const groupSummaries: ExpenseGroupSummary[] = [
  {
    id: id(700),
    name: 'Lisbon trip',
    currencyCode: 'EUR',
    memberCount: 4,
    otherNames: ['Sam', 'Priya', 'Alex'],
    yourNet: [{ currencyCode: 'EUR', amount: 182.5 }],
    yourNetHome: 198.21,
    homeCurrencyCode: 'USD',
    totalSpent: [{ currencyCode: 'EUR', amount: 1230 }],
    entryCount: 5,
    lastActivity: '2026-12-14',
    archived: false,
  },
  {
    id: id(701),
    name: 'Roadtrip 2026',
    currencyCode: 'USD',
    memberCount: 2,
    otherNames: ['Riley'],
    yourNet: [{ currencyCode: 'USD', amount: -64 }],
    yourNetHome: -64,
    homeCurrencyCode: 'USD',
    totalSpent: [{ currencyCode: 'USD', amount: 812.4 }],
    entryCount: 9,
    lastActivity: '2026-08-02',
    archived: false,
  },
  {
    id: id(702),
    name: 'Ski weekend',
    currencyCode: 'CAD',
    memberCount: 3,
    otherNames: ['Sam', 'Riley'],
    yourNet: [],
    yourNetHome: 0,
    homeCurrencyCode: 'USD',
    totalSpent: [{ currencyCode: 'CAD', amount: 640 }],
    entryCount: 4,
    lastActivity: '2026-02-20',
    archived: true,
  },
]
