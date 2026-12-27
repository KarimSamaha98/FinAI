import type { Meta, StoryObj } from '@storybook/react-vite'
import type { DisplayRow, MonthSplit } from 'shared-types'
import { fn } from 'storybook/test'
import { Fragment } from 'react'
import { TransactionDayHeader, TransactionRow } from './TransactionRow'
import { AccountsCue } from '../shared/AccountsCue'
import { SharedEntryCard } from '../shared/SharedEntryCard'
import { theirCategory } from '../shared/theirCategory'
import { accounts, categories, groceries as costcoRun, rows, samPayment, samRecordedPayback, tickets } from '../../stories/fixtures'

const [groceries, , , rent, , salary] = categories
const base = rows[0]

const splitSource = '00000000-0000-4000-8000-000000000377'
const split: MonthSplit = { id: '00000000-0000-4000-8000-000000000477', transactionId: splitSource, startMonth: '2026-07-01', numMonths: 12 }

function row(overrides: Partial<DisplayRow>): DisplayRow {
  return { ...base, ...overrides }
}

/**
 * The transaction card: one ledger row, read what → where → how much.
 *
 * - **Category tile** in the category's chart colour (yellow and dashed when
 *   uncategorized), so a month scans by category.
 * - **Description**, with an inline **Linked** / **Split** / **Transfer** /
 *   **Shared** / **Payment** badge, and a flag when it needs attention.
 * - **Meta line**: category name · account (its type icon + name, when
 *   several accounts are in view) · split detail · transfer route · who it's
 *   shared with and what's pending · date (dropped under a day header).
 * - **Amount**: income teal, expenses in the text colour.
 * - **More** (⋯): opens the row's actions; visible on hover, always on touch.
 *
 * Rows live inside `<ul className="txn-list">` (frame and hairlines). A
 * date-sorted ledger puts a sticky `TransactionDayHeader` above each day's rows.
 */
const meta = {
  title: 'Components/Transaction card',
  component: TransactionRow,
  args: { row: base, categories, accounts, showAccount: true, onClick: fn() },
  argTypes: {
    row: { control: false },
    categories: { control: false },
    accounts: { control: false },
    splitByTransactionId: { control: false },
  },
  decorators: [
    (Story, context) => (
      <ul className="txn-list" style={{ maxWidth: (context.parameters.listWidth as number | undefined) ?? 900 }}>
        <Story />
      </ul>
    ),
  ],
} satisfies Meta<typeof TransactionRow>

export default meta
type Story = StoryObj<typeof meta>

export const Expense: Story = {}

export const Income: Story = {
  args: { row: row({ description: 'Salary — Acme Corp', amount: 5200, categoryId: salary.id }) },
}

/** No category yet: the icon turns attention-yellow (it's counted under Uncategorized in Insights). */
export const Uncategorized: Story = {
  args: { row: row({ description: 'Amazon Order', amount: -107.82, categoryId: null }) },
}

/** Several of your own transactions linked into one row (e.g. a purchase and its refund), shown at their net. */
export const Linked: Story = {
  args: { row: row({ kind: 'reconciliation_net', description: 'Returned jacket', amount: 0, categoryId: categories[1].id, reconciliationGroupId: '00000000-0000-4000-8000-000000000400' }) },
}

/** One month's portion of a transaction spread across months. */
/** Flagged for later ("needs attention"): a flag before the description. */
export const Flagged: Story = {
  args: { row: row({ flagged: true }) },
}

/** A transaction shared with people: the real view shows the user's part; the Shared badge marks it. */
export const Shared: Story = {
  args: {
    row: row({
      description: 'Dinner with Alex, Sam & Jordan',
      amount: -40,
      convertedValue: -40,
      people: { role: 'split', names: ['Alex', 'Sam', 'Jordan'], contactIds: [] },
    }),
  },
}

/** Someone paying the user back (nominal view; in the real view it nets to 0 and is hidden). */
export const Payment: Story = {
  args: {
    row: row({
      description: 'E-transfer from Sam',
      amount: 40,
      convertedValue: 40,
      categoryId: null,
      people: { role: 'payment', names: ['Sam'], contactIds: [] },
    }),
  },
}

/** A transfer between the user's accounts: one row whose amount is what's left (usually 0), marked by the Transfer badge. */
export const Transfer: Story = {
  args: {
    row: row({
      kind: 'reconciliation_net',
      description: 'Visa payment',
      amount: 0,
      convertedValue: 0,
      categoryId: null,
      transfer: { fromAccountId: accounts[0].id, toAccountId: accounts[1].id, sent: 200, sentCurrencyCode: 'USD', received: 200, receivedCurrencyCode: 'USD' },
    }),
  },
}

