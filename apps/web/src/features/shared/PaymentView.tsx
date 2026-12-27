import type { ReactNode } from 'react'
import { sideLine, type PaymentSide } from './accountsStatus'
import { RecordView } from './RecordView'

interface PaymentViewProps {
  /** "Priya paid you", "You paid Sam". */
  title: string
  date: string
  /** Where it is: the group's name, or "With Sam". */
  context: string
  /** Who recorded it, when it isn't you. */
  recordedBy?: string | null
  amount: number
  currencyCode: string
  note?: string | null
  payer: PaymentSide
  receiver: PaymentSide
  onClose: () => void
  open?: boolean
  /** Under the sides: "Link your transaction", errors. */
  children?: ReactNode
  /** The footer buttons. */
  actions?: ReactNode
}

/**
 * Every reimbursement, with a person or in a group, whoever recorded it:
 * RecordView with **Who paid** and **Who got it**, each side's status
 * (yours: your own transaction; theirs: only whether it's in their accounts,
 * the transaction itself stays private), and the AccountsCue for both.
 */
export function PaymentView({ amount, payer, receiver, ...rest }: PaymentViewProps) {
  return (
    <RecordView
      {...rest}
      sides={[payer, receiver]}
      sections={[
        { title: 'Who paid', lines: [sideLine('paid', payer, amount)] },
        { title: 'Who got it', lines: [sideLine('got', receiver, amount)] },
      ]}
    />
  )
}
