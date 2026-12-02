import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { TransactionRow } from './TransactionRow'
import { AccountTiles } from './AccountTiles'
import { AccountMark } from './AccountMark'
import { UncategorizedNotice } from './UncategorizedNotice'
import { FlaggedNotice } from './FlaggedNotice'
import { accounts, accountSummaries, categories, rows } from '../../stories/fixtures'
import { Card } from '../../components/Card'
import { formatCurrency } from '../../lib/formatCurrency'

/**
 * The Transactions screen's building blocks, assembled. The transaction card
 * itself (every variant) is documented in Components/Transaction card.
 */
const meta = {
  title: 'Patterns/Ledger',
  parameters: { layout: 'padded' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

export const TransactionList: Story = {
  render: () => (
    <ul className="txn-list" style={{ maxWidth: 900 }}>
      {rows.map((row) => (
        <TransactionRow key={row.sourceTransactionIds[0]} row={row} categories={categories} accounts={accounts} showAccount onClick={() => {}} />
      ))}
    </ul>
  ),
}

export const SingleAccount: Story = {
  render: () => (
    <ul className="txn-list" style={{ maxWidth: 900 }}>
      {rows.slice(0, 4).map((row) => (
        <TransactionRow key={row.sourceTransactionIds[0]} row={row} categories={categories} accounts={accounts} onClick={() => {}} />
      ))}
    </ul>
  ),
}

/** The container query reflows rows under 720px. */
export const Narrow: Story = {
  render: () => (
    <ul className="txn-list" style={{ maxWidth: 380 }}>
      {rows.slice(0, 5).map((row) => (
        <TransactionRow key={row.sourceTransactionIds[0]} row={row} categories={categories} accounts={accounts} showAccount onClick={() => {}} />
      ))}
    </ul>
  ),
}

function Carousel() {
  const [selected, setSelected] = useState<string[]>([])
  return (
    <div style={{ maxWidth: 900 }}>
      <AccountTiles
        accounts={accountSummaries}
        selectedIds={selected}
        onSelectAll={() => setSelected([])}
        onToggle={(id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))}
      />
    </div>
  )
}

/** The account switcher: select tiles to narrow the ledger to them. */
export const AccountSwitcher: Story = { render: () => <Carousel /> }

/** Account marks: the account's type icon on a neutral tile, in four sizes (xs is the bare icon used inline in transaction rows). */
export const AccountMarks: Story = {
  render: () => (
    <div className="sb-stack">
      {(['xs', 'sm', 'md', 'lg'] as const).map((size) => (
        <div key={size} className="sb-row">
          {accounts.map((a) => (
            <AccountMark key={a.id} type={a.type} size={size} />
          ))}
        </div>
      ))}
    </div>
  ),
}

export const BalanceCard: Story = {
  render: () => (
    <Card className="balance-card" style={{ maxWidth: 900 }}>
      <div className="balance-card-head">
        <h2 className="balance-card-title">All accounts</h2>
        <span className="balance-card-meta">Every transaction, across every account</span>
      </div>
      <p className="mono balance-card-amount">{formatCurrency(53346.01, 'USD')}</p>
    </Card>
  ),
}

export const Uncategorized: Story = {
  render: () => (
    <div style={{ maxWidth: 900 }}>
      <UncategorizedNotice count={3} onOpen={() => {}} />
    </div>
  ),
}

/** Flagged transactions ("needs attention"): the notice filters the ledger to them; each row shows a flag (Components/Transaction card → Flagged). */
export const Flagged: Story = {
  render: () => (
    <div style={{ maxWidth: 900 }}>
      <FlaggedNotice count={2} onOpen={() => {}} />
    </div>
  ),
}
