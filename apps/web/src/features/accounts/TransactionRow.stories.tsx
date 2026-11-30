import type { Meta, StoryObj } from '@storybook/react-vite'
import type { DisplayRow, MonthSplit } from 'shared-types'
import { fn } from 'storybook/test'
import { TransactionRow } from './TransactionRow'
import { accounts, categories, rows } from '../../stories/fixtures'

const [groceries, , , rent, , salary] = categories
const base = rows[0]

const splitSource = '00000000-0000-4000-8000-000000000377'
const split: MonthSplit = { id: '00000000-0000-4000-8000-000000000477', transactionId: splitSource, startMonth: '2026-07-01', numMonths: 12 }

function row(overrides: Partial<DisplayRow>): DisplayRow {
  return { ...base, ...overrides }
}

/**
 * The transaction card: one ledger row. Date leaf, description (with the
 * account pill when more than one account is in view, and a second line for
 * split portions), a kind badge for linked or split rows, the category icon
 * (name on hover; yellow when uncategorized), the amount (income in teal,
 * expenses in the text colour), and a trailing "more" affordance that opens
 * the row's actions. It reflows to two lines in narrow containers.
 *
 * Rows live inside `<ul className="txn-list">`, which draws the card frame
 * and the hairlines between rows.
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

/** A full list, as on the Transactions page. */
export const List: Story = {
  render: (args) => (
    <>
      {rows.map((r) => (
        <TransactionRow key={r.sourceTransactionIds[0]} {...args} row={r} />
      ))}
    </>
  ),
}