export const SplitPortion: Story = {
  args: {
    row: row({ kind: 'month_split_portion', description: 'Annual Travel Insurance', amount: -100 / 12, date: '2026-11-01', sourceTransactionIds: [splitSource], monthSplitId: split.id }),
    splitByTransactionId: new Map([[splitSource, split]]),
  },
}

/** A single account in view: the account pill is dropped. */
export const SingleAccount: Story = {
  args: { showAccount: false, row: row({ description: 'Rent — 123 Main St', amount: -1800, categoryId: rent.id }) },
}

/** Display-only (e.g. previews in the import flow): no hover, no actions. */
export const DisplayOnly: Story = {
  args: { onClick: undefined },
}

export const LongDescription: Story = {
  args: { row: row({ description: 'PAYMENT THANK YOU/PAIEMEN T MERCI — AUTOMATIC TRANSFER FROM CHEQUING ACCOUNT 0042', categoryId: groceries.id }) },
}

/** The same card in a narrow container (it reflows to two lines). */
export const Narrow: Story = {
  parameters: { listWidth: 380 },
}

/** The Transactions page sorted by date: a sticky header per day; rows drop their date. */
export const GroupedByDay: Story = {
  render: (args) => {
    const sorted = [...rows].sort((a, b) => b.date.localeCompare(a.date))
    return (
      <>
        {sorted.map((r, i) => (
          <Fragment key={r.sourceTransactionIds[0]}>
            {(i === 0 || sorted[i - 1].date !== r.date) && (
              <TransactionDayHeader date={r.date} />
            )}
            <TransactionRow {...args} row={r} showDate={false} />
          </Fragment>
        ))}
      </>
    )
  },
}

/** Sorted by anything else: a flat list, each row showing its date. */
export const List: Story = {
  render: (args) => (
    <>
      {rows.map((r) => (
        <TransactionRow key={r.sourceTransactionIds[0]} {...args} row={r} />
      ))}
    </>
  ),
}

/**
 * On a person's page **every** card carries the `AccountsCue`, the same one
 * every card and popup in Shared uses.
 * - **In both accounts** (accent link icon): each of you has a transaction for it;
 * - **Only in your accounts** (muted link icon): theirs isn't linked yet;
 * - **Only in Sam's accounts** (muted link icon): their payback, not yet in yours
 *   (`SharedEntryCard`); opening it offers *Link transaction*.
 *
 * - **In your accounts**: a split you made, from your own transaction.
 *
 * Every card shows the full amount, neutral.
 */
export const PaybackNotes: Story = {
  render: (args) => (
    <>
      <TransactionRow {...args} row={samPayment} showAccount={false} showDate hideKind neutralAmount note={<AccountsCue sides={[{ name: 'You', you: true, status: 'in' }, { name: 'Sam', you: false, status: 'in' }]} />} />
      <TransactionRow
        {...args}
        row={{ ...samPayment, sourceTransactionIds: ['00000000-0000-4000-8000-000000000390'], description: 'E-transfer to Sam Lee', amount: -30, date: '2026-11-29' }}
        showAccount={false}
        showDate
        hideKind
        neutralAmount
        note={<AccountsCue sides={[{ name: 'You', you: true, status: 'in' }, { name: 'Sam', you: false, status: 'not-yet' }]} />}
      />
      <SharedEntryCard
        title={samRecordedPayback.description}
        tile={{ category: theirCategory(samRecordedPayback.categoryName, samRecordedPayback.categoryIcon, categories) }}
        sides={[
          { name: 'You', you: true, status: 'not-yet' },
          { name: 'Sam', you: false, status: samRecordedPayback.inTheirAccounts ? 'in' : 'not-yet' },
        ]}
        amount={samRecordedPayback.transactionAmount}
        currencyCode={samRecordedPayback.currencyCode}
        onClick={() => {}}
      />
      <TransactionRow {...args} row={costcoRun} showAccount={false} showDate hideKind neutralAmount note={<AccountsCue sides={[{ name: 'You', you: true, status: 'in' }]} />} />
      <TransactionRow {...args} row={tickets} showAccount={false} showDate hideKind neutralAmount note={<AccountsCue sides={[{ name: 'You', you: true, status: 'in' }]} />} />
    </>
  ),
}

