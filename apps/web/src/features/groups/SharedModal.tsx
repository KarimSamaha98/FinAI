import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Account } from 'shared-types'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { SkeletonList } from '../../components/Skeleton'
import { RecordView } from '../shared/RecordView'
import { peopleApi, useSplitGroup } from '../../hooks/usePeople'
import { SplitWizard } from './SplitWizard'
import { PaymentRecordModal } from '../people/PaymentRecordModal'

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
 * A payback (either way) is a payment in the ledger with that person and
 * opens the payment view instead (PaymentRecordModal), the same one the
 * other person sees from their side.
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

  // A payback either way is a payment in the ledger with that person: its own view (link, unlink; edit or delete if you recorded it).
  if (split.shares.length === 1 && split.shares[0].kind === 'payment') {
    return <PaymentRecordModal shareId={split.shares[0].shareId} onClose={onClose} onOpenPerson={(contactId) => navigate(`/shared?selected=${contactId}`)} />
  }

  const { transaction } = split
  const currency = transaction.currencyCode
  const description = transaction.description || 'Untitled'
  const accountName = accounts.find((a) => a.id === transaction.accountId)?.name ?? null

  if (editing) return <SplitWizard transactionId={transaction.id} onClose={onClose} />

  const openPerson = (contactId: string) => navigate(`/shared?selected=${contactId}`)

  const stopDialog = (
    <ConfirmDialog
      open={stopping}
      onClose={() => setStopping(false)}
      title="Stop sharing?"
      confirmLabel="Stop sharing"
      onConfirm={async () => {
        await peopleApi.saveSplit(transaction.id, { shares: [] })
        onClose()
      }}
    >
      <p>
        {`The people come off “${description}”, so the full amount counts as yours and comes off what they owe you.`}
      </p>
    </ConfirmDialog>
  )

  return (
    <>
      <RecordView
        open={!stopping}
        onClose={onClose}
        title={description}
        date={transaction.date}
        context={`With ${names(split.shares.map((s) => s.contactName))}`}
        currencyCode={currency}
        sides={[{ name: 'You', you: true, status: 'in' }]}
        sections={[
          { title: 'Who paid', lines: [{ key: 'paid', name: 'You', meta: accountName ?? 'Paid it all', amount: Math.abs(transaction.amount) }] },
          {
            title: 'How it’s split',
            lines: [
              { key: 'me', name: 'You', meta: 'Your part', amount: Math.abs(split.myShare) },
              ...split.shares.map((share) => ({ key: share.shareId, name: share.contactName, meta: 'Their part', amount: Math.abs(share.amount), onOpen: () => openPerson(share.contactId) })),
            ],
          },
        ]}
        actions={
          <>
            <Button variant="danger" onClick={() => setStopping(true)}>
              Stop sharing
            </Button>
            <Button variant="primary" onClick={() => setEditing(true)}>
              Edit split
            </Button>
          </>
        }
      />
      {stopDialog}
    </>
  )
}
