import type { ReactNode } from 'react'
import { Modal } from '../../components/Modal'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'
import { paybackStatus, paybackTitle } from './peopleText'

/** One side of a payback: the record that person has of it, if any. */
export interface PaybackSide {
  /** "You", or the person's name. */
  who: string
  /** Their record (description · account or date), or why there isn't one. */
  meta: string
  /** The record's amount, as a magnitude (null: no record on this side). */
  amount: number | null
  /** Open the person's page from their name (the other side only). */
  onOpenPerson?: () => void
}

interface PaybackSheetProps {
  /** True: they paid the user back (money in for the user). False: the user paid them back. */
  theyPaid: boolean
  /** The user's name for the other person. */
  name: string
  /** When the money moved (the first record's date). */
  date: string
  currencyCode: string
  /** Whether the person is connected on Frugal (then each side can have its own record). */
  connected: boolean
  you: PaybackSide
  them: PaybackSide
  onClose: () => void
  open?: boolean
  /** Extra content under the records (e.g. "Link your transaction"). */
  children?: ReactNode
  /** The footer buttons. */
  actions: ReactNode
}

/**
 * One view for every payback, whoever paid and whoever recorded it: the
 * payer and the payee see the same thing, each from their side.
 *
 * - Title: who paid whom back.
 * - Subtitle: the date and, with someone on Frugal, whether it's confirmed
 *   by both or only one of you recorded it.
 * - Recorded by: a row for you (your transaction, or not yet) and one for
 *   them (their record, not yet, or not on Frugal), each with its amount.
 * - Then what can be done: on your own payback, change who or say it's not a
 *   payback; on one only they recorded, link your transaction.
 *
 * Splits keep their own view (who paid, how it's split); a payback isn't
 * split, it settles a balance.
 */
export function PaybackSheet({ theyPaid, name, date, currencyCode, connected, you, them, onClose, open = true, children, actions }: PaybackSheetProps) {
  const status = paybackStatus(connected, you.amount !== null, them.amount !== null, name)
  const row = (key: string, side: PaybackSide) => (
    <div key={key} className={`select-row is-static select-row--undated${side.amount === null ? ' is-missing' : ''}`}>
      <span className="select-row-main">
        <span className="select-row-title">
          {side.onOpenPerson ? (
            <button type="button" className="text-button" onClick={side.onOpenPerson}>
              {side.who}
            </button>
          ) : (
            side.who
          )}
        </span>
        <span className="select-row-meta">{side.meta}</span>
      </span>
      <span className="mono select-row-amount">{side.amount === null ? '—' : formatCurrency(side.amount, currencyCode)}</span>
    </div>
  )
  return (
    <Modal open={open} onClose={onClose} title={paybackTitle(theyPaid, name)} description={[formatDate(date), status].filter(Boolean).join(' · ')}>
      <section className="sheet-section" aria-labelledby="payback-records">
        <h3 id="payback-records" className="sheet-section-title">
          Recorded by
        </h3>
        <div className="select-table">
          {row('you', you)}
          {row('them', them)}
        </div>
      </section>
      {children}
      <div className="sheet-actions sheet-actions--split">{actions}</div>
    </Modal>
  )
}
