import { useEffect, useMemo, useState } from 'react'
import { Alert } from '../../components/Alert'
import { Skeleton } from '../../components/Skeleton'
import { formatCurrency } from '../../lib/formatCurrency'
import { formatDate } from '../../lib/formatDate'
import { usePerson } from '../../hooks/usePeople'
import { autoPick, payableShares } from './allocation'

const toCents = (value: number) => Math.round(value * 100)

interface SharePickerProps {
  contactId: string
  name: string
  /** What of the payment can still be used, signed like the transaction. */
  available: number
  currencyCode: string
  /** Called with the picked share ids whenever they change; null while none are picked or they don't fit. */
  onChange: (shareIds: string[] | null) => void
}

/**
 * Which of a person's pending shares one payment pays, each in full: the
 * oldest that fit are ticked to start with. Whatever of the payment isn't
 * used stays with the transaction (it shows in the ledger as it is).
 */
export function SharePicker({ contactId, name, available, currencyCode, onChange }: SharePickerProps) {
  const { person, loading } = usePerson(contactId)
  const shares = useMemo(() => payableShares(person?.shares ?? [], available, currencyCode), [person, available, currencyCode])
  const [picked, setPicked] = useState<string[] | null>(null)
  const selected = picked ?? autoPick(shares, available)
  const used = shares.filter((s) => selected.includes(s.shareId)).reduce((sum, s) => sum + Math.abs(toCents(s.amount)), 0)
  const room = Math.abs(toCents(available))
  const problem =
    used > room ? `Those come to more than the ${formatCurrency(Math.abs(available), currencyCode)} this payment has` : selected.length === 0 && shares.length > 0 ? 'Pick at least one' : null

  const result = problem || shares.length === 0 ? null : selected
  const key = JSON.stringify(result)
  useEffect(() => {
    if (!loading) onChange(key === 'null' ? null : (JSON.parse(key) as string[]))
    // Only a change in the picked shares matters, not a new onChange identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, loading])

  if (loading) return <Skeleton shape="block" width="100%" height="8rem" />
  if (shares.length === 0) {
    return <p className="wizard-hint">Nothing in {currencyCode} is pending {available > 0 ? `from ${name}` : `for ${name}`} right now.</p>
  }
  const left = room - used
  return (
    <>
      <ul className="allocation-rows">
        {shares.map((s) => (
          <li key={s.shareId} className="allocation-row">
            <label className="allocation-row-pick">
              <input
                type="checkbox"
                checked={selected.includes(s.shareId)}
                onChange={(e) => setPicked(e.target.checked ? [...selected, s.shareId] : selected.filter((id) => id !== s.shareId))}
              />
              <span className="allocation-row-main">
                <span className="allocation-row-title">{s.description}</span>
                <span className="allocation-row-sub">{formatDate(s.date)}</span>
              </span>
            </label>
            <span className="mono">{formatCurrency(Math.abs(s.amount), s.currencyCode)}</span>
          </li>
        ))}
      </ul>
      {problem ? (
        <Alert variant="error">{problem}</Alert>
      ) : left > 0 ? (
        <p className="wizard-hint">{formatCurrency(left / 100, currencyCode)} of it doesn’t pay a share, so it stays in your transactions as it is.</p>
      ) : null}
    </>
  )
}
