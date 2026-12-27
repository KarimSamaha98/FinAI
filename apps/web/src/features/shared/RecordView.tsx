import type { ReactNode } from 'react'
import { Modal } from '../../components/Modal'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'
import type { AccountsSide } from './accountsStatus'
import { AccountsCue } from './AccountsCue'

/** One person's line in a popup: who, one muted line, and their amount. */
export interface RecordLine {
  key: string
  name: string
  /** Their status or their part: "Groceries · Checking · Dec 3", "Not in their accounts yet", "Your part". */
  meta: string
  amount: number
  /** Dimmed: their side isn't in their accounts yet. */
  missing?: boolean
  /** Open that person's page from their name. */
  onOpen?: () => void
}

export interface RecordSection {
  /** "Who paid", "Who got it", "How it’s split". */
  title: string
  lines: RecordLine[]
}

interface RecordViewProps {
  title: string
  date: string
  /** Where it is: the group's name, "With Sam", the account. */
  context?: string | null
  /** Who recorded it, when that's someone else (only they can change it). */
  recordedBy?: string | null
  currencyCode: string
  /** Everyone who could have their own transaction behind it (a cost: the payer): the AccountsCue under the title, on every popup. */
  sides: AccountsSide[]
  note?: string | null
  sections: RecordSection[]
  onClose: () => void
  open?: boolean
  /** Under the sections: "Link your transaction", errors. */
  children?: ReactNode
  /** The footer buttons. */
  actions?: ReactNode
}

/**
 * The one popup for anything in Shared, a person's or a group's: a cost
 * (Who paid, How it's split), a payment (Who paid, Who got it), your own
 * split or one someone split with you. Same order everywhere: the title, a
 * one-line subtitle (date · where · who recorded it if not you), whether
 * it's in everyone's accounts (AccountsCue), the people, then linking your
 * transaction and the actions.
 */
export function RecordView({ title, date, context, recordedBy, currencyCode, sides, note, sections, onClose, open = true, children, actions }: RecordViewProps) {
  return (
    <Modal open={open} onClose={onClose} title={title} description={[formatDate(date), context, recordedBy && `Recorded by ${recordedBy}`].filter(Boolean).join(' · ')}>
      <p className="record-view-status">
        <AccountsCue sides={sides} />
      </p>
      {note && <p className="wizard-hint">{note}</p>}
      {sections.map((section, i) => (
        <section key={section.title} className="sheet-section" aria-labelledby={`record-section-${i}`}>
          <h3 id={`record-section-${i}`} className="sheet-section-title">
            {section.title}
          </h3>
          <div className="select-table">
            {section.lines.map((line) => (
              <div key={line.key} className={`select-row is-static select-row--undated${line.missing ? ' is-missing' : ''}`}>
                <span className="select-row-main">
                  <span className="select-row-title">
                    {line.onOpen ? (
                      <button type="button" className="text-button" onClick={line.onOpen}>
                        {line.name}
                      </button>
                    ) : (
                      line.name
                    )}
                  </span>
                  <span className="select-row-meta">{line.meta}</span>
                </span>
                <span className="mono select-row-amount">{formatCurrency(line.amount, currencyCode)}</span>
              </div>
            ))}
          </div>
        </section>
      ))}
      {children}
      {actions && <div className="sheet-actions sheet-actions--split">{actions}</div>}
    </Modal>
  )
}
