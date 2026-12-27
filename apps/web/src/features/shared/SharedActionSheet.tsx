import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { ChoiceCard } from '../../components/ChoiceCard'
import { PeopleIcon, TransferIcon } from '../../components/icons'
import { formatCurrency } from '../../lib/formatCurrency'

/** The transaction the Shared action was used on. */
export interface SharedActionTransaction {
  id: string
  description: string
  amount: number
  currencyCode: string
}

/** What money out is in Shared. */
export type SharedAction = 'split' | 'payback'

interface SharedActionSheetProps {
  transaction: SharedActionTransaction
  onChoose: (action: SharedAction) => void
  onClose: () => void
}

/**
 * "Shared…" on money out: it's either a **Split** (a cost shared with
 * people or in a group) or a **Pay back** (to a person or in a group). Each
 * opens a flow that lists what's already recorded first (link it), then
 * the new things it can be. Money in skips this: it can only be someone
 * paying the user back.
 */
export function SharedActionSheet({ transaction, onChoose, onClose }: SharedActionSheetProps) {
  return (
    <Modal open onClose={onClose} title="Shared" description={`${transaction.description || 'Untitled'} · ${formatCurrency(transaction.amount, transaction.currencyCode)}`}>
      <div className="wizard-choices">
        <ChoiceCard icon={<PeopleIcon />} title="Split" detail="A cost shared with people or in a group (a trip, an event)." selected={false} onSelect={() => onChoose('split')} />
        <ChoiceCard icon={<TransferIcon />} title="Pay back" detail="Money you sent someone you owe, a person or in a group." selected={false} onSelect={() => onChoose('payback')} />
      </div>
      <div className="sheet-actions">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </Modal>
  )
}
