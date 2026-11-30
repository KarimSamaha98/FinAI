import type { Meta, StoryObj } from '@storybook/react-vite'
import type { DisplayRow, MonthSplit } from 'shared-types'
import { fn } from 'storybook/test'
import { Fragment } from 'react'
import { TransactionDayHeader, TransactionRow } from './TransactionRow'
import { accounts, categories, rows } from '../../stories/fixtures'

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
 * - **Description**, with an inline **Linked** / **Split** badge.
 * - **Meta line**: category name · account (its colour mark + name, when
 *   several accounts are in view) · split detail · date (dropped under a day
 *   header).
 * - **Amount**: income teal, expenses in the text colour.
 * - **More** (⋯): opens the row's actions; visible on hover, always on touch.
 *
 * Rows live inside `<ul className="txn-list">` (frame and hairlines). A
 * date-sorted ledger puts a `TransactionDayHeader` (sticky, with the day's
 * net) above each day's rows.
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

/** Several transactions linked into one row (e.g. a dinner and its repayments), shown at their net. */
export const Linked: Story = {
  args: { row: row({ kind: 'reconciliation_net', description: 'Dinner with Alex & Sam', amount: 0, categoryId: categories[1].id, reconciliationGroupId: '00000000-0000-4000-8000-000000000400' }) },
}

/** One month's portion of a transaction spread across months. */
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

/** The Transactions page sorted by date: day headers with each day's net; rows drop their date. */
export const GroupedByDay: Story = {
  render: (args) => {
    const sorted = [...rows].sort((a, b) => b.date.localeCompare(a.date))
    return (
      <>
        {sorted.map((r, i) => (
          <Fragment key={r.sourceTransactionIds[0]}>
            {(i === 0 || sorted[i - 1].date !== r.date) && (
              <TransactionDayHeader
                date={r.date}
                total={`US$${sorted
                  .filter((x) => x.date === r.date)
                  .reduce((sum, x) => sum + x.amount, 0)
                  .toFixed(2)}`}
              />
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
