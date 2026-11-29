import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { TransactionRow } from './TransactionRow'
import { AccountCarousel } from './AccountCarousel'
import { AccountCardFace } from './AccountCardFace'
import { UncategorizedNotice } from './UncategorizedNotice'
import { accounts, accountSummaries, categories, rows } from '../../stories/fixtures'
import { Card } from '../../components/Card'
import { formatCurrency } from '../../lib/formatCurrency'

/**
 * The Transactions screen's building blocks. Ledger rows: date, description
 * (with account pill when several accounts are in view), kind badge, category
 * icon, amount. Expenses keep the label color; income is teal.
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
      <AccountCarousel
        accounts={accountSummaries}
        selectedIds={selected}
        onToggle={(id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))}
      />
    </div>
  )
}

/** The wallet: tap cards to narrow the ledger to them. */
export const AccountWallet: Story = { render: () => <Carousel /> }

export const CardFaces: Story = {
  render: () => (
    <div className="sb-row" style={{ gap: '1rem' }}>
      {accounts.map((a) => (
        <div key={a.id} style={{ width: 240 }}>
          <AccountCardFace name={a.name} color={a.cardColor} photoUrl={null} />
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
