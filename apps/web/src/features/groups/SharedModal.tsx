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
import { PaybackSheet } from '../people/PaybackSheet'
import { PaymentRecordModal } from '../people/PaymentRecordModal'
import { missingThem } from '../people/peopleText'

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
 * A payback (either way) opens the payback view instead (PaybackSheet), the
 * same one the other person sees from their side.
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

  // A payment recorded in Shared, with this transaction linked to it: its own view (unlink keeps the payment).
  if (split.shares.length === 1 && split.shares[0].record) {
    return <PaymentRecordModal shareId={split.shares[0].shareId} onClose={onClose} onOpenPerson={(contactId) => navigate(`/shared?selected=${contactId}`)} />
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

  const openPerson = (contactId: string) => navigate(`/shared?selected=${contactId}`)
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

  const stopDialog = (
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
  )

  // A payback: the same view the other person sees, from their side (PaybackSheet).
  if (payback && from) {
    const connected = split.payback?.connected ?? false
    const theirs = split.payback?.theirs ?? null
    return (
      <>
        <PaybackSheet
          open={!stopping}
          onClose={onClose}
          theyPaid={incoming}
          name={from.contactName}
          date={transaction.date}
          currencyCode={currency}
          connected={connected}
          you={{ who: 'You', meta: [description, accountName].filter(Boolean).join(' · '), amount: Math.abs(transaction.amount) }}
          them={{
            who: from.contactName,
            onOpenPerson: () => openPerson(from.contactId),
            ...(theirs ? { meta: [theirs.description, formatDate(theirs.date)].join(' · '), amount: Math.abs(theirs.transactionAmount) } : missingThem(connected)),
          }}
          actions={
            <>
              <Button variant="danger" onClick={() => setStopping(true)}>
                Not a payback
              </Button>
              <Button variant="primary" onClick={() => setEditing(true)}>
                {incoming ? 'Change who paid' : 'Change who you paid'}
              </Button>
            </>
          }
        />
        {stopDialog}
      </>
    )
  }

  return (
    <>
      <Modal
        open={!stopping}
        onClose={onClose}
        title={description}
        description={[formatDate(transaction.date), accountName, `Shared with ${names(split.shares.map((s) => s.contactName))}`]
          .filter(Boolean)
          .join(' · ')}
      >
        <section className="sheet-section" aria-labelledby="shared-paid">
          <h3 id="shared-paid" className="sheet-section-title">
            Who paid
          </h3>
          <div className="select-table">
            {personRow('paid', 'You', accountName ?? 'You paid it all', Math.abs(transaction.amount))}
          </div>
        </section>

        <section className="sheet-section" aria-labelledby="shared-split">
          <h3 id="shared-split" className="sheet-section-title">
            How it’s split
          </h3>
          <div className="select-table">
            {personRow('me', 'You', 'Your part', Math.abs(split.myShare))}
            {split.shares.map((share) => personRow(share.shareId, share.contactName, 'Their part', Math.abs(share.amount), share.contactId))}
          </div>
        </section>

        <div className="sheet-actions sheet-actions--split">
          <Button variant="danger" onClick={() => setStopping(true)}>
            Stop sharing
          </Button>
          <Button variant="primary" onClick={() => setEditing(true)}>
            Edit split
          </Button>
        </div>
      </Modal>
      {stopDialog}
    </>
  )
}
