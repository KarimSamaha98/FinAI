import type { ReactNode } from 'react'
import { Modal } from '../../components/Modal'
import { LinkIcon } from '../../components/icons'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'
import { accountsSummary, sideMeta, type AccountsSide, type YourTransaction } from './accountsStatus'

export interface PaymentSide extends AccountsSide {
  /** The user's own linked transaction (their side only). */
  transaction?: YourTransaction | null
  /** Open that person's page from their name. */
  onOpen?: () => void
}

interface PaymentViewProps {
  /** "Priya paid you", "You paid Sam". */
  title: string
  date: string
  /** Where it is: the group's name, or "With Sam". */
  context: string
  /** "Recorded by you" / "Recorded by Sam". */
  recordedBy: string
  amount: number
  currencyCode: string
  note?: string | null
  payer: PaymentSide
  receiver: PaymentSide
  onClose: () => void
  open?: boolean
  /** Under the sides: "Link your transaction", hints. */
  children?: ReactNode
  /** The footer buttons. */
  actions?: ReactNode
}

/**
 * One view for every reimbursement, with a person or in a group, whoever
 * recorded it and whichever side you're on:
 *
 * - title: who paid whom; subtitle: the date, where (the group, or the
 *   person), who recorded it;
 * - whether it's in everyone's accounts (accountsSummary);
 * - **Who paid** and **Who got it**, each with the amount and that side's
 *   status: your own transaction (what, which account, when) or "Not in your
 *   accounts yet"; for them "In their accounts", "Not in their accounts yet"
 *   or "Not on Frugal" (their transaction itself stays private);
 * - then what you can do (link or unlink yours; edit or delete if you
 *   recorded it).
 */
export function PaymentView({ title, date, context, recordedBy, amount, currencyCode, note, payer, receiver, onClose, open = true, children, actions }: PaymentViewProps) {
  const summary = accountsSummary([payer, receiver])
  const row = (key: string, side: PaymentSide) => (
    <div key={key} className={`select-row is-static select-row--undated${side.status === 'in' ? '' : ' is-missing'}`}>
      <span className="select-row-main">
        <span className="select-row-title">
          {side.onOpen ? (
            <button type="button" className="text-button" onClick={side.onOpen}>
              {side.you ? 'You' : side.name}
            </button>
          ) : side.you ? (
            'You'
          ) : (
            side.name
          )}
        </span>
        <span className="select-row-meta">{sideMeta(side, side.transaction)}</span>
      </span>
      <span className="mono select-row-amount">{formatCurrency(amount, currencyCode)}</span>
    </div>
  )
  return (
    <Modal open={open} onClose={onClose} title={title} description={[formatDate(date), context, recordedBy].join(' · ')}>
      {summary && (
        <p className="payment-view-status">
          <span className={`txn-meta-note is-${summary.tone}`}>
            {summary.tone === 'sync' && <LinkIcon />}
            {summary.label}
          </span>
        </p>
      )}
      {note && <p className="wizard-hint">{note}</p>}
      <section className="sheet-section" aria-labelledby="payment-paid">
        <h3 id="payment-paid" className="sheet-section-title">
          Who paid
        </h3>
        <div className="select-table">{row('paid', payer)}</div>
      </section>
      <section className="sheet-section" aria-labelledby="payment-got">
        <h3 id="payment-got" className="sheet-section-title">
          Who got it
        </h3>
        <div className="select-table">{row('got', receiver)}</div>
      </section>
      {children}
      {actions && <div className="sheet-actions sheet-actions--split">{actions}</div>}
    </Modal>
  )
}
