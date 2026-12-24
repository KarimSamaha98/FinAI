import { useMemo, useState } from 'react'
import { splitAmong, type ExpenseGroupDetail, type ExpenseGroupEntry, type ExpenseGroupEntryKind } from 'shared-types'
import { Modal } from '../../components/Modal'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { FieldSelect } from '../../components/FieldSelect'
import { FieldDatePicker } from '../../components/FieldDatePicker'
import { SegmentedControl } from '../../components/SegmentedControl'
import { useCurrencies } from '../../hooks/useCurrencies'
import { expenseGroupsApi } from '../../hooks/useExpenseGroups'
import { apiErrorMessage } from '../../hooks/usePeople'
import { formatCurrency } from '../../lib/formatCurrency'
import { PersonInitials } from '../people/PersonInitials'

type Mode = 'equal' | 'amount' | 'percent'

const MODE_OPTIONS: { value: Mode; label: string }[] = [
  { value: 'equal', label: 'Equally' },
  { value: 'amount', label: 'Amounts' },
  { value: 'percent', label: '%' },
]

const PROBLEMS = {
  nobody: 'Choose who it’s for.',
  over_total: 'The amounts add up to more than the total.',
  under_total: 'The amounts add up to less than the total.',
  percent_not_100: 'The percentages need to add up to 100%.',
} as const

/** Starting values: an existing entry, or what's known from one of the user's transactions. */
export interface EntryPrefill {
  amount?: number
  currencyCode?: string
  date?: string
  description?: string
  /** The user's own transaction for it (amount and currency then can't change). */
  transactionId?: string
  /** Who paid (a payment: who paid who). */
  paidBy?: string
  /** A payment's receiver. */
  to?: string
}

interface EntryEditorProps {
  group: ExpenseGroupDetail
  kind: ExpenseGroupEntryKind
  /** Editing one the user recorded. */
  entry?: ExpenseGroupEntry
  prefill?: EntryPrefill
  onClose: () => void
  onSaved?: () => void
}

function todayISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const cents = (n: number) => Math.round(n * 100)

/** Reopening an expense: Equally when everyone on it has the same part (to the cent); otherwise the amounts. */
function initialSplit(group: ExpenseGroupDetail, entry?: ExpenseGroupEntry): { mode: Mode; values: Record<string, string> } {
  const values: Record<string, string> = {}
  if (!entry || entry.kind !== 'cost') {
    for (const m of group.members) values[m.id] = '1'
    return { mode: 'equal', values }
  }
  const parts = entry.parts.map((p) => cents(p.amount))
  const equal = Math.max(...parts) - Math.min(...parts) <= 1
  for (const m of group.members) {
    const part = entry.parts.find((p) => p.memberId === m.id)
    values[m.id] = equal ? (part ? '1' : '0') : part ? String(part.amount) : '0'
  }
  return { mode: equal ? 'equal' : 'amount', values }
}

/**
 * Add or edit an expense (who paid, and who it's for: equally, by amounts or
 * by percentages) or a payment (who paid whom back). Opened from a group,
 * from a settle-up suggestion, or from one of the user's transactions ("Add
 * to a group"), which fixes the amount and currency and attaches it.
 */
