import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Account } from 'shared-types'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { SkeletonList } from '../../components/Skeleton'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'
import { peopleApi, useSplitGroup } from '../../hooks/usePeople'
import { SplitWizard } from './SplitWizard'
import { PayBackWizard } from './PayBackWizard'

interface SharedModalProps {
  transactionId: string
  accounts: Account[]
  onClose: () => void
}

function names(people: string[]): string {
  if (people.length <= 1) return people.join('')
  return `${people.slice(0, -1).join(', ')} and ${people[people.length - 1]}`
}

/**
 * A transaction shared with people: who paid it (the total), and how it's
 * split, nothing more. Money out: you paid, split between you and them.
 * Money in from someone paying you back: they paid, and it's all theirs.
 * Whether anyone still owes you is the People page's job (the balance is the
 * sum of everything with them). Edit opens the wizard that made it.
 */
export function SharedModal({ transactionId, accounts, onClose }: SharedModalProps) {
  const { split, loading } = useSplitGroup(transactionId)
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [stopping, setStopping] = useState(false)

  if (loading || !split) {
    return (
      <Modal open onClose={onClose} title="Shared transaction">
        <SkeletonList rows={3} />
      </Modal>
    )
  }

  const { transaction } = split
  const currency = transaction.currencyCode
  const description = transaction.description || 'Untitled'
  // A reimbursement either way: money in from them, or money out paying them back.
  const payback = transaction.amount > 0 || split.shares.some((s) => s.kind === 'payment')
  const incoming = transaction.amount > 0
  const accountName = accounts.find((a) => a.id === transaction.accountId)?.name ?? null
  const from = split.shares[0]

  if (editing) {
    return payback ? (
      <PayBackWizard transaction={transaction} currentContactId={from?.contactId} onClose={onClose} />
    ) : (
      <SplitWizard transactionId={transaction.id} onClose={onClose} />
    )
  }

  const openPerson = (contactId: string) => navigate(`/people?selected=${contactId}`)
  const personRow = (key: string, name: string, meta: string, amount: number, contactId?: string) => (
    <div key={key} className="select-row is-static select-row--undated">
      <span className="select-row-main">
        <span className="select-row-title">
          {contactId ? (
            <button type="button" className="text-button" onClick={() => openPerson(contactId)}>
              {name}
            </button>
          ) : (
            name
          )}
        </span>
        <span className="select-row-meta">{meta}</span>
      </span>
      <span className="mono select-row-amount">{formatCurrency(amount, currency)}</span>
    </div>
  )

  return (
    <>
      <Modal
        open={!stopping}
        onClose={onClose}
        title={description}
        description={[formatDate(transaction.date), accountName, payback ? `${incoming ? 'From' : 'To'} ${names(split.shares.map((s) => s.contactName))}` : `Shared with ${names(split.shares.map((s) => s.contactName))}`]
          .filter(Boolean)
          .join(' · ')}
      >
        <section className="sheet-section" aria-labelledby="shared-paid">
          <h3 id="shared-paid" className="sheet-section-title">
            Who paid
          </h3>
          <div className="select-table">
            {payback && incoming && from
              ? personRow('paid', from.contactName, 'Paid you back', Math.abs(transaction.amount), from.contactId)
              : payback && from
                ? personRow('paid', 'You', `Paid ${from.contactName} back`, Math.abs(transaction.amount))
                : personRow('paid', 'You', accountName ?? 'You paid it all', Math.abs(transaction.amount))}
          </div>
        </section>

        <section className="sheet-section" aria-labelledby="shared-split">
          <h3 id="shared-split" className="sheet-section-title">
            How it’s split
          </h3>
          <div className="select-table">
            {payback && !incoming && from ? (
              // Paying someone back is all the user's own spending: it settles what they owed.
              personRow('me', 'You', `Your spending: it settles what you owe ${from.contactName}`, Math.abs(split.myShare))
            ) : (
              <>
                {personRow('me', 'You', payback ? 'None of it is yours' : 'Your part', Math.abs(split.myShare))}
                {split.shares.map((share) => personRow(share.shareId, share.contactName, payback ? 'All of it is theirs' : 'Their part', Math.abs(share.amount), share.contactId))}
              </>
            )}
          </div>
        </section>

        <div className="sheet-actions sheet-actions--split">
          <Button variant="danger" onClick={() => setStopping(true)}>
            {payback ? 'Not a payback' : 'Stop sharing'}
          </Button>
          <Button variant="primary" onClick={() => setEditing(true)}>
            {payback ? (incoming ? 'Change who paid' : 'Change who you paid') : 'Edit split'}
          </Button>
        </div>
      </Modal>
      <ConfirmDialog
        open={stopping}
        onClose={() => setStopping(false)}
        title={payback ? 'Not a payback?' : 'Stop sharing?'}
        confirmLabel={payback ? 'Remove payback' : 'Stop sharing'}
        onConfirm={async () => {
          await peopleApi.saveSplit(transaction.id, { shares: [] })
          onClose()
        }}
      >
        <p>
          {payback
            ? incoming
              ? `“${description}” stops counting as ${from?.contactName ?? 'them'} paying you back, so it no longer comes off what they owe. It stays in your transactions as your money.`
              : `“${description}” stops counting as you paying ${from?.contactName ?? 'them'} back, so it no longer comes off what you owe. It stays in your transactions as your spending.`
            : `The people come off “${description}”, so the full amount counts as yours and comes off what they owe you.`}
        </p>
      </ConfirmDialog>
    </>
  )
}