export function EntryEditor({ group, kind, entry, prefill = {}, onClose, onSaved }: EntryEditorProps) {
  const { options: currencyOptions } = useCurrencies()
  const members = group.members
  const me = members.find((m) => m.isYou)?.id ?? ''
  const fromTransaction = !!prefill.transactionId || !!entry?.yourTransactionId
  const initial = useMemo(() => initialSplit(group, entry), [group, entry])
  // The user's own transaction fixes their side: who paid (money out), or who got paid (money in).
  const lockPayer = fromTransaction && (entry ? entry.paidBy === me : prefill.paidBy === me)
  const lockReceiver = fromTransaction && (entry ? entry.kind === 'payment' && entry.parts[0]?.memberId === me : prefill.to === me)

  const [description, setDescription] = useState(entry?.description ?? prefill.description ?? '')
  const [amount, setAmount] = useState(entry ? String(entry.amount) : prefill.amount ? String(prefill.amount) : '')
  const [currencyCode, setCurrencyCode] = useState(entry?.currencyCode ?? prefill.currencyCode ?? group.group.currencyCode)
  const [date, setDate] = useState(entry?.date ?? prefill.date ?? todayISO())
  const [paidBy, setPaidBy] = useState(entry?.paidBy ?? prefill.paidBy ?? me)
  const [to, setTo] = useState(entry?.kind === 'payment' ? entry.parts[0]?.memberId ?? '' : (prefill.to ?? ''))
  const [mode, setMode] = useState<Mode>(initial.mode)
  const [values, setValues] = useState<Record<string, string>>(initial.values)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const total = Number(amount) || 0
  const split = useMemo(() => splitAmong(total, mode, members.map((m) => Number(values[m.id]) || 0)), [total, mode, members, values])
  const memberOptions = members.map((m) => ({ value: m.id, label: m.isYou ? `${m.displayName} (you)` : m.displayName }))

  const isCost = kind === 'cost'
  const valid = total > 0 && !!currencyCode && !!date && !!paidBy && (isCost ? !split.problem : !!to && to !== paidBy)

  function changeMode(next: Mode) {
    setValues((current) => {
      const out: Record<string, string> = {}
      const included = members.filter((m) => (mode === 'equal' ? Number(current[m.id]) > 0 : split.amounts[members.indexOf(m)] > 0))
      members.forEach((m, i) => {
        const isIn = included.includes(m)
        if (next === 'equal') out[m.id] = isIn ? '1' : '0'
        else if (next === 'amount') out[m.id] = isIn ? String(split.amounts[i] || 0) : '0'
        else out[m.id] = isIn ? String(Math.floor((100 / Math.max(1, included.length)) * 100) / 100) : '0'
      })
      return out
    })
    setMode(next)
  }

  async function save() {
    if (!valid) return
    setSaving(true)
    setError(null)
    const parts = isCost
      ? members.map((m, i) => ({ memberId: m.id, amount: split.amounts[i] })).filter((p) => p.amount > 0)
      : [{ memberId: to, amount: total }]
    const input = {
      kind,
      date,
      description: description.trim(),
      currencyCode,
      amount: total,
      paidBy,
      parts,
      ...(prefill.transactionId ? { transactionId: prefill.transactionId } : {}),
    }
    try {
      if (entry) await expenseGroupsApi.updateEntry(group.group.id, entry.id, input)
      else await expenseGroupsApi.addEntry(group.group.id, input)
      onSaved?.()
      onClose()
    } catch (err) {
      setError(apiErrorMessage(err, 'We couldn’t save. Try again.'))
      setSaving(false)
    }
  }

  const title = isCost ? (entry ? 'Edit transaction' : 'Add transaction') : entry ? 'Edit payment' : 'Record a payment'
  return (
    <Modal open onClose={onClose} title={title} description={group.group.name}>
      <form
        className="group-entry-form"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <div className="form-stack">
          {isCost ? (
            <label>
              What was it?
              <input type="text" maxLength={200} value={description} placeholder="Dinner, tickets, groceries…" data-autofocus onChange={(e) => setDescription(e.target.value)} />
            </label>
          ) : (
            <div className="field-row">
              <label>
                From
                <FieldSelect value={paidBy} options={memberOptions} onChange={setPaidBy} required aria-label="Who paid" disabled={lockPayer} />
              </label>
              <label>
                To
                <FieldSelect value={to} options={memberOptions.filter((o) => o.value !== paidBy)} onChange={setTo} required aria-label="Who got paid" disabled={lockReceiver} />
              </label>
            </div>
          )}
          <div className="field-row field-row--amount">
            <label>
              Amount
              <input type="text" inputMode="decimal" value={amount} placeholder="0.00" readOnly={fromTransaction} onChange={(e) => setAmount(e.target.value)} />
            </label>
            <label>
              Currency
              <FieldSelect value={currencyCode} options={currencyOptions} onChange={setCurrencyCode} disabled={fromTransaction} aria-label="Currency" />
            </label>
          </div>
          <div className="field-row">
            <label>
              Date
              <FieldDatePicker value={date} onChange={setDate} />
            </label>
            {isCost && (
              <label>
                Paid by
                <FieldSelect value={paidBy} options={memberOptions} onChange={setPaidBy} required aria-label="Paid by" disabled={lockPayer} />
              </label>
            )}
          </div>
          {!isCost && (
            <label>
              Note (optional)
              <input type="text" maxLength={200} value={description} placeholder="Cash, e-transfer…" onChange={(e) => setDescription(e.target.value)} />
            </label>
          )}
        </div>

        {isCost && (
          <section className="group-split" aria-label="Who it’s for">
            <div className="group-split-head">
              <h3>For whom</h3>
              <SegmentedControl value={mode} options={MODE_OPTIONS} onChange={changeMode} ariaLabel="How to split" />
            </div>
            <ul className="group-split-list">
              {members.map((m, i) => {
                const on = mode === 'equal' ? Number(values[m.id]) > 0 : true
                return (
                  <li key={m.id} className={`group-split-row${(mode === 'equal' ? on : Number(values[m.id]) > 0) ? '' : ' is-out'}`}>
                    {mode === 'equal' ? (
                      <input
                        type="checkbox"
                        checked={on}
                        aria-label={`Include ${m.displayName}`}
                        onChange={(e) => setValues((v) => ({ ...v, [m.id]: e.target.checked ? '1' : '0' }))}
                      />
                    ) : null}
                    <PersonInitials name={m.displayName} />
                    <span className="group-split-name">{m.isYou ? `${m.displayName} (you)` : m.displayName}</span>
                    {mode !== 'equal' && (
                      <input
                        className="split-row-input"
                        inputMode="decimal"
                        aria-label={`${m.displayName} ${mode === 'amount' ? 'amount' : 'percent'}`}
                        value={values[m.id] ?? ''}
                        onChange={(e) => {
                          const value = e.target.value
                          setValues((v) => ({ ...v, [m.id]: value }))
                        }}
                      />
                    )}
                    <span className="group-split-amount mono">{formatCurrency(split.amounts[i] ?? 0, currencyCode)}</span>
                  </li>
                )
              })}
            </ul>
            {total > 0 && split.problem && <Alert variant="error">{PROBLEMS[split.problem]}</Alert>}
          </section>
        )}
        {fromTransaction && <p className="wizard-hint">It’s your transaction, so the amount and currency come from it. In Insights only your own part counts.</p>}
        {error && <Alert variant="error">{error}</Alert>}
        <div className="sheet-actions">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" loading={saving} disabled={!valid}>
            {entry ? 'Save' : isCost ? 'Add transaction' : 'Record payment'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
